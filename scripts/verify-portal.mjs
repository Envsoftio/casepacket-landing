// Opt-in route/browser verification. Never points at a hosted database or sends SMTP.
import assert from 'node:assert/strict'
import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign,
  verify,
} from 'node:crypto'
import { readFile, readdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createClient } from '@libsql/client'
import { hashPassword } from 'better-auth/crypto'
import { updateAiReporting } from '../server/utils/ai-reporting.ts'

const origin = process.env.CASEPACKET_PORTAL_CHECK_URL || 'http://127.0.0.1:3012'
const database = process.env.CASEPACKET_PORTAL_CHECK_DATABASE || ''
assert.equal(new URL(origin).hostname, '127.0.0.1', 'Only a loopback server is permitted')
if (process.platform === 'win32') {
  // Match the local libSQL URL format used by dev-portal.mjs on Windows.
  const root = pathToFileURL(tmpdir()).href.replace(/^file:\/\/\//, 'file:')
  assert.ok(database.startsWith(root + '/'), 'Only the system temporary directory is permitted')
  assert.match(database.slice(root.length), /^\/casepacket-portal-[a-zA-Z0-9]+\/portal\.db$/)
} else {
  assert.match(database, /^file:\/(private\/)?tmp\/.+\.db$/, 'Use a disposable temporary database')
}
const db = createClient({ url: database })
// Also verify that the server has been started against THIS database, below.
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH
const { chromium, request } = await import(
  modulePath ? pathToFileURL(modulePath).href : 'playwright'
)
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}),
})
const run = randomUUID().slice(0, 8)
const directory = await mkdtemp(resolve(tmpdir(), `casepacket-portal-${run}-`))
const password = `Disposable-${randomUUID()}!`
const evidence = []
const errorRequestIds = []
const browserErrors = []
const sensitiveTokens = []
const initialLog = process.env.CASEPACKET_PORTAL_CHECK_LOG
  ? await readFile(process.env.CASEPACKET_PORTAL_CHECK_LOG, 'utf8')
  : ''
const note = (name) => {
  evidence.push(name)
  console.log(`PASS ${name}`)
}
const expect = async (check, message) => {
  const deadline = Date.now() + 5000
  while (!(await check())) {
    assert.ok(Date.now() < deadline, message)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}
async function api(person, path, method = 'GET', data, status = 200, headers = {}) {
  const response = await person.context.request.fetch(`${origin}${path}`, {
    method,
    data,
    headers: { Origin: origin, ...headers },
    failOnStatusCode: false,
  })
  const routeName = path.split('?')[0].replace(/\/invitations\/[^/]+/, '/invitations/[token]')
  assert.ok(
    (Array.isArray(status) ? status : [status]).includes(response.status()),
    `${method} ${routeName}: expected ${status}, received ${response.status()}`,
  )
  const value = await response.json()
  if (response.status() >= 400 && !path.startsWith('/api/auth/')) {
    assert.match(value.error.requestId, /^req_[a-f0-9]{24}$/)
    assert.equal(response.headers()['x-request-id'], value.error.requestId)
    assert.deepEqual(Object.keys(value.error).sort(), ['code', 'message', 'requestId', 'retryable'])
    errorRequestIds.push(value.error.requestId)
    assert.doesNotMatch(
      JSON.stringify(value),
      /PRIVATE-[0-9a-f]{8}|support_ticket|support_message|stack|password/i,
    )
  }
  return value
}
async function mail(email, subject) {
  const files = (await readdir('.data/mail-preview')).sort().reverse()
  for (const file of files) {
    const item = JSON.parse(await readFile(resolve('.data/mail-preview', file), 'utf8'))
    if (item.to === email && item.subject.includes(subject)) {
      assert.equal(new URL(item.url).origin, origin)
      const url = new URL(item.url)
      const token = url.searchParams.get('token')
      if (token) sensitiveTokens.push(token)
      else if (url.hash) sensitiveTokens.push(url.hash)
      else sensitiveTokens.push(url.pathname.split('/').pop())
      return item.url
    }
  }
  throw new Error(`No local ${subject} preview for this run`)
}
async function screen(person, path, name, width = 390, height = 844) {
  await person.page.setViewportSize({ width, height })
  await person.page.goto(`${origin}${path}`)
  await hydrated(person.page)
  await person.page.locator('.portal, main.account-entry').waitFor()
  await person.page.evaluate(() => document.fonts.ready)
  await person.page.screenshot({
    path: `${directory}/${name}-${width}.png`,
    fullPage: true,
    animations: 'disabled',
  })
  assert.ok(
    await person.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    `Page overflow: ${name}`,
  )
}
async function assertDashboardNavigation(page) {
  const viewport = page.viewportSize()
  const trigger = page.locator('.portal-navigation-trigger')
  const rail = page.locator('.portal-rail-toggle')
  const close = page.locator('.portal-close-navigation')
  const scrim = page.locator('.portal-mobile-scrim')
  const focused = (locator) =>
    expect(
      () => locator.evaluate((button) => button === document.activeElement),
      `Focus on ${locator}`,
    )
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.waitForSelector('html.motion-ready')
    await page.setViewportSize({ width: 1280, height: 844 })
    await rail.focus()
    for (const expanded of ['false', 'true']) {
      await rail.press('Enter')
      await expect(
        async () => (await rail.getAttribute('aria-expanded')) === expanded,
        `Navigation rail expanded = ${expanded}`,
      )
    }
    await page.setViewportSize({ width: 768, height: 844 })
    await focused(trigger)
    assert.equal(
      await page.locator('#portal-navigation').isVisible(),
      false,
      'Resizing should not slide the desktop rail across the mobile page',
    )
    await trigger.press('Enter')
    await focused(close)
    await page.keyboard.press('Escape')
    await focused(trigger)
    await trigger.press('Enter')
    await focused(close)
    await page.setViewportSize({ width: 1024, height: 844 })
    await focused(rail)
    await scrim.waitFor({ state: 'hidden' })

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForSelector('html:not(.motion-ready)')
    await page.setViewportSize({ width: 390, height: 844 })
    await focused(trigger)
    await trigger.press('Enter')
    await focused(close)
    await page.keyboard.press('Escape')
    await focused(trigger)
    assert.equal(await scrim.isVisible(), false)
  } finally {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize(viewport)
  }
}

async function assertDashboardGutter(page) {
  const viewport = page.viewportSize()
  await page.setViewportSize({ width: 1648, height: 878 })
  try {
    for (const action of ['Collapse navigation', 'Expand navigation']) {
      const toggle = page.getByRole('button', { name: action })
      await toggle.waitFor()
      // Wait for the rail animation, then compare actual edges instead of CSS variables.
      await expect(
        () =>
          page.evaluate(() => {
            const sidebar = document.querySelector('#portal-navigation').getBoundingClientRect()
            const heading = document.querySelector('#portal-page-heading').getBoundingClientRect()
            const body = document
              .querySelector('.dashboard-overview, .staff-overview-columns')
              ?.getBoundingClientRect()
            const footer = document.querySelector('.customer-footer span')?.getBoundingClientRect()
            const gap = heading.left - sidebar.right
            // The workspace gutter is fluid. Compare actual edges to its
            // 3vw target within one pixel for fractional CSS rounding.
            const expectedGap = Math.min(56, Math.max(16, innerWidth * 0.03))
            return (
              Math.abs(gap - expectedGap) < 1 &&
              heading.left === body?.left &&
              (!footer || footer.left === heading.left)
            )
          }),
        'Dashboard content and title should share the responsive gutter beside the sidebar before ' +
          action,
      )
      await toggle.click()
    }
  } finally {
    await page.setViewportSize(viewport)
  }
}
async function assertInsetFocus(locator) {
  await locator.focus()
  const focus = await locator.evaluate((node) => {
    const style = getComputedStyle(node)
    return [style.outlineStyle, style.outlineWidth, style.outlineOffset, style.boxShadow]
  })
  assert.deepEqual(focus, ['solid', '2px', '-2px', 'none'])
}
async function hydrated(page) {
  await page.waitForFunction(
    () => document.querySelector('#__nuxt')?.__vue_app__?.$nuxt?.isHydrating === false,
  )
}
async function signIn(
  person,
  destination = (url) => /^\/a\/[^/]+\/overview$/.test(url.pathname),
  signInPath = '/sign-in',
) {
  await person.page.goto(new URL(signInPath, origin).href)
  await hydrated(person.page)
  await person.page.getByLabel('Email address').fill(person.email)
  await person.page.getByLabel('Password', { exact: true }).fill(password)
  const [response] = await Promise.all([
    person.page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/auth/sign-in/email',
    ),
    person.page.getByLabel('Password', { exact: true }).press('Enter'),
  ])
  assert.equal(response.status(), 200, `Browser sign-in failed for ${person.name}`)
  try {
    const expected =
      typeof destination === 'string' ? new URL(destination, origin).href : destination
    await person.page.waitForURL(expected, { timeout: 15000 })
  } catch (error) {
    await person.page.screenshot({ path: `${directory}/signin-failure.png`, fullPage: true })
    console.log('Signin failure', await person.page.getByRole('alert').allTextContents())
    throw error
  }
}
async function person(
  name,
  {
    ui = false,
    invitationToken,
    browserSignIn = true,
    staffOnly = false,
    retryVerification = false,
    firmName,
    verifyInNewBrowser = false,
    emailDomain = 'example.test',
  } = {},
) {
  const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions()
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale,
    timezoneId: timeZone,
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (error) => browserErrors.push(error.name))
  page.on('console', (message) => {
    if (!/hydration.*mismatch/i.test(message.text())) return
    if (process.argv.includes('--release')) {
      const route = new URL(page.url()).pathname.replace(
        /\/(?:[a-zA-Z0-9_-]{16,})(?=\/|$)/g,
        '/[id]',
      )
      const detail =
        message.text().match(/Hydration [a-z ]+ mismatch/i)?.[0] || 'Hydration mismatch'
      const components = [...message.text().matchAll(/at <([A-Z][a-zA-Z0-9]+)(?:[ >])/g)]
      browserErrors.push(
        [route, detail, ...components.slice(0, 3).map((entry) => entry[1])].join(' '),
      )
    } else browserErrors.push('HydrationMismatch')
  })
  const result = { context, page, name, email: `${name.toLowerCase()}-${run}@${emailDomain}` }
  const invitationPath = invitationToken ? `/invite/${invitationToken}` : undefined
  if (ui) {
    if (invitationPath) {
      await page.goto(origin + invitationPath)
      await hydrated(page)
      await page.getByRole('link', { name: 'Create account and join', exact: true }).click()
      await page.waitForURL((url) => url.pathname === '/sign-up')
      const email = page.getByLabel('Email address')
      assert.equal(await email.inputValue(), result.email)
      assert.equal(await email.getAttribute('readonly'), '')
    } else {
      await screen(result, '/sign-up', 'sign-up')
      await page.getByRole('radio', { name: firmName ? /^My chamber or firm/ : /^Just me/ }).check()
      if (firmName) {
        await page.getByLabel('Chamber or firm name').fill(firmName)
        await page.getByLabel('How many people will use CasePacket?').click()
        await page.getByRole('option', { name: '2–3', exact: true }).click()
      }
      await page.getByLabel('Email address').fill(result.email)
    }
    await page.getByLabel('Full name').fill(name)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page
      .getByRole('button', {
        name: invitationPath ? /^Create account and join / : /^Create account$/,
      })
      .click()
    await page.waitForURL((url) => url.pathname === '/verify-email')
    await page.getByRole('button', { name: /^Resend in / }).waitFor()
    assert.equal(await page.getByRole('button', { name: /^Resend in / }).isDisabled(), true)
  } else {
    await api(result, '/api/auth/sign-up/email', 'POST', {
      name,
      email: result.email,
      password,
      signupAccountType: staffOnly ? undefined : 'personal',
    })
  }

  // Assert DB identity before any fixture updates; this proves server/database isolation.
  const record = await db.execute({
    sql: 'SELECT id FROM user WHERE email = ?',
    args: [result.email],
  })
  assert.equal(record.rows.length, 1, 'Server and verification database differ')
  result.id = String(record.rows[0].id)
  const originalVerification = retryVerification ? await mail(result.email, 'Verify') : undefined
  const denied = await api(
    result,
    '/api/auth/sign-in/email',
    'POST',
    { email: result.email, password },
    403,
  )
  assert.equal(denied.code, 'EMAIL_NOT_VERIFIED')
  if (retryVerification) {
    const duplicate = await api(
      result,
      '/api/auth/sign-up/email',
      'POST',
      {
        name,
        email: result.email.toUpperCase(),
        password,
        signupAccountType: 'personal',
      },
      409,
    )
    assert.equal(duplicate.code, 'ACCOUNT_ALREADY_EXISTS')
    assert.ok(
      (await mail(result.email, 'Verify')) === originalVerification,
      'Cooldown must reuse the original code',
    )
    await db.execute({
      sql: 'UPDATE user SET verification_email_sent_at = ? WHERE id = ?',
      args: [Date.now() - 60 * 60_000, result.id],
    })
    await api(
      result,
      '/api/auth/sign-in/email',
      'POST',
      { email: result.email, password: 'wrong' },
      401,
    )
    assert.ok(
      (await mail(result.email, 'Verify')) === originalVerification,
      'Wrong password must not resend',
    )

    await page.goto(origin + '/sign-in')
    await hydrated(page)
    await page.getByLabel('Email address').fill(result.email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL((url) => url.pathname === '/verify-email')
    await page
      .getByText('Confirm your email address to finish signing in.', { exact: false })
      .waitFor()
    assert.ok(
      (await mail(result.email, 'Verify')) !== originalVerification,
      'Sign-in must send a fresh code',
    )
  }
  if (staffOnly) {
    await db.execute({
      sql: "INSERT INTO staff_access (user_id, role, active, created_at) VALUES (?, 'super_admin', 1, ?)",
      args: [result.id, Date.now()],
    })
  }
  const verification = new URL(await mail(result.email, 'Verify'))
  assert.equal(verification.pathname, '/verify-email')
  const params = new URLSearchParams(verification.hash.slice(1))
  assert.equal(params.get('email'), result.email)
  const otp = params.get('code') || ''
  assert.match(otp, /^\d{6}$/)
  if (verifyInNewBrowser) {
    const other = await browser.newContext()
    try {
      const linkedPage = await other.newPage()
      linkedPage.on('console', (message) => {
        if (message.text().includes(otp)) browserErrors.push('Verification code in browser console')
      })
      await linkedPage.goto(verification.href)
      await linkedPage.getByRole('heading', { name: 'Email confirmed', exact: true }).waitFor()
      await linkedPage.getByRole('link', { name: 'Open your workspace' }).click()
      await linkedPage.waitForURL((url) => /^\/a\/[^/]+\/overview$/.test(url.pathname))
      await linkedPage.getByRole('heading', { name: firmName?.trim(), exact: true }).waitFor()
    } finally {
      await other.close()
    }
  } else if (ui) {
    await page.getByLabel('Confirmation code').fill(otp)
    await page.getByRole('button', { name: 'Confirm email', exact: true }).click()
    await page.waitForURL((url) => /^\/a\/[^/]+\/overview$/.test(url.pathname))
  } else {
    await api(result, '/api/auth/email-otp/verify-email', 'POST', { email: result.email, otp })
  }
  if (browserSignIn) {
    if (!invitationPath) {
      // Finish loading the confirmed workspace before ending the first session.
      if (ui && !verifyInNewBrowser) await page.locator('.dashboard-access').waitFor()
      await context.clearCookies()
      await signIn(result)
    }
    result.accounts = (await api(result, '/api/portal/context')).accounts
  }
  return result
}
async function invite(owner, recipient, accountId, role = 'member') {
  const path = `/api/membership/accounts/${accountId}/invitations`
  await api(owner, path, 'POST', { email: recipient.email, role })
  return new URL(await mail(recipient.email, 'Invitation')).pathname.split('/').pop()
}

async function verifyAccountSwitching() {
  const page = await browser.newPage({ reducedMotion: 'reduce', colorScheme: 'dark' })
  try {
    await screen({ page }, '/sign-in?returnTo=%2Fportal%2Faccounts', 'account-sign-in', 1440, 900)
    const video = await page.locator('video').elementHandle()
    assert.ok(
      await video.evaluate(
        (el) => el.paused && el.muted && el.loop && el.playsInline && !el.controls,
      ),
    )
    await page.getByRole('button', { name: 'Switch to light mode' }).click()
    await page.getByRole('link', { name: 'Create an account' }).click()
    await page.getByRole('heading', { name: 'Create your account' }).waitFor()
    assert.ok(await video.evaluate((el) => el.isConnected), 'Switching forms must keep the video')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
    await page.setViewportSize({ width: 320, height: 640 })
    await page.getByRole('radio', { name: /^My chamber or firm/ }).check()
    await page.getByLabel('Chamber or firm name').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.getByRole('link', { name: 'Sign in', exact: true }).first().click()
    await page.getByRole('heading', { name: 'Welcome back.' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('returnTo'), '/portal/accounts')
    assert.ok(await video.evaluate((el) => el.isConnected && el.paused))
    assert.equal(await page.locator('form').count(), 1)
    assert.equal(await page.locator('h1:focus').count(), 1)
    note('Account switching keeps the scene, theme and return path with reduced motion')
  } finally {
    await page.close()
  }
}

async function verifyOnboarding() {
  await verifyAccountSwitching()
  const owner = await person('OnboardingSolo', { ui: true, retryVerification: true })
  const personalPath = `/a/${owner.accounts[0].id}`
  await owner.page.getByRole('heading', { name: 'Your workspace', exact: true }).waitFor()
  assert.equal(await owner.page.getByRole('link', { name: 'Members', exact: true }).count(), 0)
  assert.equal(await owner.page.getByRole('link', { name: 'Invite your team' }).count(), 0)
  await owner.page.goto(`${origin}${personalPath}/members`)
  await owner.page.getByRole('heading', { name: 'Members unavailable' }).waitFor()
  await owner.page.getByRole('link', { name: 'Return to workspace home' }).waitFor()
  assert.equal(await owner.page.getByRole('button', { name: 'Send invitation' }).count(), 0)
  assert.equal(await owner.page.getByRole('heading', { name: 'Your licence seat' }).count(), 0)
  const computersUrl = `${origin}/api/accounts/${owner.accounts[0].id}/computers`
  await owner.page.route(computersUrl, (route) =>
    route.fulfill({ status: 503, json: { error: { code: 'DEPENDENCY_UNAVAILABLE' } } }),
  )
  await owner.page.getByRole('link', { name: 'Return to workspace home' }).click()
  const computers = owner.page.getByRole('region', { name: 'Registered computers' })
  await computers.getByText('Couldn’t load registered computers.').waitFor()
  await owner.page.unroute(computersUrl)
  await computers.getByRole('button', { name: 'Try again' }).click()
  await computers.getByText('No computers registered yet').waitFor()
  await computers
    .getByText('Your computer will appear here automatically after activation.')
    .waitFor()
  assert.equal(new URL(owner.page.url()).pathname, `${personalPath}/overview`)
  await api(
    owner,
    `/api/membership/accounts/${owner.accounts[0].id}/invitations`,
    'POST',
    {
      email: owner.email,
      role: 'member',
    },
    404,
  )

  const firmName = '  Rao & Partners ' + 'Chamber'.repeat(9) + '  '
  const firm = await person('OnboardingFirm', { ui: true, firmName, verifyInNewBrowser: true })
  assert.deepEqual(
    firm.accounts.map(({ name, accountType }) => [name, accountType]),
    [[firmName.trim(), 'organisation']],
  )
  await screen(firm, '/portal', 'firm-signup-home')
  await firm.page.getByRole('heading', { name: firmName.trim(), exact: true }).waitFor()
  await firm.page
    .locator('.portal-header-description')
    .filter({ hasText: /matters and documents in the CasePacket desktop app/ })
    .waitFor()
  const details = firm.page.getByRole('complementary', { name: 'Workspace details' })
  await details.waitFor()
  assert.equal(await details.getByRole('link').count(), 0)
  await firm.page.getByRole('button', { name: 'Open navigation' }).click()
  const navigation = firm.page.getByRole('navigation', { name: 'Workspace' })
  for (const name of ['Plans & billing', 'Members', 'Activity log', 'Support']) {
    await navigation.getByRole('link', { name, exact: true }).waitFor()
  }
  await firm.page.keyboard.press('Escape')
  await navigation.waitFor({ state: 'hidden' })
  await firm.page.getByRole('button', { name: 'Email me the download link' }).waitFor()
  await firm.page.getByRole('link', { name: 'Invite your team' }).waitFor()
  const checklist = firm.page.getByRole('region', { name: 'Set up your workspace' })
  await checklist.getByText('0 of 3 complete').waitFor()
  const access = firm.page.locator('.dashboard-access')
  assert.ok((await access.innerText()).includes(firm.email))
  const emailButton = access.getByRole('button', { name: 'Email me the download link' })
  await checklist.getByText('Activate your free trial (desktop app only)').waitFor()
  await checklist.getByRole('button', { name: 'Get the installer on your computer' }).click()
  assert.ok(await emailButton.evaluate((button) => button === document.activeElement))
  await firm.page.keyboard.press('Tab')
  await firm.page.keyboard.press('Tab')
  assert.ok(
    await access
      .getByRole('button', { name: 'Check activation' })
      .evaluate((button) => button === document.activeElement),
  )
  await firm.page.route(
    `${origin}/api/accounts/${firm.accounts[0].id}/download-link-email`,
    (route) => route.fulfill({ json: { sent: true, resetAt: Date.now() + 60000 } }),
    { times: 1 },
  )
  await emailButton.click()
  await checklist.getByText('Open the emailed link on your computer').waitFor()
  await checklist.getByText('0 of 3 complete').waitFor()
  await access.getByText(/Daily email limit reached/).waitFor()
  assert.ok(await access.getByRole('button', { name: 'Send again' }).isDisabled())
  const convert = firm.page.getByRole('button', { name: 'Convert to personal workspace' })
  await convert.click()
  const review = firm.page.getByRole('dialog', { name: 'Convert to a personal workspace?' })
  await review.getByText(firmName.trim(), { exact: false }).waitFor()
  await review.getByRole('button', { name: 'Cancel' }).click()
  await review.waitFor({ state: 'hidden' })
  assert.equal((await api(firm, '/api/portal/context')).accounts[0].accountType, 'organisation')
  const token = await invite(firm, owner, firm.accounts[0].id)
  await firm.page.reload()
  await checklist.getByText('Open the emailed link on your computer').waitFor()
  await checklist.getByText('1 of 3 complete').waitFor()
  await checklist.getByText('Invitation sent', { exact: true }).waitFor()
  const verificationBefore = await mail(owner.email, 'Verify')
  await owner.context.clearCookies()
  await owner.page.goto(`${origin}/sign-up?returnTo=${encodeURIComponent(`/invite/${token}`)}`)
  await hydrated(owner.page)
  await owner.page.getByLabel('Full name').fill('Duplicate Name')
  await owner.page.getByLabel('Password', { exact: true }).fill('DifferentPassword')
  await owner.page.getByRole('button', { name: /^Create account and join/ }).click()
  const duplicate = owner.page.getByRole('alert').filter({ hasText: 'An account already exists' })
  await duplicate.waitFor()
  assert.equal(new URL(owner.page.url()).pathname, '/sign-up')
  assert.equal(await mail(owner.email, 'Verify'), verificationBefore)
  await duplicate.getByRole('link', { name: 'Sign in' }).click()
  await owner.page.waitForURL('**/sign-in?**')
  assert.equal(new URL(owner.page.url()).searchParams.get('returnTo'), `/invite/${token}`)
  await signIn(
    owner,
    `/invite/${token}`,
    `/sign-in?returnTo=${encodeURIComponent(`/invite/${token}`)}`,
  )
  await owner.page.getByRole('button', { name: 'Accept invitation' }).click()
  await owner.page.waitForURL(`**/a/${firm.accounts[0].id}/overview`)
  await owner.page.getByRole('heading', { name: firmName.trim(), exact: true }).waitFor()
  assert.equal(await owner.page.getByRole('link', { name: 'Invite your team' }).count(), 0)
  assert.equal(await owner.page.getByRole('heading', { name: 'Set up your workspace' }).count(), 0)
  await screen(owner, '/portal/accounts', 'onboarding-workspaces')
  await owner.page.getByText('Create a chamber or firm workspace', { exact: true }).click()
  await owner.page.getByLabel('Chamber or firm name').fill('New Firm Workspace')
  await owner.page.getByRole('button', { name: 'Create workspace' }).click()
  await owner.page.getByRole('heading', { name: 'New Firm Workspace', exact: true }).waitFor()
  assert.match(new URL(owner.page.url()).pathname, /^\/a\/[^/]+\/overview$/)
  const { accountId } = await api(firm, '/api/membership/organisations', 'POST', {
    name: 'Solo practice',
  })
  await api(firm, `/api/accounts/${firm.accounts[0].id}/download`, 'POST', {
    platform: 'windows-x64',
    version: 'store',
  })
  const original = await api(firm, `/api/accounts/${firm.accounts[0].id}/overview`)
  assert.equal(original.firmSetup.installerRequested, true)
  assert.equal(
    (await api(firm, `/api/accounts/${accountId}/overview`)).firmSetup.installerRequested,
    false,
  )
  await firm.page.goto(`${origin}/a/${accountId}/overview`)
  await hydrated(firm.page)
  await convert.click()
  await review.getByRole('button', { name: 'Convert workspace' }).click()
  await firm.page.getByRole('heading', { name: 'Your workspace', exact: true }).waitFor()
  const converted = await api(firm, `/api/accounts/${accountId}/overview`)
  assert.equal(converted.account.accountType, 'personal')
  assert.equal(converted.canSwitchToPersonal, false)
  note('Workspace conversion can be cancelled and requires confirmation')
  note(
    'Solo permissions, duplicate signup recovery, separate-browser verification, invitations, and named firm dashboards',
  )
}

async function desktopSignIn(
  person,
  { clientId, redirectUri },
  { staffOnly = false, confirmIdentity = false, switchFrom } = {},
) {
  const verifier = randomUUID() + randomUUID()
  const state = randomUUID()
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid profile email offline_access',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state,
    prompt: confirmIdentity ? 'login consent' : 'consent',
  })
  if (switchFrom) {
    await person.context.clearCookies()
    await api(person, '/api/auth/sign-in/email', 'POST', { email: switchFrom.email, password })
  }
  const authorize = () =>
    person.context.request.get(`${origin}/api/auth/oauth2/authorize?${query}`, {
      headers: { Accept: 'text/html' },
      maxRedirects: 0,
    })
  const response = await authorize()
  if (staffOnly) {
    // Forced consent redirects before the provider checks the customer role.
    // Staff must be denied both the consent details and direct authorization.
    assert.equal(response.status(), 302)
    const consent = new URL(response.headers().location, origin)
    assert.equal(consent.origin, origin)
    assert.equal(consent.pathname, '/consent')
    assert.equal(consent.searchParams.has('code'), false)
    await api(person, '/api/portal/oauth-request' + consent.search, 'GET', undefined, 403)
    await person.page.goto(consent.href)
    await hydrated(person.page)
    await person.page.getByText(/Use a verified customer account/).waitFor()
    await person.page.getByRole('button', { name: 'Switch account' }).waitFor()
    assert.equal(await person.page.getByRole('button', { name: 'Connect app' }).count(), 0)
    query.delete('prompt')
    assert.equal((await authorize()).status(), 403)
    return
  }
  assert.equal(response.status(), 302, 'Desktop authorization opens the sign-in flow')
  let next = new URL(response.headers().location, origin)
  let approval
  if (confirmIdentity) {
    assert.equal(next.pathname, '/sign-in')
    await person.page.goto(next.href)
    await hydrated(person.page)
    await person.page
      .getByText('Sign in with your dashboard account to open the CasePacket desktop app.')
      .waitFor()
    await person.page.getByLabel('Email address', { exact: true }).fill(person.email)
    await person.page.getByLabel('Password', { exact: true }).fill(password)
    const visited = []
    const record = (frame) => {
      if (frame === person.page.mainFrame()) visited.push(frame.url())
    }
    person.page.on('framenavigated', record)
    try {
      const approved = person.page.waitForResponse(
        (result) => new URL(result.url()).pathname === '/api/auth/oauth2/consent',
        { timeout: 10_000 },
      )
      await person.page.getByRole('button', { name: 'Sign in', exact: true }).click()
      const result = await approved
      assert.ok(result.ok())
      approval = await result.json()
      assert.equal(
        visited.some((url) => url.startsWith(origin + '/consent')),
        false,
      )
    } finally {
      person.page.off('framenavigated', record)
    }
  } else {
    if (switchFrom) {
      const { page } = person
      assert.equal(next.pathname, '/consent')
      await page.goto(next.href)
      await hydrated(page)
      await page.locator('.account-access .glass #account-heading').waitFor()
      assert.equal(await page.locator('input[type=password]').count(), 0)
      await page.getByText(switchFrom.email, { exact: true }).waitFor()
      const switchAccount = page.getByRole('button', { name: 'Switch account' })
      assert.equal(
        await switchAccount.evaluate((el) => getComputedStyle(el).textDecorationLine),
        'none',
      )
      await switchAccount.focus()
      await switchAccount.press('Enter')
      await page.waitForURL((url) => url.pathname === '/sign-in')
      await hydrated(page)
      assert.equal(await api(person, '/api/auth/get-session'), null)
      await page.getByLabel('Email address').fill(person.email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await page.waitForURL((url) => url.pathname === '/consent')
      await page.getByText(person.email, { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Connect app' }).waitFor()
      next = new URL(page.url())
    } else if (next.pathname === '/sign-in') {
      await signIn(person, (url) => url.pathname === '/consent', next.href)
      next = new URL(person.page.url())
    }
    assert.equal(next.pathname, '/consent')
    const details = await api(person, '/api/portal/oauth-request' + next.search)
    assert.equal(details.accountEmail, person.email)
    approval = await api(person, '/api/auth/oauth2/consent', 'POST', {
      accept: true,
      oauth_query: next.search.slice(1),
    })
  }
  const callback = new URL(approval.url)
  assert.equal(callback.protocol + callback.pathname, redirectUri)
  assert.equal(callback.searchParams.get('state'), state)
  const desktop = await request.newContext({ baseURL: origin })
  try {
    const tokens = await desktop.post('/api/auth/oauth2/token', {
      form: {
        grant_type: 'authorization_code',
        client_id: clientId,
        redirect_uri: redirectUri,
        code: callback.searchParams.get('code'),
        code_verifier: verifier,
      },
    })
    const body = await tokens.json()
    assert.equal(tokens.status(), 200, `Desktop PKCE exchange ${body.error || body.code || ''}`)
    sensitiveTokens.push(body.access_token)
    const response = await desktop.get('/api/auth/oauth2/userinfo', {
      headers: { Authorization: 'Bearer ' + body.access_token },
    })
    assert.equal(response.status(), 200)
    const profile = await response.json()
    assert.equal(profile.email, person.email)
    const { rows } = await db.execute({
      sql: `SELECT a.id, a.name, a.account_type AS accountType, m.role
        FROM customer_account a JOIN account_membership m ON a.id = m.account_id
        WHERE m.user_id = ? ORDER BY CASE a.account_type WHEN 'personal' THEN 0 ELSE 1 END, a.name, a.id`,
      args: [person.id],
    })
    assert.equal(Object.hasOwn(profile, 'matterdraft_accounts'), false)
    assert.deepEqual(
      profile.casepacket_accounts,
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        accountType: row.accountType,
        role: row.role,
      })),
    )
    return body.access_token
  } finally {
    await desktop.dispose()
  }
}

async function verifyRelease() {
  const owner = await person('ReleaseOwner')
  const first = await person('ReleaseMember')
  const second = await person('ReleasePeer')
  const staff = await person('ReleaseStaff', { browserSignIn: false })
  await db.execute({
    sql: "INSERT INTO staff_access (user_id, role, active, created_at) VALUES (?, 'super_admin', 1, ?)",
    args: [staff.id, Date.now()],
  })
  await signIn(staff, '/internal/overview')
  const personal = owner.accounts[0].id
  const { accountId: organisation } = await api(owner, '/api/membership/organisations', 'POST', {
    name: 'Synthetic release workspace',
  })
  for (const member of [first, second]) {
    const token = await invite(owner, member, organisation)
    await api(member, '/api/membership/invitations/' + token, 'POST', { action: 'accept' })
  }

  const localDate = (offset) => {
    const date = new Date(Date.now() + offset)
    return new Date(date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  }
  const day = 86_400_000
  async function staffTerm(account, path, seats) {
    await screen(staff, path, 'staff-term-' + (seats === 1 ? 'personal' : 'organisation'))
    const panel =
      seats === 1
        ? staff.page.getByRole('region', { name: owner.accounts[0].name, exact: true })
        : staff.page
    const page = panel.getByRole('heading', { name: 'Licence terms', exact: true }).locator('..')
    if (seats === 1) await page.locator('summary').click()
    async function confirm(revoke = false) {
      await page.getByLabel('Reason', { exact: true }).fill('Synthetic release verification')
      await page.getByRole('button', { name: 'Review change', exact: true }).click()
      await page
        .getByRole('button', {
          name: revoke ? 'Confirm revocation' : 'Confirm licence term',
        })
        .click()
    }
    async function termId() {
      const { terms } = await api(staff, '/api/internal/licence-terms/' + account)
      return terms.find((term) => !term.revokedAt).id
    }
    if (seats > 1) await page.getByLabel('Seats', { exact: true }).fill(String(seats))
    await page.getByLabel('Start in your device time zone').fill(localDate(-day))
    await page.getByLabel('End in your device time zone').fill(localDate(20 * day))
    await page.getByLabel('Reference', { exact: true }).fill('RELEASE-VERIFY')
    await confirm()
    await page.getByText('Licence term saved.', { exact: true }).waitFor()
    await page.getByLabel(/^Action/).selectOption('revise')
    await page.getByLabel(/^Term/).selectOption(await termId())
    const extendedEnd = localDate(25 * day)
    await page.getByLabel('End in your device time zone').fill(extendedEnd)
    await confirm()
    await page.getByText('Licence term saved.', { exact: true }).waitFor()
    await screen(owner, '/a/' + account + '/billing', 'billing-' + seats)
    const licence = owner.page.getByRole('region', { name: 'Current licence' })
    const paidThrough = await licence.locator('time').getAttribute('datetime')
    assert.equal(Date.parse(paidThrough), Date.parse(extendedEnd))
    await licence.getByText(new RegExp('IST\\. ' + seats + ' seats?\\.')).waitFor()
    await owner.page.getByRole('link', { name: 'Contact us about a licence' }).waitFor()
    assert.equal(await owner.page.getByRole('button', { name: /checkout/i }).count(), 0)
    return {
      async refuseReduction() {
        await page.getByLabel(/^Action/).selectOption('revise')
        await page.getByLabel(/^Term/).selectOption(await termId())
        await page.getByLabel('Seats', { exact: true }).fill('1')
        const response = staff.page.waitForResponse(
          (item) =>
            item.url().endsWith('/api/internal/licence-terms/' + account) &&
            item.request().method() === 'POST',
        )
        await confirm()
        assert.equal((await response).status(), 409)
        await page.getByRole('button', { name: 'Edit', exact: true }).click()
      },
      async revoke() {
        await page.getByLabel(/^Action/).selectOption('revoke')
        await page.getByLabel(/^Term/).selectOption(await termId())
        await confirm(true)
        await page.getByText('Licence revoked.', { exact: true }).waitFor()
      },
    }
  }

  await api(owner, '/api/webhooks/razorpay', 'POST', { event: 'payment_link.paid' }, 403, {
    'x-razorpay-signature': '0'.repeat(64),
  })
  const desktop = await api(staff, '/api/internal/desktop-client')
  for (const customer of [owner, first, second]) {
    customer.token = await desktopSignIn(customer, desktop)
  }
  const post = (customer, route, data, status = 200) =>
    api(customer, '/api/desktop/' + route, 'POST', data, status, {
      Authorization: 'Bearer ' + customer.token,
    })
  async function licence(customer, accountId, action, key) {
    const { x: publicKey } = key.publicKey.export({ format: 'jwk' })
    const { challengeId, payload } = await post(customer, 'licence/challenge', {
      accountId,
      publicKey,
      platform: 'macos-arm64',
    })
    const signature = sign(null, Buffer.from(payload), key.privateKey).toString('base64url')
    return post(customer, 'licence', { accountId, action, computer: { challengeId, signature } })
  }
  const keys = Array.from({ length: 3 }, () => generateKeyPairSync('ed25519'))
  function claims(grant, version) {
    const [header, payload, signature] = grant.split('.')
    const key = createPublicKey(process.env.CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY)
    assert.ok(
      verify(null, Buffer.from(header + '.' + payload), key, Buffer.from(signature, 'base64url')),
    )
    const body = JSON.parse(Buffer.from(payload, 'base64url'))
    assert.equal(body.version, version)
    assert.ok(body.exp * 1000 > Date.now())
    return body
  }

  const oldTrial = await post(second, 'trial', {
    accountId: second.accounts[0].id,
    action: 'activate',
    grantVersion: 3,
  })
  assert.equal(oldTrial.status, 'active')
  claims(oldTrial.grant, 3)
  const trial = await licence(second, second.accounts[0].id, 'activate', keys[0])
  assert.equal(claims(trial.grant, 4).kind, 'trial')
  assert.equal(
    (await licence(second, second.accounts[0].id, 'refresh', keys[1])).status,
    'computer_limit',
  )
  const moved = await licence(second, second.accounts[0].id, 'activate', keys[1])
  assert.equal(moved.status, 'active')
  assert.equal(moved.expiresAt, trial.expiresAt)
  assert.equal(
    (await licence(second, second.accounts[0].id, 'refresh', keys[0])).status,
    'computer_limit',
  )
  note('Legacy v3 trial, v4 trial and explicit computer replacement')

  const paid = await staffTerm(personal, '/internal/customers/' + owner.id, 1)
  const activated = await licence(owner, personal, 'activate', keys[0])
  assert.equal(claims(activated.grant, 4).kind, 'licence')
  assert.equal((await licence(owner, personal, 'refresh', keys[0])).status, 'active')
  assert.equal((await licence(owner, personal, 'activate', keys[1])).status, 'active')
  assert.equal((await licence(owner, personal, 'activate', keys[2])).status, 'computer_limit')
  const computerRoute = '/api/accounts/' + personal + '/computers'
  const { computers } = await api(owner, computerRoute)
  await api(owner, computerRoute, 'POST', { computerId: computers[0].id })
  assert.equal((await licence(owner, personal, 'activate', keys[2])).status, 'active')
  await paid.revoke()
  assert.equal((await licence(owner, personal, 'refresh', keys[2])).status, 'term_ended')
  claims(activated.grant, 4)
  note(
    'Personal grant, extension, billing, refresh, computer removal and replacement, and revocation',
  )

  const firm = await staffTerm(organisation, '/internal/organisations/' + organisation, 2)
  const seats = '/api/accounts/' + organisation + '/licence-seats'
  await api(owner, seats, 'POST', { action: 'assign', userId: owner.id })
  await api(owner, seats, 'POST', { action: 'assign', userId: first.id })
  await firm.refuseReduction()
  assert.equal(
    claims((await licence(first, organisation, 'activate', keys[0])).grant, 4).kind,
    'licence',
  )
  assert.equal((await licence(second, organisation, 'activate', keys[0])).status, 'no_seat')
  const home = `/a/${organisation}/overview`
  await screen(second, home, 'request-seat')
  await second.page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { value: undefined }),
  )
  await second.page.getByRole('button', { name: 'Copy seat request' }).click()
  const request = second.page.getByText(/Please assign a CasePacket licence seat/)
  assert.ok((await request.innerText()).includes(second.email))
  assert.ok((await request.innerText()).includes('Synthetic release workspace'))
  assert.equal(
    await second.page
      .getByRole('link', { name: 'Contact CasePacket support' })
      .getAttribute('href'),
    `/a/${organisation}/tickets`,
  )
  await api(owner, seats, 'POST', {
    action: 'reassign',
    userId: second.id,
    previousUserId: first.id,
  })
  assert.equal(
    (await licence(first, organisation, 'refresh', keys[0])).status,
    'assignment_removed',
  )
  assert.equal((await licence(second, organisation, 'activate', keys[0])).status, 'active')
  await screen(second, home, 'registered-computer', 1280, 900)
  const launch = second.page
    .locator('.portal-sidebar-end')
    .getByRole('link', { name: 'Open desktop app' })
  await launch.waitFor()
  assert.equal(await launch.getAttribute('href'), 'legal.casepacket.studio:/open')
  const another = second.page.getByRole('link', { name: 'Install on another computer' })
  await another.waitFor()
  await second.page.route(
    `${origin}/api/accounts/${organisation}/computers`,
    (route) => route.fulfill({ status: 503, json: { error: { code: 'DEPENDENCY_UNAVAILABLE' } } }),
    { times: 1 },
  )
  await second.page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await second.page.getByText('Couldn’t load registered computers.').waitFor()
  await another.waitFor()
  assert.equal(await second.page.getByRole('button', { name: 'Check activation' }).count(), 0)
  await second.page.getByRole('button', { name: 'Try again' }).click()
  await second.page.getByText('Couldn’t load registered computers.').waitFor({ state: 'hidden' })
  await firm.revoke()
  const expiredSeats = await api(owner, seats)
  assert.equal(expiredSeats.seatQuantity, 0)
  assert.equal(expiredSeats.seats.filter((seat) => seat.assigned && !seat.active).length, 2)
  await screen(owner, '/a/' + organisation + '/members', 'expired-assignments')
  await owner.page.getByRole('button', { name: 'Remove seat from ' + owner.name }).click()
  await owner.page.getByRole('button', { name: 'Confirm removal' }).click()
  await owner.page.getByText('Seat removed.').waitFor()
  assert.equal((await api(owner, seats)).seats.filter((seat) => seat.assigned).length, 1)
  const remaining = owner.page.getByRole('button', { name: 'Remove seat from ' + second.name })
  await remaining.waitFor()
  await owner.page.getByRole('button', { name: 'Review ' + second.name }).click()
  await owner.page.getByRole('button', { name: 'Remove member' }).click()
  await owner.page.getByText('Member removed.').waitFor()
  await remaining.waitFor({ state: 'detached' })
  assert.equal((await api(owner, seats)).seats.filter((seat) => seat.assigned).length, 0)
  note(
    'Organisation grant, extension, billing, reduction refusal, reassignment, revocation and seat cleanup',
  )

  const installationId = randomUUID()
  const base = { accountId: personal, installationId }
  const sendReport = (body, status) => post(owner, 'ai-reporting', { ...base, ...body }, status)
  const consent = await sendReport({ action: 'enroll_usage' })
  assert.equal(consent.enabled, true)
  await screen(owner, '/a/' + personal + '/ai-reporting', 'reporting-default')
  await owner.page.getByText('Your desktop installations', { exact: true }).waitFor()
  const { consentVersion } = consent
  const hour = Math.floor(Date.now() / 3_600_000)
  const diagnostic = { id: randomUUID(), kind: 'test_passed', hour, model: 'essential' }
  const report = (events, status) =>
    sendReport({ action: 'report', consentVersion, events }, status)
  const metrics = () => api(staff, '/api/internal/ai-analytics')
  const before = await metrics()
  await report([diagnostic])
  assert.equal((await metrics()).coverage.activeSevenDays, before.coverage.activeSevenDays)
  const job = { jobId: randomUUID(), feature: 'AI-05' }
  const requested = { id: randomUUID(), kind: 'job_requested', hour, job }
  const terminal = {
    id: randomUUID(),
    kind: 'job_terminal',
    hour,
    model: 'essential',
    job: {
      ...job,
      outcome: 'completed',
      durationMs: 800,
      executed: true,
      usedModels: ['essential'],
    },
  }
  for (const key of ['documentId', 'matterId', 'filename', 'path', 'prompt', 'output']) {
    await report([{ ...terminal, job: { ...terminal.job, [key]: true } }], 422)
  }
  assert.deepEqual((await report([requested, terminal])).accepted, [requested.id, terminal.id])
  const { coverage, features } = await metrics()
  assert.equal(coverage.activeSevenDays, before.coverage.activeSevenDays + 1)
  const feature = features.find(({ feature }) => feature === 'AI-05')
  const previous = before.features.find(({ feature }) => feature === 'AI-05')
  for (const metric of ['requested', 'completed', 'executed']) {
    assert.equal(feature[metric], (previous?.[metric] ?? 0) + 1)
  }
  await screen(staff, '/internal/ai-analytics', 'reporting-metrics', 1280)
  await staff.page.getByRole('heading', { name: 'App usage', exact: true }).waitFor()
  await owner.page.reload()
  await hydrated(owner.page)
  await owner.page.getByRole('button', { name: 'Delete my usage reports' }).click()
  await owner.page.getByRole('button', { name: 'Confirm deletion' }).click()
  await owner.page.getByText('Your usage reports were deleted.').waitFor()
  await report([{ ...diagnostic, id: randomUUID() }], 403)
  assert.ok((await sendReport({ action: 'enroll_usage' })).consentVersion > consentVersion)
  note('Synthetic reporting intake, analytics counts and coverage, deletion and re-enrollment')
}

async function verifyGpuChecks() {
  const accountId = randomUUID()
  const installationId = randomUUID()
  const hour = Math.floor(Date.now() / 3_600_000)
  const hashed = await hashPassword(password)
  const viewer = async (name, staff = false) => {
    const id = randomUUID()
    const email = `${name}-${run}@example.test`
    const context = await browser.newContext()
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    page.on('pageerror', (error) => browserErrors.push(error.name))
    page.on('console', (message) => {
      if (/hydration.*mismatch/i.test(message.text())) browserErrors.push('HydrationMismatch')
    })
    await db.batch(
      [
        {
          sql: 'INSERT INTO user (id,name,email,canonical_email,email_verified,created_at,updated_at) VALUES (?,?,?,?,1,?,?)',
          args: [id, name, email, email, Date.now(), Date.now()],
        },
        {
          sql: "INSERT INTO account (id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES (?,?,'credential',?,?,?,?)",
          args: [randomUUID(), id, id, hashed, Date.now(), Date.now()],
        },
        ...(staff
          ? [
              {
                sql: "INSERT INTO staff_access (user_id,role,active,created_at) VALUES (?,'super_admin',1,?)",
                args: [id, Date.now()],
              },
            ]
          : [
              {
                sql: "INSERT INTO customer_account (id,name,account_type,created_at) VALUES (?,'Synthetic GPU firm','organisation',?)",
                args: [accountId, Date.now()],
              },
              {
                sql: "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES (?,?,'admin',?)",
                args: [accountId, id, Date.now()],
              },
            ]),
      ],
      'write',
    )
    const person = { id, email, context, page }
    await api(person, '/api/auth/sign-in/email', 'POST', { email, password })
    return person
  }
  const owner = await viewer('gpu-firm')
  const staff = await viewer('gpu-staff', true)
  const gpuDiagnostic = {
    id: randomUUID(),
    kind: 'gpu_check',
    hour,
    schema_version: 1,
    gpu_check: {
      appVersion: '1.2.3',
      os: 'windows',
      osBuild: '10.0.26100',
      cpuModel: 'Intel Core i9-14900K',
      physicalCores: 6,
      performanceCores: null,
      logicalCores: 12,
      installedRamBytes: 16 * 1024 ** 3,
      cpuWorker: 'avx2',
      vulkanWorkerSha256: 'a'.repeat(64),
      loaderPresent: false,
      outcome: 'loader_missing',
      probeMs: 29,
      workerExitCode: 0xc0000135,
      adapters: [],
      selectedBackend: 'cpu',
      reason: 'probe_failed',
      runtimeFailure: null,
      integratedCheck: null,
    },
  }
  const consent = await updateAiReporting(db, owner.id, accountId, {
    action: 'enroll_usage',
    accountId,
    installationId,
  })
  const saved = await updateAiReporting(db, owner.id, accountId, {
    action: 'report',
    accountId,
    installationId,
    consentVersion: consent.consentVersion,
    events: [gpuDiagnostic],
  })
  assert.deepEqual(saved.accepted, [gpuDiagnostic.id])
  await api(owner, '/api/internal/ai-gpu-checks', 'GET', undefined, 403)
  await owner.page.goto(origin + '/internal/ai-gpu-checks')
  await owner.page.waitForURL((url) => !url.pathname.startsWith('/internal/'))
  assert.equal(await owner.page.getByRole('link', { name: 'GPU checks', exact: true }).count(), 0)
  await screen(staff, '/internal/ai-gpu-checks', 'graphics-diagnostics', 1280)
  await staff.page.getByRole('heading', { name: 'GPU checks', exact: true }).waitFor()
  await staff.page.getByText('Filter reports', { exact: true }).click()
  await staff.page.getByLabel('From (UTC)').waitFor()
  await staff.page.getByLabel('Through (UTC)').waitFor()
  await staff.page.getByRole('columnheader', { name: 'Time (UTC)' }).waitFor()
  await staff.page.getByRole('combobox', { name: 'Outcome' }).selectOption('loader_missing')
  await staff.page.getByRole('button', { name: 'Apply filters' }).click()
  const gpuList = staff.page.getByRole('region', { name: 'Reports', exact: true })
  await gpuList.getByRole('cell', { name: 'Loader missing', exact: true }).first().waitFor()
  await gpuList
    .getByRole('button', { name: /^Details for/ })
    .first()
    .click()
  await staff.page.getByText('0xc0000135', { exact: true }).waitFor()
  note(
    'GPU checks use the reporting intake, render filtered staff details and reject customer access',
  )
}

// Exercise the real local auth, membership and support endpoints, without browser route stubs.
async function verifyDashboards() {
  const emailDomain = process.env.CASEPACKET_PORTAL_CHECK_EMAIL_DOMAIN || 'example.test'
  const customer = await person('Advocate', {
    ui: true,
    firmName: 'Kumar and Das Commercial Disputes Chamber',
    emailDomain,
  })
  const accountId = customer.accounts[0].id
  const staff = await person('Administrator', {
    browserSignIn: false,
    staffOnly: true,
    emailDomain,
  })
  await staff.context.clearCookies()
  await signIn(staff, '/internal/overview')
  assert.equal((await api(staff, '/api/portal/context')).staffRole, 'super_admin')
  const subject = `Laptop registration after changing chambers ${run}`
  await api(customer, `/api/accounts/${accountId}/tickets`, 'POST', {
    subject,
    body: 'How can we move the installation to a new computer?',
    category: 'question',
    submissionKey: randomUUID(),
  })
  for (const [viewer, role, home] of [
    [customer, 'customer', `/a/${accountId}/overview`],
    [staff, 'admin', '/internal/overview'],
  ]) {
    const { page } = viewer
    await page.goto(origin + home)
    await hydrated(page)
    await page.locator('.dashboard-overview, .staff-overview-columns').first().waitFor()
    await assertDashboardGutter(page)
    await assertDashboardNavigation(page)
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'no-preference' })
      await page.goto(origin + home)
      await hydrated(page)
      await page.locator('html.motion-ready').waitFor()
      await page.locator(role === 'admin' ? '#signup-period' : '.dashboard-access').waitFor()
      if ((await page.locator('html').getAttribute('data-theme')) !== theme)
        await page.locator('.theme-toggle:visible').first().click()
      await page.locator(`html[data-theme="${theme}"]`).waitFor()
      await page.evaluate(() => document.fonts.ready)
      const header = await page.locator('.portal-page-header').evaluate((element) => {
        const style = getComputedStyle(element)
        return { surface: style.backgroundColor, rule: style.borderImageSource }
      })
      const dark = theme === 'dark'
      assert.equal(header.surface, dark ? 'rgb(13, 19, 43)' : 'rgb(255, 254, 250)')
      assert.equal(header.rule.includes('linear-gradient'), dark)
      const action = page.locator(role === 'admin' ? '.staff-refresh' : '.portal-launch').first()
      assert.equal(
        await action.evaluate((element) =>
          getComputedStyle(element).backgroundImage.includes('linear-gradient'),
        ),
        dark,
        `${role} ${theme} primary action`,
      )
      for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 844 })
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${role} ${theme} overflow at ${width}px`,
        )
        if (width === 1440 || width === 320)
          await page.screenshot({
            path: `${directory}/${role}-${theme}-${width}.png`,
            fullPage: true,
          })
      }
      if (role === 'admin') {
        const period = page.locator('#signup-period')
        await period.scrollIntoViewIfNeeded()
        const height = () => period.evaluate((el) => el.parentElement.offsetHeight)
        const before = await height()
        const response = page.waitForResponse((r) => {
          const url = new URL(r.url())
          return (
            url.pathname === '/api/internal/overview' &&
            url.searchParams.get('days') === '30' &&
            r.ok()
          )
        })
        await period.click()
        await page.getByRole('option', { name: 'Last 30 days' }).click()
        await response
        assert.equal(await height(), before, 'Period selection should not wrap the toolbar')
      }
      await page.locator('.portal-navigation-trigger').click()
      await page.locator('.portal-sidebar a[href$="/tickets"]').click()
      const search = page.locator('#ticket-search')
      if (role === 'admin') {
        await search.fill(run)
        await search.press('Enter')
      }
      await page.getByRole('link', { name: subject, exact: true }).first().waitFor()
      await page.locator('.portal-mobile-scrim').waitFor({ state: 'hidden' })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (role === 'admin') {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.goto(origin + '/internal/ai-analytics')
        await hydrated(page)
        const controls = page.getByRole('group', { name: 'Report controls' })
        const period = controls.getByRole('combobox', { name: 'Report period' })
        const refresh = controls.getByRole('button', { name: 'Refresh', exact: true })
        const status = controls.getByRole('status')
        await status
          .getByText(/Last 30 days/)
          .first()
          .waitFor()
        const tabs = page.getByRole('tablist', { name: 'AI report sections' })
        const first = tabs.getByRole('tab', { name: 'AI features', selected: true })
        await first.focus()
        await first.press('ArrowRight')
        await tabs.getByRole('tab', { name: 'App activity', selected: true }).press('ArrowRight')
        await tabs.getByRole('tab', { name: /Technical details/, selected: true }).press('Home')
        await first.waitFor()
        for (const days of ['7', '90', '30']) {
          await period.selectOption(days)
          await status
            .getByText(new RegExp('Last ' + days + ' days'))
            .first()
            .waitFor()
          assert.equal(await period.inputValue(), days)
        }
        await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/internal/ai-analytics' && r.ok(),
          ),
          refresh.click(),
        ])
        await refresh.waitFor()
        for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 844 })
          const select = await period.boundingBox()
          const action = await refresh.boundingBox()
          assert.ok(
            Math.abs(select.y + select.height - action.y - action.height) < 1,
            `Keep the report selector and refresh action on the same row at ${width}px`,
          )
          if (width <= 390) {
            const stamp = await status.boundingBox()
            assert.ok(
              stamp.y >= action.y + action.height &&
                stamp.width >= (await controls.boundingBox()).width - 1,
              'Give the updated timestamp its own row on a phone',
            )
          }
          for (const name of [/AI features/, /App activity/, /Technical details/]) {
            await tabs.getByRole('tab', { name }).click()
            await page.getByRole('tabpanel', { name }).waitFor()
            assert.ok(
              await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
              name + ' overflows at ' + width,
            )
          }
        }
      }
      note(`${role} ${theme} authenticated navigation, layout and shared support ticket`)
    }
  }
}

if (process.argv.includes('--onboarding') || process.argv.includes('--dashboards')) {
  try {
    if (process.argv.includes('--dashboards')) await verifyDashboards()
    else await verifyOnboarding()
    assert.equal((await db.execute('PRAGMA foreign_key_check')).rows.length, 0)
    assert.deepEqual(browserErrors, [], 'Uncaught portal browser errors')
    console.log(`Artifacts: ${directory}`)
  } finally {
    await browser.close()
    db.close()
  }
  process.exit(0)
}

if (process.argv.includes('--gpu-checks')) {
  try {
    await verifyGpuChecks()
    assert.equal((await db.execute('PRAGMA foreign_key_check')).rows.length, 0)
    assert.deepEqual(browserErrors, [], 'Uncaught GPU page browser errors')
  } finally {
    await browser.close()
    db.close()
  }
  process.exit(0)
}

if (process.argv.includes('--release')) {
  try {
    await verifyRelease()
    assert.equal((await db.execute('PRAGMA foreign_key_check')).rows.length, 0)
    assert.deepEqual(browserErrors, [], 'Uncaught browser errors')
    console.log(`Completed ${evidence.length} release verification groups`)
  } finally {
    await browser.close()
    db.close()
  }
  process.exit(0)
}

try {
  const owner = await person('Owner', { ui: true, retryVerification: true })
  const peer = await person('Peer')
  const admin = await person('Admin')
  const outsider = await person('Outsider')
  const staff = await person('Staff')
  const unverified = await person('Unverified')
  await db.execute({
    sql: 'UPDATE user SET email_verified = 0 WHERE id = ?',
    args: [unverified.id],
  })
  await api(unverified, '/api/portal/context', 'GET', undefined, 403)
  note(
    'UI signup, a fresh code on unverified sign-in, resend cooldown, verified sign-in and unverified session denial',
  )

  const personalHome = `/a/${owner.accounts[0].id}/overview`
  assert.equal(new URL(owner.page.url()).pathname, personalHome)
  await owner.page.getByRole('heading', { name: 'Your workspace', exact: true }).waitFor()
  await owner.page.emulateMedia({ colorScheme: 'dark' })
  await screen(owner, '/portal', 'advocate-home-dark', 1536, 1024)
  const install = owner.page.getByRole('link', { name: 'Download and install', exact: true })
  await install.waitFor()
  assert.match(await install.getAttribute('class'), /ui-button--primary/)
  const emailLink = owner.page.getByRole('button', { name: 'Email me the download link' })
  assert.match(await emailLink.getAttribute('class'), /ui-button--secondary/)
  await owner.page.setViewportSize({ width: 844, height: 390 })
  await owner.page.waitForFunction(() =>
    document.querySelector('.dashboard-install button.ui-button--primary'),
  )
  await install.waitFor()
  await emailLink.waitFor()
  await owner.page.emulateMedia({ colorScheme: 'light' })
  await screen(owner, '/portal', 'advocate-home-light')
  assert.equal(await install.count(), 0)
  assert.match(await emailLink.getAttribute('class'), /ui-button--primary/)
  assert.ok((await owner.page.locator('.dashboard-install').innerText()).includes(owner.email))
  const emailUrl = `${origin}/api/accounts/${owner.accounts[0].id}/download-link-email`
  await owner.page.route(emailUrl, (route) => route.fulfill({ json: { sent: true } }), { times: 1 })
  await emailLink.click()
  await owner.page
    .getByRole('status')
    .filter({ hasText: `Link sent to ${owner.email}` })
    .waitFor()
  await owner.page.route(
    emailUrl,
    (route) => route.fulfill({ status: 503, json: { error: { code: 'DEPENDENCY_UNAVAILABLE' } } }),
    { times: 1 },
  )
  await owner.page.getByRole('button', { name: 'Send again' }).click()
  await owner.page.getByText(/You can still use the previous email/).waitFor()
  assert.equal(await owner.page.getByText(/Link sent to/).count(), 0)
  await owner.page.getByRole('button', { name: 'Open navigation' }).click()
  assert.equal(
    await owner.page.getByRole('link', { name: 'Home', exact: true }).getAttribute('aria-current'),
    'page',
  )
  await owner.page.waitForFunction(() =>
    document.querySelector('#portal-navigation')?.contains(document.activeElement),
  )
  for (let index = 0; index < 12; index++) {
    await owner.page.keyboard.press('Tab')
    assert.ok(
      await owner.page.evaluate(() =>
        document.querySelector('#portal-navigation').contains(document.activeElement),
      ),
    )
  }
  await owner.page.keyboard.press('Escape')
  assert.equal(await owner.page.locator(':focus').getAttribute('aria-label'), 'Open navigation')
  assert.equal(
    await owner.page.getByText('Create a chamber or firm workspace', { exact: true }).count(),
    0,
  )
  const installerPage = personalHome.replace(/overview$/, 'download')
  const installerApi = '/api/accounts/' + owner.accounts[0].id + '/download'
  const signedOut = await browser.newContext()
  try {
    const direct = await signedOut.newPage()
    await direct.goto(origin + installerPage)
    await direct.waitForURL('**/sign-in?**')
    assert.equal(new URL(direct.url()).searchParams.get('returnTo'), installerPage)
    await api({ context: signedOut }, installerApi, 'GET', undefined, 401)
    await api({ context: signedOut }, installerApi, 'POST', {}, 401)
    assert.equal((await signedOut.request.get(origin + '/download')).status(), 404)
  } finally {
    await signedOut.close()
  }
  await api(unverified, installerApi, 'GET', undefined, 403)
  await api(unverified, installerApi, 'POST', {}, 403)
  await api(outsider, installerApi, 'GET', undefined, 404)
  await api(outsider, installerApi, 'POST', {}, 404)
  await api(owner, `/api/internal/customers/${owner.id}/usage`, 'GET', undefined, 403)
  await api(owner, installerApi, 'POST', { platform: 'unsupported', version: '1.2.3' }, 422)
  await owner.page.getByRole('button', { name: 'Open navigation' }).click()
  await owner.page.getByRole('link', { name: 'Download app', exact: true }).click()
  await owner.page.waitForURL('**/download')
  assert.equal(
    await owner.page.locator('.customer-side-link[aria-current="page"]').getAttribute('href'),
    installerPage,
  )
  await owner.page.waitForFunction(
    () =>
      document.activeElement === document.querySelector('main') &&
      document.querySelector('#portal-navigation').inert,
    undefined,
    { timeout: 5000 },
  )
  const microsoftStoreUrl = 'https://apps.microsoft.com/detail/9p1xshmh49cg?hl=en-US'
  const catalogueResponse = await owner.context.request.get(origin + installerApi)
  const catalogue = await catalogueResponse.json()
  assert.ok([200, 503].includes(catalogueResponse.status()))
  const installers = catalogue.installers ?? []
  if (catalogueResponse.ok()) assert.equal(catalogue.windowsStoreUrl, microsoftStoreUrl)
  else assert.equal(catalogue.error.code, 'DEPENDENCY_UNAVAILABLE')
  assert.ok(
    installers.every(({ platform, extension }) =>
      platform === 'linux-x64'
        ? ['deb', 'AppImage'].includes(extension)
        : platform === 'windows-x64'
          ? extension === 'exe'
          : platform.startsWith('macos-') && extension === 'dmg',
    ),
  )
  await screen(owner, installerPage, 'installer-windows')
  const windowsInstall = owner.page.getByRole('button', { name: 'Install for Windows' })
  const installGuide = owner.page.getByRole('dialog', { name: 'Install CasePacket' })
  await windowsInstall.press('Enter')
  const storeLink = installGuide.getByRole('link', { name: /^Open Microsoft Store/ })
  assert.equal(await storeLink.getAttribute('href'), microsoftStoreUrl)
  await installGuide.getByText('Open CasePacket in the Microsoft Store.', { exact: true }).waitFor()
  const macLinks = owner.page.getByRole('link', { name: /^Install Mac/ })
  const macInstallers = installers.filter(({ platform }) => platform.startsWith('macos-'))
  const linuxInstallers = installers.filter(({ platform }) => platform === 'linux-x64')
  assert.equal(await owner.page.locator('#portal-navigation a[href$="/ai-reporting"]').count(), 0)
  await owner.context.route(microsoftStoreUrl, (route) => route.fulfill({ body: 'Store fixture' }))
  const [storeTab] = await Promise.all([owner.page.waitForEvent('popup'), storeLink.press('Enter')])
  await storeTab.waitForURL(microsoftStoreUrl)
  await storeTab.close()
  await owner.context.unroute(microsoftStoreUrl)
  await owner.page.keyboard.press('Escape')
  await installGuide.waitFor({ state: 'hidden' })
  assert.ok(await windowsInstall.evaluate((button) => document.activeElement === button))
  assert.equal(await macLinks.count(), macInstallers.length)
  assert.equal(await owner.page.locator('a[href*="format=exe"]').count(), 0)

  const sample = { platform: 'windows-x64', version: '0.1.1' }
  await api(owner, installerApi, 'POST', sample, 403, { Origin: 'https://other.example.test' })
  assert.deepEqual(await api(owner, installerApi, 'POST', sample), { url: microsoftStoreUrl })
  const legacyInstaller = (platform) => `${installerApi}/${platform}?releaseTag=v0.1.1-unsigned.7`
  await api(unverified, legacyInstaller('macos-arm64'), 'GET', undefined, 403)
  await api(outsider, legacyInstaller('macos-arm64'), 'GET', undefined, 404)
  const storeResponse = await owner.context.request.get(origin + legacyInstaller('windows-x64'), {
    maxRedirects: 0,
    headers: { 'Sec-Fetch-Site': 'none' },
  })
  assert.equal(storeResponse.status(), 302)
  assert.equal(storeResponse.headers().location, microsoftStoreUrl)
  assert.match(storeResponse.headers()['cache-control'], /no-store/)
  for (const { platform, version, releaseTag } of macInstallers) {
    const url = `${installerApi}/${platform}?releaseTag=${encodeURIComponent(releaseTag)}`
    assert.equal(
      await macLinks
        .filter({ hasText: platform === 'macos-arm64' ? 'Apple silicon' : 'Intel' })
        .getAttribute('href'),
      url,
    )
    assert.deepEqual(await api(owner, installerApi, 'POST', { platform, version, releaseTag }), {
      url,
    })
    await api(owner, installerApi, 'POST', { platform, version, releaseTag: 'v0.0.0' }, 409)
    await api(owner, url, 'GET', undefined, 403, { 'Sec-Fetch-Site': 'cross-site' })
  }
  if (process.env.CASEPACKET_PORTAL_CHECK_INSTALLERS === '1') {
    const windowsInstaller = installers.find(({ platform }) => platform === 'windows-x64')
    assert.ok(windowsInstaller)
    const { platform, version, releaseTag, filename } = windowsInstaller
    const url = `${installerApi}/${platform}?${new URLSearchParams({ releaseTag, format: 'exe' })}`
    assert.deepEqual(
      await api(owner, installerApi, 'POST', { platform, version, releaseTag, format: 'exe' }),
      { url },
    )
    await api(outsider, url, 'GET', undefined, 404)
    await api(owner, url, 'GET', undefined, 403, { 'Sec-Fetch-Site': 'cross-site' })
    await api(owner, url.replace('format=exe', 'format=deb'), 'GET', undefined, 422)
    const windowsResponse = await owner.context.request.get(origin + url, {
      maxRedirects: 0,
      headers: { 'Sec-Fetch-Site': 'same-origin' },
    })
    assert.equal(windowsResponse.status(), 302)
    assert.equal(
      windowsResponse.headers().location,
      `https://release-assets.githubusercontent.com/${releaseTag}/${filename}`,
    )
    assert.deepEqual(linuxInstallers.map(({ extension }) => extension).sort(), ['AppImage', 'deb'])
    await owner.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    for (const { platform, version, releaseTag, extension: format, filename } of linuxInstallers) {
      const url = `${installerApi}/${platform}?${new URLSearchParams({ releaseTag, format })}`
      const link = owner.page.getByRole('link', {
        name: format === 'deb' ? 'Install Linux .deb' : 'Install Linux AppImage',
      })
      assert.equal(await link.getAttribute('href'), url)
      assert.deepEqual(
        await api(owner, installerApi, 'POST', { platform, version, releaseTag, format }),
        { url },
      )
      await api(owner, url, 'GET', undefined, 403, { 'Sec-Fetch-Site': 'cross-site' })
      await api(unverified, url, 'GET', undefined, 403)
      await api(outsider, url, 'GET', undefined, 404)
      const response = await owner.context.request.get(origin + url, {
        maxRedirects: 0,
        headers: { 'Sec-Fetch-Site': 'same-origin' },
      })
      assert.equal(response.status(), 302)
      assert.equal(
        response.headers().location,
        `https://release-assets.githubusercontent.com/${releaseTag}/${filename}`,
      )
      await owner.context.route(origin + url, (route) =>
        route.fulfill({
          headers: { 'Content-Disposition': `attachment; filename="${filename}"` },
          contentType: 'application/octet-stream',
          body: 'Linux installer fixture',
        }),
      )
      const [download] = await Promise.all([
        owner.page.waitForEvent('download'),
        link.press('Enter'),
      ])
      await owner.context.unroute(origin + url)
      assert.equal(download.suggestedFilename(), filename)
      const commands =
        format === 'deb' ? `sudo apt install ./${filename}` : `chmod +x ${filename}\n./${filename}`
      assert.equal(await installGuide.locator('pre code').textContent(), commands)
      const copyStatus = installGuide.getByRole('status')
      assert.equal(await copyStatus.textContent(), '')
      await installGuide
        .getByRole('button', {
          name: format === 'deb' ? 'Copy command' : 'Copy commands',
          exact: true,
        })
        .press('Enter')
      await copyStatus.filter({ hasText: /^Copied to clipboard\.$/ }).waitFor()
      assert.equal(await owner.page.evaluate(() => navigator.clipboard.readText()), commands)
      await owner.page.keyboard.press('Escape')
      await installGuide.waitFor({ state: 'hidden' })
    }
    await owner.context.clearPermissions()
    assert.ok(await owner.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const appleSilicon = owner.page.getByRole('link', {
      name: 'Install Mac with Apple silicon',
    })
    const [download] = await Promise.all([
      owner.page.waitForEvent('download'),
      appleSilicon.press('Enter'),
    ])
    assert.match(download.suggestedFilename(), /^CasePacket-.*-macOS-arm64.*\.dmg$/)
    assert.equal(await download.failure(), null)
    await installGuide.getByText('Open the downloaded .dmg file.', { exact: true }).waitFor()
    await owner.page.keyboard.press('Escape')
    await installGuide.waitFor({ state: 'hidden' })
  }
  const downloads = await db.execute({
    sql: 'SELECT version FROM desktop_download WHERE user_id = ?',
    args: [owner.id],
  })
  assert.ok(downloads.rows.some((row) => row.version === 'store'))
  note('Verified desktop download options and account authorization')
  await owner.page.getByRole('link', { name: 'Back to Home' }).click()
  await owner.page.getByRole('heading', { name: 'Activate your trial in CasePacket' }).waitFor()
  if (catalogueResponse.ok()) {
    await owner.page.route(`${origin}${installerApi}`, (route) =>
      route.fulfill({ status: 503, json: { error: { code: 'DEPENDENCY_UNAVAILABLE' } } }),
    )
    await owner.page.getByRole('link', { name: 'View installation instructions' }).click()
    const downloadAlert = owner.page
      .getByRole('alert')
      .filter({ hasText: /couldn’t load the Mac and Linux downloads/ })
    await downloadAlert.waitFor()
    await windowsInstall.press('Enter')
    assert.equal(await storeLink.getAttribute('href'), microsoftStoreUrl)
    await owner.page.keyboard.press('Escape')
    await owner.page.unroute(`${origin}${installerApi}`)
    await downloadAlert.getByRole('button', { name: 'Try again' }).click()
    await downloadAlert.waitFor({ state: 'hidden' })
    await owner.page.getByRole('link', { name: 'Back to Home' }).click()
    await owner.page.getByRole('heading', { name: 'Activate your trial in CasePacket' }).waitFor()
  }
  assert.equal(await owner.page.getByRole('button', { name: 'Start free trial' }).count(), 0)
  // The desktop activation path owns trial issuance. Seed its saved state for the portal views.
  await owner.page.getByRole('button', { name: 'Check activation' }).click()
  await owner.page.getByText(/No activation yet/).waitFor()
  const trialStartedAt = Date.now()
  await db.execute({
    sql: 'INSERT INTO licence_trial (account_id, started_by_user_id, started_at, expires_at) VALUES (?, ?, ?, ?)',
    args: [
      owner.accounts[0].id,
      owner.id,
      trialStartedAt,
      trialStartedAt + 7 * 24 * 60 * 60 * 1000,
    ],
  })
  await owner.page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await owner.page.getByRole('heading', { name: 'Your trial is active' }).waitFor()
  await owner.page.getByRole('button', { name: 'Open navigation' }).click()
  await owner.page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: 'Plans & billing' })
    .click()
  await owner.page.getByText('Full access ends', { exact: false }).waitFor()
  await screen(owner, '/portal', 'advocate-active-trial')
  await assertDashboardGutter(owner.page)
  await assertDashboardNavigation(owner.page)
  const expired = await db.execute({
    sql: 'UPDATE licence_trial SET expires_at = started_at + 1 WHERE account_id = ? RETURNING started_at',
    args: [owner.accounts[0].id],
  })
  try {
    await screen(owner, personalHome, 'advocate-expired-trial')
    await owner.page.getByRole('heading', { name: 'Your trial has ended' }).waitFor()
    await owner.page.getByRole('link', { name: 'View plans', exact: true }).click()
    await owner.page.waitForURL('**/billing')
  } finally {
    await db.execute({
      sql: 'UPDATE licence_trial SET expires_at = ? WHERE account_id = ?',
      args: [Number(expired.rows[0].started_at) + 7 * 24 * 60 * 60 * 1000, owner.accounts[0].id],
    })
  }
  note(
    'Advocate sign-in opens Home. Desktop activation guidance, trial expiry and billing use the personal workspace',
  )
  await owner.page.getByRole('button', { name: /Switch workspace/ }).click()
  await owner.page.getByRole('menuitem', { name: 'Manage workspaces' }).click()
  await owner.page.waitForURL('**/portal/accounts')
  await owner.page.getByText('Create a chamber or firm workspace', { exact: true }).click()
  await owner.page.getByLabel('Chamber or firm name').fill(`Verification ${run}`)
  await owner.page.getByRole('button', { name: 'Create workspace' }).click()
  await owner.page.getByRole('heading', { name: `Verification ${run}`, exact: true }).waitFor()
  const accountId = owner.page.url().split('/')[4]
  await owner.page.getByRole('link', { name: 'Invite your team' }).click()
  await owner.page.waitForURL('**/members')
  const memberPath = `/api/membership/accounts/${accountId}`
  const tickets = `/api/accounts/${accountId}/tickets`
  const associateToken = await invite(owner, { email: `associate-${run}@example.test` }, accountId)
  const associate = await person('Associate', { ui: true, invitationToken: associateToken })
  await associate.page.waitForURL(`**/a/${accountId}/overview`)
  await screen(associate, '/portal', 'firm-advocate-home')
  await associate.page.getByRole('heading', { name: `Verification ${run}`, exact: true }).waitFor()
  assert.equal(
    await associate.page.getByRole('link', { name: 'Plans & billing', exact: true }).count(),
    0,
  )
  const associateOverview = await api(associate, `/api/accounts/${accountId}/overview`)
  assert.equal(associateOverview.account.accountType, 'organisation')
  assert.equal(associateOverview.canBill, false)
  assert.equal(associateOverview.trialAccess.canStart, true)
  await associate.page.getByRole('heading', { name: 'Activate your trial in CasePacket' }).waitFor()
  const { accounts: associateAccounts } = await api(associate, '/api/portal/context')
  assert.deepEqual(
    associateAccounts.map(({ id, accountType, role }) => [id, accountType, role]),
    [[accountId, 'organisation', 'member']],
  )
  await api(associate, `${memberPath}/members`, 'GET', undefined, 403)
  note('Invited sign-up verifies and joins the firm without creating a personal account')
  await owner.page.getByLabel('Email address').fill(peer.email)
  await owner.page.getByRole('button', { name: 'Send invitation' }).click()
  await owner.page.getByRole('status').waitFor()
  const token = new URL(await mail(peer.email, 'Invitation')).pathname.split('/').pop()
  await api(outsider, `/api/membership/invitations/${token}`, 'GET', undefined, 404)
  await api(outsider, `/api/membership/invitations/${token}`, 'POST', undefined, 404)
  await peer.page.goto(`${origin}/invite/${token}`)
  await hydrated(peer.page)
  await peer.page.getByRole('button', { name: 'Accept invitation' }).click()
  await peer.page.waitForURL(`**/a/${accountId}/overview`)
  const repeated = await Promise.all([
    api(peer, `/api/membership/invitations/${token}`, 'POST'),
    api(peer, `/api/membership/invitations/${token}`, 'POST'),
  ])
  assert.ok(repeated.every((r) => r.invitationStatus === 'accepted'))
  assert.equal(
    (
      await db.execute({
        sql: 'SELECT COUNT(*) n FROM account_membership WHERE account_id = ? AND user_id = ?',
        args: [accountId, peer.id],
      })
    ).rows[0].n,
    1,
  )
  await peer.page.goto(`${origin}/invite/${token}`)
  await hydrated(peer.page)
  await peer.page.getByRole('button', { name: 'Open workspace', exact: true }).click()
  await peer.page.waitForURL(`**/a/${accountId}/overview`)
  const adminToken = await invite(owner, admin, accountId, 'admin')
  await api(admin, `/api/membership/invitations/${adminToken}`, 'POST')
  await screen(admin, `/a/${accountId}/members`, 'admin-permissions')
  const reviewFor = (email) =>
    admin.page
      .getByRole('row')
      .filter({ hasText: email })
      .getByRole('button', { name: /Review/ })
  assert.equal(await reviewFor(owner.email).count(), 0)
  assert.equal(await reviewFor(admin.email).count(), 0)
  await reviewFor(peer.email).click()
  assert.equal(await admin.page.getByLabel('New role').count(), 0)
  await admin.page.keyboard.press('Escape')
  const duplicate = await Promise.all([
    api(
      owner,
      `${memberPath}/invitations`,
      'POST',
      { email: outsider.email, role: 'member' },
      [200, 409],
    ),
    api(
      owner,
      `${memberPath}/invitations`,
      'POST',
      { email: outsider.email, role: 'member' },
      [200, 409],
    ),
  ])
  // Arrival order is unspecified: inspect database rather than depending on the winner.
  assert.equal(
    (
      await db.execute({
        sql: "SELECT COUNT(*) n FROM organisation_invitation WHERE account_id = ? AND invitee_email = ? AND invitation_status = 'pending'",
        args: [accountId, outsider.email],
      })
    ).rows[0].n,
    1,
  )
  assert.ok(duplicate.some((r) => r.invitationId))
  const concurrentToken = new URL(await mail(outsider.email, 'Invitation')).pathname
    .split('/')
    .pop()
  const accepted = await Promise.all([
    api(outsider, `/api/membership/invitations/${concurrentToken}`, 'POST'),
    api(outsider, `/api/membership/invitations/${concurrentToken}`, 'POST'),
  ])
  assert.ok(accepted.every((r) => r.invitationStatus === 'accepted'))
  assert.equal(
    (
      await db.execute({
        sql: 'SELECT COUNT(*) n FROM account_membership WHERE account_id = ? AND user_id = ?',
        args: [accountId, outsider.id],
      })
    ).rows[0].n,
    1,
  )
  await screen(owner, `/a/${accountId}/members`, 'role-review')
  for (const role of ['billing_manager', 'admin']) {
    await owner.page
      .getByRole('row')
      .filter({ hasText: outsider.email })
      .getByRole('button', { name: 'Review' })
      .click()
    await owner.page.getByLabel('New role').click()
    await owner.page
      .getByRole('option', {
        name: role.charAt(0).toUpperCase() + role.slice(1).replaceAll('_', ' '),
        exact: true,
      })
      .click()
    await owner.page.getByRole('button', { name: 'Save role' }).click()
    await owner.page.getByRole('dialog').waitFor({ state: 'hidden' })
    await expect(
      async () =>
        (await api(owner, `${memberPath}/members`)).members.find((m) => m.user_id === outsider.id)
          .role === role,
      'Role update must be committed',
    )
  }
  await api(admin, `${memberPath}/members/${outsider.id}`, 'PATCH', { role: 'member' }, 403)
  await api(admin, `${memberPath}/members/${outsider.id}`, 'DELETE', undefined, 403)
  await api(owner, `${memberPath}/members/${outsider.id}`, 'PATCH', { role: 'member' })
  note(
    'Organisation and invitation UI, email binding, retry/concurrent invitation creation and acceptance',
  )

  for (const role of ['owner', 'admin', 'billing_manager'])
    await api(
      admin,
      `${memberPath}/invitations`,
      'POST',
      { email: `forge-${role}-${run}@example.test`, role },
      422,
    )
  await api(admin, `${memberPath}/members/${owner.id}`, 'DELETE', undefined, 403)
  await api(admin, `${memberPath}/members/${admin.id}`, 'DELETE', undefined, 403)
  await api(admin, `${memberPath}/members/${owner.id}`, 'PATCH', { role: 'member' }, 403)
  await api(admin, `${memberPath}/members/${peer.id}`, 'PATCH', { role: 'owner' }, 403)
  await api(owner, `${memberPath}/members/${owner.id}`, 'PATCH', { role: 'admin' }, 409)
  await api(owner, `${memberPath}/members/${owner.id}`, 'DELETE', undefined, 409)
  await api(peer, `${memberPath}/members`, 'GET', undefined, 403)
  await api(peer, `${memberPath}/transfers`, 'POST', { userId: admin.id }, 403)
  note('Direct API last-owner, member management and privilege escalation denials')

  await screen(owner, `/a/${accountId}/tickets`, 'customer-tickets')
  const marker = `PRIVATE-${run}-<script>window.ticketExecuted=true</script>`
  await owner.page.getByLabel('Subject', { exact: true }).fill(`Support ${run}`)
  await owner.page.getByLabel('Description').fill(marker)
  await owner.page.getByRole('button', { name: 'Send ticket', exact: true }).click()
  await owner.page.waitForURL(/\/tickets\/[^/]+$/)
  const ticketId = owner.page.url().split('/').pop()
  await owner.page.getByLabel('Reply', { exact: true }).fill(`Customer ${marker}`)
  await owner.page.getByRole('button', { name: 'Send reply' }).click()
  await owner.page.getByText(`Customer ${marker}`, { exact: true }).waitFor()
  assert.equal(await owner.page.evaluate(() => window.ticketExecuted), undefined)
  await api(peer, `${tickets}/${ticketId}`, 'GET', undefined, 404)
  await api(
    peer,
    `${tickets}/${ticketId}/replies`,
    'POST',
    { body: 'forged', submissionKey: randomUUID() },
    404,
  )
  await screen(peer, `/a/${accountId}/tickets/${ticketId}`, 'peer-denied')
  assert.ok(!(await peer.page.content()).includes(marker))
  assert.equal((await api(peer, tickets)).tickets.length, 0)
  await api(outsider, `/api/accounts/${owner.accounts[0].id}/tickets`, 'GET', undefined, 404)
  await api(
    owner,
    `/api/accounts/${owner.accounts[0].id}/tickets/${ticketId}`,
    'GET',
    undefined,
    404,
  )
  await api(unverified, tickets, 'GET', undefined, 403)
  const input = {
    category: 'bug',
    subject: `Concurrent ${run}`,
    body: marker,
    submissionKey: randomUUID(),
  }
  const creations = await Promise.all([
    api(owner, tickets, 'POST', input),
    api(owner, tickets, 'POST', input),
  ])
  assert.equal(creations[0].ticketId, creations[1].ticketId)
  const reply = { body: `Concurrent ${marker}`, submissionKey: randomUUID() }
  const replies = await Promise.all([
    api(owner, `${tickets}/${ticketId}/replies`, 'POST', reply),
    api(owner, `${tickets}/${ticketId}/replies`, 'POST', reply),
  ])
  assert.equal(replies[0].messageId, replies[1].messageId)
  await api(owner, `${tickets}/${ticketId}/replies`, 'POST', { ...reply, body: 'changed' }, 409)
  await api(
    owner,
    tickets,
    'POST',
    { ...input, body: 'x'.repeat(10001), submissionKey: randomUUID() },
    422,
  )
  await api(owner, tickets, 'POST', { ...input, extra: 'x'.repeat(50000) }, 422)
  await api(owner, tickets, 'POST', '{invalid', 400, { 'Content-Type': 'application/json' })
  await api(owner, tickets, 'POST', { ...input, submissionKey: randomUUID() }, 403, {
    Origin: 'https://other.example.test',
  })
  await api(
    owner,
    `${tickets}/${ticketId}/replies`,
    'POST',
    { ...reply, submissionKey: randomUUID() },
    403,
    { Origin: '' },
  )
  note(
    'Customer ticket/reply UI, inert HTML text, account/peer/unverified denials, concurrent idempotency',
  )

  const internalPaths = [
    '/api/internal/overview',
    '/api/internal/account-activity',
    `/api/internal/account-activity/${accountId}`,
    '/api/internal/customers',
    '/api/internal/organisations',
    '/api/internal/tickets',
    `/api/internal/tickets/${ticketId}`,
    '/api/internal/desktop-client',
  ]
  for (const path of internalPaths) await api(staff, path, 'GET', undefined, 403)
  await db.execute({
    sql: "INSERT INTO staff_access (user_id, role, active, created_at) VALUES (?, 'super_admin', 1, ?)",
    args: [staff.id, Date.now()],
  })
  await signIn(staff, '/internal/overview')
  await api(staff, installerApi, 'GET', undefined, 403)
  await api(staff, installerApi, 'POST', {}, 403)
  const history = await api(staff, `/api/internal/customers/${owner.id}/timeline`)
  assert.ok(history.items.some((row) => row.label === 'Asked for the installer'))
  const staffContext = await api(staff, '/api/portal/context')
  assert.equal(staffContext.staffRole, 'super_admin')
  assert.deepEqual(staffContext.accounts, [])
  await api(staff, `/api/accounts/${staff.accounts[0].id}/overview`, 'GET', undefined, 403)
  await api(staff, '/api/membership/organisations', 'POST', { name: 'Staff firm' }, 403)
  await api(staff, `/api/membership/invitations/${associateToken}`, 'GET', undefined, 403)
  await api(staff, `/api/internal/customers/${staff.id}`, 'GET', undefined, 404)

  const newStaff = await person('NewStaff', { browserSignIn: false, staffOnly: true })
  await signIn(newStaff, '/internal/overview')
  assert.deepEqual((await api(newStaff, '/api/portal/context')).accounts, [])
  const personalAccounts = await db.execute({
    sql: 'SELECT id FROM customer_account WHERE personal_owner_user_id = ?',
    args: [newStaff.id],
  })
  assert.equal(personalAccounts.rows.length, 0, 'Staff sign-in creates no personal account')

  const desktop = await api(staff, '/api/internal/desktop-client')
  assert.equal(desktop.clientId, 'casepacket-desktop')
  await desktopSignIn(staff, desktop, { staffOnly: true })
  await desktopSignIn(associate, desktop, { confirmIdentity: true })
  const solo = await person('Solo', { browserSignIn: false })
  await desktopSignIn(solo, desktop, { switchFrom: associate })
  const soloAccount = await db.execute({
    sql: 'SELECT account_type FROM customer_account WHERE personal_owner_user_id = ?',
    args: [solo.id],
  })
  assert.equal(soloAccount.rows[0]?.account_type, 'personal')
  note(
    'Staff go straight to internal administration and are denied customer and desktop access; solo and firm customers complete OAuth with PKCE, including one-screen desktop sign-in',
  )
  await db.execute({ sql: 'UPDATE user SET email_verified = 0 WHERE id = ?', args: [staff.id] })
  await api(staff, '/api/internal/tickets', 'GET', undefined, 403)
  await db.execute({ sql: 'UPDATE user SET email_verified = 1 WHERE id = ?', args: [staff.id] })
  await screen(staff, '/internal/tickets', 'staff-tickets')
  const ticketSearch = staff.page.locator('#ticket-search')
  for (const query of ['absent' + run, run]) {
    await ticketSearch.fill(query)
    await ticketSearch.press('Enter')
    await staff.page.waitForURL('**/tickets?search=' + query)
  }
  await staff.page.goBack()
  await staff.page.getByText('No tickets match this search.').waitFor()
  assert.equal(await ticketSearch.inputValue(), 'absent' + run)
  await staff.page.goForward()
  await staff.page.getByRole('link', { name: `Support ${run}`, exact: true }).waitFor()
  assert.equal(await ticketSearch.inputValue(), run)
  assert.ok(
    await staff.page
      .locator('.staff-table-wrap')
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  )
  await staff.page.getByRole('link', { name: `Support ${run}`, exact: true }).click()
  await staff.page.getByLabel('Reply', { exact: true }).fill(`Staff ${marker}`)
  await staff.page.getByRole('button', { name: 'Send reply' }).click()
  await staff.page.getByText(`Staff ${marker}`, { exact: true }).waitFor()
  await staff.page.getByLabel('Status', { exact: true }).click()
  await staff.page.getByRole('option', { name: 'Resolved', exact: true }).click()
  await staff.page.getByRole('button', { name: 'Update status' }).click()
  await staff.page.getByText('This ticket is resolved. Replies are unavailable.').waitFor()
  for (const status of ['open', 'awaiting_support', 'awaiting_customer', 'resolved', 'closed'])
    await api(staff, `/api/internal/tickets/${ticketId}/status`, 'PATCH', {
      status,
      expectedUpdatedAt: (await api(staff, `/api/internal/tickets/${ticketId}`)).ticket.updatedAt,
    })
  await api(
    owner,
    `${tickets}/${ticketId}/replies`,
    'POST',
    { body: 'closed', submissionKey: randomUUID() },
    409,
  )
  const customer = await api(owner, `${tickets}/${ticketId}`)
  assert.doesNotMatch(
    JSON.stringify(customer),
    /creatorEmail|accountName|authorUserId|author_user_id|creation_key|token_hash/,
  )
  assert.ok(
    customer.messages
      .filter((m) => m.authorType === 'staff')
      .every((m) => m.submissionKey === null),
  )
  await db.execute({
    sql: 'UPDATE staff_access SET active = 0 WHERE user_id = ?',
    args: [staff.id],
  })
  for (const path of internalPaths) await api(staff, path, 'GET', undefined, 403)
  await api(
    staff,
    `/api/internal/tickets/${ticketId}/replies`,
    'POST',
    { body: 'revoked', submissionKey: randomUUID() },
    403,
  )
  await api(staff, `/api/internal/tickets/${ticketId}/status`, 'PATCH', { status: 'open' }, 403)
  await screen(staff, '/internal/tickets', 'revoked-staff')
  await staff.page.getByRole('alert').waitFor()
  assert.ok(!(await staff.page.content()).includes(marker))
  await db.execute({
    sql: "UPDATE staff_access SET active = 1, role = 'support_operator' WHERE user_id = ?",
    args: [staff.id],
  })
  await api(staff, '/api/internal/tickets', 'GET', undefined, 403)
  await db.execute({
    sql: "UPDATE staff_access SET role = 'super_admin' WHERE user_id = ?",
    args: [staff.id],
  })
  await api(
    staff,
    `/api/internal/tickets/${ticketId}/replies`,
    'POST',
    { body: 'origin denied', submissionKey: randomUUID() },
    403,
    { Origin: 'https://other.example.test' },
  )
  await api(staff, `/api/internal/tickets/${ticketId}/status`, 'PATCH', { status: 'open' }, 403, {
    Origin: '',
  })
  const audit = await db.execute({
    sql: "SELECT event_type, event_detail FROM audit_event WHERE actor_user_id = ? AND event_type LIKE 'staff.ticket%'",
    args: [staff.id],
  })
  assert.ok(audit.rows.some((r) => r.event_type === 'staff.ticket_replied'))
  assert.ok(audit.rows.some((r) => r.event_type === 'staff.ticket_status_changed'))
  // Status updates have a fixed from/to payload. Check all six transitions and reject any extra fields.
  const transitions = [
    'awaiting_customer',
    'resolved',
    'open',
    'awaiting_support',
    'awaiting_customer',
    'resolved',
    'closed',
  ]
  const statusEvent = 'staff.ticket_status_changed'
  assert.deepEqual(
    audit.rows
      .filter((r) => r.event_type === statusEvent)
      .map((r) => r.event_detail)
      .sort(),
    transitions
      .slice(1)
      .map((to, i) => JSON.stringify({ from: transitions[i], to }))
      .sort(),
  )
  assert.ok(
    audit.rows
      .filter((r) => r.event_type !== statusEvent)
      .every((r) => r.event_detail === r.event_type),
  )
  note(
    'Staff ticket read/reply/status UI, five statuses, revocation/wrong-role denial, customer metadata privacy and audits',
  )

  const peerTicket = await api(peer, tickets, 'POST', { ...input, submissionKey: randomUUID() })
  await api(owner, `${memberPath}/members/${peer.id}`, 'DELETE')
  for (const path of [
    tickets,
    `${tickets}/${peerTicket.ticketId}`,
    `${memberPath}/members`,
    `/api/accounts/${accountId}/overview`,
  ])
    await api(peer, path, 'GET', undefined, 404)
  await api(
    peer,
    `${tickets}/${peerTicket.ticketId}/replies`,
    'POST',
    { body: 'removed', submissionKey: randomUUID() },
    404,
  )
  await api(peer, tickets, 'POST', { ...input, submissionKey: randomUUID() }, 404)
  const expiredToken = await invite(owner, peer, accountId)
  await db.execute({
    sql: "UPDATE organisation_invitation SET expires_at = ? WHERE account_id = ? AND invitee_email = ? AND invitation_status = 'pending'",
    args: [Date.now() - 1000, accountId, peer.email],
  })
  await api(peer, `/api/membership/invitations/${expiredToken}`, 'POST', undefined, 409)
  const revokedToken = await invite(owner, peer, accountId)
  const pending = (await api(owner, `${memberPath}/members`)).invitations.find(
    (i) => i.invitee_email === peer.email && i.invitation_status === 'pending',
  )
  await screen(owner, `/a/${accountId}/members`, 'revoke-invitation')
  assert.ok(pending)
  await owner.page
    .getByText(peer.email, { exact: true })
    .locator('../..')
    .filter({ hasText: 'pending' })
    .getByRole('button', { name: 'Revoke invitation for ' + peer.email })
    .click()
  await owner.page.getByText('Invitation revoked.').waitFor()
  for (const [oldToken, status] of [
    [expiredToken, 'expired'],
    [revokedToken, 'revoked'],
    [token, 'accepted'],
  ]) {
    assert.deepEqual(await api(outsider, '/api/membership/invitation-preview/' + oldToken), {
      status,
    })
  }
  await api(peer, `/api/membership/invitations/${revokedToken}`, 'POST', undefined, 409)
  await db.execute({
    sql: 'UPDATE session SET created_at = ? WHERE user_id = ?',
    args: [Date.now() - 660000, owner.id],
  })
  await api(owner, `${memberPath}/transfers`, 'POST', { userId: admin.id }, 403)
  await signIn(owner)
  await api(owner, `${memberPath}/transfers`, 'POST', { userId: admin.id })
  const transfer = new URL(await mail(admin.email, 'Ownership transfer')).pathname.split('/').pop()
  await db.execute({
    sql: 'UPDATE session SET created_at = ? WHERE user_id = ?',
    args: [Date.now() - 660000, admin.id],
  })
  await api(admin, `/api/membership/invitations/${transfer}`, 'POST', undefined, 403)
  await signIn(admin)
  await admin.page.goto(`${origin}/invite/${transfer}`)
  await hydrated(admin.page)
  await admin.page.getByRole('button', { name: 'Accept invitation' }).click()
  await admin.page.waitForURL(`**/a/${accountId}/overview`)
  await api(admin, `/api/membership/invitations/${transfer}`, 'POST')
  const roles = await api(admin, `${memberPath}/members`)
  assert.equal(roles.members.find((m) => m.user_id === admin.id).role, 'owner')
  assert.equal(roles.members.find((m) => m.user_id === owner.id).role, 'admin')
  note(
    'Removed-member denial; stale initiator/recipient transfer denial; ownership acceptance UI and retry',
  )

  await screen(owner, '/forgot-password', 'recovery')
  await owner.page.getByLabel('Email address').fill(owner.email)
  await owner.page.getByRole('button', { name: 'Send reset link' }).click()
  await owner.page.getByRole('status').waitFor()
  const reset = await mail(owner.email, 'Reset your')
  await owner.page.goto(reset)
  await hydrated(owner.page)
  const resetToken = new URL(owner.page.url()).searchParams.get('token')
  assert.ok(resetToken, 'Password recovery did not provide a reset token')
  await owner.page.getByLabel('New password').fill(password)
  await owner.page.getByRole('button', { name: 'Save new password' }).click()
  await owner.page.getByRole('status').waitFor()
  await api(
    owner,
    '/api/auth/reset-password',
    'POST',
    { token: resetToken, newPassword: password },
    400,
  )
  await api(owner, '/api/portal/context', 'GET', undefined, 401)
  await signIn(owner)
  await api(outsider, '/api/auth/request-password-reset', 'POST', {
    email: `absent-${run}@example.test`,
    redirectTo: `${origin}/reset-password`,
  })
  await owner.page.getByRole('button', { name: 'Profile for Owner' }).click()
  await owner.page.getByRole('menuitem', { name: 'Sign out' }).click()
  await owner.page.waitForURL('**/sign-in')
  await api(owner, '/api/portal/context', 'GET', undefined, 401)
  await api(owner, tickets, 'GET', undefined, 401)
  await api(owner, '/api/internal/tickets', 'GET', undefined, 401)
  await signIn(owner)
  note(
    'Recovery UI, reset-token single use, non-enumerating absent-user response and signout/session denial',
  )

  // Simulate a lost response AFTER a real mutation commits, then a failed reconciliation read.
  const unavailable = {
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ error: { code: 'DEPENDENCY_UNAVAILABLE' } }),
  }
  await screen(owner, `/a/${accountId}/tickets`, 'ticket-before-uncertain')
  let creationPayload
  await owner.page.route(`**${tickets}`, async (route) => {
    if (route.request().method() === 'POST') {
      creationPayload = route.request().postDataJSON()
      await route.fetch()
      await route.fulfill(unavailable)
    } else await route.continue()
  })
  await owner.page.getByLabel('Subject', { exact: true }).fill(`Uncertain ${run}`)
  await owner.page.getByLabel('Description').fill(marker)
  await owner.page.getByRole('button', { name: 'Send ticket', exact: true }).click()
  await owner.page.getByRole('button', { name: 'Check tickets' }).waitFor()
  await expect(
    () => owner.page.getByRole('button', { name: 'Send ticket', exact: true }).isDisabled(),
    'Uncertain creation must be blocked',
  )
  await owner.page.unroute(`**${tickets}`)
  await owner.page.route(`**${tickets}*`, (route) => route.fulfill(unavailable))
  await owner.page.getByRole('button', { name: 'Check tickets' }).click()
  await owner.page.getByRole('button', { name: 'Try again', exact: true }).waitFor()
  await expect(
    () => owner.page.getByRole('button', { name: 'Send ticket', exact: true }).isDisabled(),
    'Failed reconciliation must remain blocked',
  )
  await owner.page.unroute(`**${tickets}*`)
  await owner.page.getByRole('button', { name: 'Check tickets' }).click()
  await owner.page.getByRole('button', { name: 'Send ticket', exact: true }).click()
  await owner.page.waitForURL(/\/tickets\/[^/]+$/)
  assert.equal(
    (
      await db.execute({
        sql: 'SELECT COUNT(*) n FROM support_ticket WHERE creation_key = ?',
        args: [creationPayload.submissionKey],
      })
    ).rows[0].n,
    1,
  )
  const uncertainTicket = owner.page.url().split('/').pop()
  let replyPayload
  await owner.page.route(`**${tickets}/${uncertainTicket}/replies`, async (route) => {
    replyPayload = route.request().postDataJSON()
    await route.fetch()
    await route.fulfill(unavailable)
  })
  await owner.page.getByLabel('Reply', { exact: true }).fill(`Lost ${marker}`)
  await owner.page.getByRole('button', { name: 'Send reply' }).click()
  await owner.page.getByRole('button', { name: 'Check conversation' }).waitFor()
  await owner.page.route(`**${tickets}/${uncertainTicket}`, (route) => route.fulfill(unavailable))
  await owner.page.getByRole('button', { name: 'Check conversation' }).click()
  await owner.page.getByRole('heading', { name: 'Ticket unavailable' }).waitFor()
  await owner.page.unroute(`**${tickets}/${uncertainTicket}`)
  await owner.page.getByRole('button', { name: 'Try again', exact: true }).click()
  await owner.page.getByRole('button', { name: 'Check conversation' }).click()
  await expect(
    async () => (await owner.page.getByLabel('Reply', { exact: true }).inputValue()) === '',
    'Committed reply must reconcile',
  )
  assert.equal(
    (
      await db.execute({
        sql: 'SELECT COUNT(*) n FROM support_message WHERE submission_key = ?',
        args: [replyPayload.submissionKey],
      })
    ).rows[0].n,
    1,
  )
  await owner.page.unrouteAll()
  note(
    'Lost committed ticket/reply responses and failed reconciliation keep submissions blocked; same-key recovery leaves one row',
  )

  for (const [path, endpoint, label, button] of [
    ['/forgot-password', 'request-password-reset', 'Email address', 'Send reset link'],
    [
      `/verify-email?email=${owner.email}`,
      'email-otp/send-verification-otp',
      'Email address',
      'Resend code',
    ],
    ['/reset-password?token=invalid', 'reset-password', 'New password', 'Save new password'],
  ]) {
    await screen(owner, path, endpoint)
    await owner.page.route(`**/api/auth/${endpoint}`, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{"message":"Unavailable"}',
      }),
    )
    await owner.page
      .getByLabel(label, { exact: true })
      .fill(label === 'New password' ? password : owner.email)
    await owner.page.getByRole('button', { name: button }).click()
    await owner.page.getByRole('alert').waitFor()
    assert.equal(await owner.page.getByRole('status').count(), 0)
    assert.equal(await owner.page.getByRole('button', { name: button }).isEnabled(), true)
    await owner.page.unrouteAll()
  }
  note(
    'Recovery, verification resend and reset failures show accessible errors and release busy state',
  )

  await screen(staff, '/internal/overview', 'staff-navigation-keyboard')
  await staff.page.keyboard.press('Tab')
  assert.equal(await staff.page.locator(':focus').textContent(), 'Skip to content')
  await staff.page.keyboard.press('Tab')
  assert.equal(await staff.page.locator(':focus').getAttribute('aria-label'), 'Open navigation')
  await staff.page.keyboard.press('Enter')
  for (let i = 0; i < 18; i++) {
    await staff.page.keyboard.press('Tab')
    assert.ok(
      await staff.page.evaluate(() =>
        document.querySelector('#portal-navigation').contains(document.activeElement),
      ),
    )
  }
  await staff.page.keyboard.press('Escape')
  assert.equal(await staff.page.locator(':focus').getAttribute('aria-label'), 'Open navigation')
  await screen(admin, `/a/${accountId}/members`, 'members')
  const review = admin.page
    .getByRole('row')
    .filter({ hasText: owner.email })
    .getByRole('button', { name: 'Review' })
  await review.focus()
  await admin.page.keyboard.press('Enter')
  await admin.page.getByRole('dialog').waitFor()
  for (let i = 0; i < 12; i++) {
    await admin.page.keyboard.press('Tab')
    assert.ok(
      await admin.page.evaluate(() =>
        document.querySelector('[role="dialog"]').contains(document.activeElement),
      ),
    )
  }
  await admin.page.screenshot({ path: `${directory}/member-dialog-390.png`, fullPage: true })
  await admin.page.keyboard.press('Escape')
  await admin.page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(await review.evaluate((el) => el === document.activeElement), true)
  await screen(owner, '/portal', 'workspace-switch-mobile')
  await owner.page.getByRole('button', { name: /Switch workspace/ }).focus()
  await owner.page.keyboard.press('Enter')
  await owner.page.keyboard.press('v')
  await owner.page
    .getByRole('menuitem')
    .filter({ hasText: `Verification ${run}` })
    .focus()
  await owner.page.keyboard.press('Enter')
  await owner.page.waitForURL(`**/a/${accountId}/overview`)
  await screen(owner, `/a/${accountId}/tickets`, 'draft-before-switch', 1280)
  await owner.page.getByLabel('Subject', { exact: true }).fill('Draft in organisation')
  await owner.page.getByRole('button', { name: /Switch workspace/ }).click()
  await owner.page.getByRole('menuitem', { name: 'Personal workspace' }).click()
  await owner.page.waitForURL(`**/a/${owner.accounts[0].id}/overview`)
  await expect(
    async () =>
      (await owner.page
        .getByRole('link', { name: 'Support', exact: true })
        .getAttribute('href')) === `/a/${owner.accounts[0].id}/tickets`,
    'Support link must match the selected account',
  )
  await owner.page.getByRole('link', { name: 'Support', exact: true }).click()
  await owner.page.waitForURL(`**/a/${owner.accounts[0].id}/tickets`)
  await expect(
    async () => (await owner.page.getByLabel('Subject', { exact: true }).inputValue()) === '',
    'Account switching must reset the ticket draft',
  )
  note(
    'Keyboard navigation, mobile focus trap/Escape, member dialog focus/return, account switching and draft reset',
  )

  await owner.page.route('**/api/auth/sign-out', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: '{"message":"Unavailable"}',
    }),
  )
  await owner.page.getByRole('button', { name: 'Profile for Owner' }).click()
  await owner.page.getByRole('menuitem', { name: 'Sign out' }).click()
  await owner.page.getByRole('alert').waitFor()
  assert.ok(!owner.page.url().endsWith('/sign-in'))
  await owner.page.unrouteAll()
  await api(owner, '/api/portal/context')
  for (let i = 0; i < 10; i++)
    await api(outsider, '/api/membership/organisations', 'POST', { name: `Rate check ${run} ${i}` })
  await api(outsider, '/api/membership/organisations', 'POST', { name: 'Over limit' }, 429)
  note(
    'Signout failure retains visible session state; real organisation rate limit returns safe 429',
  )

  const previousFailures = (await api(staff, '/api/internal/overview')).failures
  await db.execute('ALTER TABLE support_message RENAME TO support_message_verification_unavailable')
  try {
    await api(owner, `${tickets}/${ticketId}`, 'GET', undefined, 503)
  } finally {
    await db.execute(
      'ALTER TABLE support_message_verification_unavailable RENAME TO support_message',
    )
  }
  if (process.env.CASEPACKET_PORTAL_CHECK_LOG) {
    const log = (await readFile(process.env.CASEPACKET_PORTAL_CHECK_LOG, 'utf8')).slice(
      initialLog.length,
    )
    assert.ok(!log.includes(marker), 'Ticket text leaked to runtime logs')
    assert.ok(!log.includes(password), 'Credential leaked to runtime logs')
    assert.ok(
      errorRequestIds.every((id) => log.includes(id)),
      'Error response/log request IDs must match',
    )
    assert.ok(
      !log.includes('support_message_verification_unavailable'),
      'SQL leaked to runtime logs',
    )
    assert.ok(
      sensitiveTokens.every((token) => !log.includes(token)),
      'Invitation or auth token leaked to runtime logs',
    )
    assert.doesNotMatch(log, /Hydration.*mismatch/i)
  }
  note(
    'Real database-query failure returns redacted 503; matching request IDs; no ticket text, credentials, invitation/auth tokens, SQL or hydration warnings in captured logs',
  )

  await api(staff, `/api/internal/tickets/${ticketId}/status`, 'PATCH', {
    status: 'open',
    expectedUpdatedAt: (await api(staff, `/api/internal/tickets/${ticketId}`)).ticket.updatedAt,
  })
  // The dashboard shows the oldest unresolved tickets. Age only this run's
  // ticket so the queue assertion also works when the fixture already has tickets.
  await db.execute({
    sql: `UPDATE support_ticket SET updated_at = (SELECT MIN(updated_at) - 1 FROM support_ticket)
      WHERE id = ?`,
    args: [ticketId],
  })
  const dashboard = await api(staff, '/api/internal/overview?days=30')
  assert.ok(dashboard.counts.personal > 0 && dashboard.counts.organisations > 0)
  assert.ok(dashboard.counts.activeAccounts > 0)
  assert.ok(dashboard.counts.needsSupport > 0)
  assert.ok(dashboard.issues.some((issue) => issue.id === ticketId))
  assert.equal(dashboard.failures.failures, previousFailures.failures + 1)
  assert.equal(dashboard.failures.unavailable, previousFailures.unavailable + 1)
  await api(staff, '/api/internal/overview?days=5', 'GET', undefined, 422)
  const filteredAccounts = await api(
    staff,
    `/api/internal/account-activity?type=personal&search=${solo.email}`,
  )
  assert.equal(filteredAccounts.accounts.length, 1)
  assert.equal(filteredAccounts.accounts[0].accountType, 'personal')
  const activity = await api(staff, `/api/internal/account-activity/${accountId}`)
  assert.equal(activity.account.accountType, 'organisation')
  assert.ok(activity.events.some((event) => event.ticketId === ticketId))
  assert.ok(!JSON.stringify(activity).includes(marker), 'Activity excludes ticket message bodies')
  await api(staff, `/api/internal/account-activity/${staff.accounts[0].id}`, 'GET', undefined, 404)
  await screen(staff, '/internal/overview', 'super-admin-dashboard', 1280)
  await staff.page.getByRole('heading', { name: 'Administration', level: 1, exact: true }).waitFor()
  assert.equal(await staff.page.getByText('Desktop app connection', { exact: true }).count(), 0)
  assert.equal(await staff.page.getByRole('button', { name: 'Register desktop app' }).count(), 0)
  await staff.page.getByText('Registered', { exact: true }).waitFor()
  const period = staff.page.getByRole('combobox', { name: 'Sign-up period', exact: true })
  await assertInsetFocus(period)
  await period.press('ArrowDown')
  const currentPeriod = staff.page.getByRole('option', { name: 'Last 7 days', exact: true })
  const nextPeriod = staff.page.getByRole('option', { name: 'Last 30 days', exact: true })
  await expect(
    () => currentPeriod.evaluate((option) => document.activeElement === option),
    'The activity period menu focuses the selected option',
  )
  await currentPeriod.press('End')
  await expect(
    () => nextPeriod.evaluate((option) => document.activeElement === option),
    'End focuses the last activity period',
  )
  const longerPeriod = staff.page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/internal/overview' &&
      new URL(response.url()).searchParams.get('days') === '30' &&
      response.ok(),
  )
  await nextPeriod.press('Enter')
  await longerPeriod
  assert.equal((await period.textContent()).trim(), 'Last 30 days')
  await staff.page.getByRole('heading', { name: 'System health' }).waitFor()
  await screen(staff, '/internal/overview', 'super-admin-dashboard')
  await assertDashboardGutter(staff.page)
  await assertDashboardNavigation(staff.page)
  await staff.page.getByRole('heading', { name: 'Needs attention' }).waitFor()
  await screen(staff, '/internal/customers', 'customer-activity-mobile')
  const accountType = staff.page.getByRole('combobox', { name: 'Signed up as', exact: true })
  await staff.page.getByRole('heading', { name: 'Customers' }).waitFor()
  assert.ok(
    await accountType.evaluate((el) =>
      [el, ...el.querySelectorAll('span')].every(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      ),
    ),
    'Account type is fully readable on mobile',
  )
  const allAccountTypes = staff.page.getByRole('option', { name: 'Any sign-up type', exact: true })
  const firmAccountType = staff.page.getByRole('option', { name: 'Chamber or firm', exact: true })
  await accountType.click()
  assert.equal(await allAccountTypes.getAttribute('aria-selected'), 'true')
  await firmAccountType.click()
  await accountType.click()
  assert.equal(await firmAccountType.getAttribute('aria-selected'), 'true')
  await allAccountTypes.click()
  await accountType.click()
  assert.equal(await allAccountTypes.getAttribute('aria-selected'), 'true')
  await firmAccountType.click()
  const accountSearch = staff.page.getByRole('searchbox')
  await assertInsetFocus(accountSearch)
  await accountType.click()
  await allAccountTypes.click()
  await accountSearch.fill(owner.email)
  await staff.page.getByRole('button', { name: 'Search', exact: true }).click()
  await staff.page.locator(`a[href="/internal/customers/${owner.id}"]`).first().click()
  await staff.page.getByRole('heading', { name: 'Journey' }).waitFor()
  await staff.page.goto(origin + `/internal/activity/${accountId}`)
  await staff.page.getByRole('heading', { name: 'Activity timeline' }).waitFor()
  await screen(staff, `/internal/activity/${accountId}`, 'super-admin-account-activity')
  await staff.page.goto(`${origin}/internal/plans`)
  await hydrated(staff.page)
  await staff.page.getByRole('button', { name: 'New plan', exact: true }).click()
  const planType = staff.page.getByRole('combobox', { name: 'Available to', exact: true })
  await assertInsetFocus(planType)
  await staff.page.screenshot({ path: `${directory}/licence-plan-selection-focus.png` })
  const organisationPlan = staff.page.getByRole('option', {
    name: 'Organisation accounts',
    exact: true,
  })
  await planType.press('ArrowDown')
  await organisationPlan.click()
  await organisationPlan.waitFor({ state: 'hidden' })
  await planType.click()
  assert.equal(await organisationPlan.getAttribute('aria-selected'), 'true')
  await staff.page.keyboard.press('Escape')
  await organisationPlan.waitFor({ state: 'hidden' })
  await assertInsetFocus(staff.page.getByRole('textbox', { name: 'Plan name', exact: true }))
  await staff.page.getByRole('button', { name: 'Cancel', exact: true }).click()
  note(
    'Super Admin dashboard shows scoped customer activity, support queue and recorded API failures',
  )

  await screen(owner, `/a/${accountId}/members`, 'members')
  await screen(owner, `/a/${accountId}/activity`, 'activity')
  await screen(owner, `/a/${accountId}/tickets/${ticketId}`, 'customer-conversation')
  await screen(staff, `/internal/tickets/${ticketId}`, 'staff-conversation')
  await screen(staff, '/internal/customers', 'staff-customers')
  await screen(staff, '/internal/organisations', 'staff-organisations')
  await screen(owner, '/sign-in', 'sign-in')
  await screen(owner, '/verify-email', 'verify-email')
  await screen(owner, '/reset-password?token=invalid', 'reset-password')
  await screen(owner, '/portal/accounts', 'workspaces-desktop', 1280)
  note('390px reflow screenshots for auth/customer/staff; 1280px workspaces')
  assert.equal((await db.execute('PRAGMA foreign_key_check')).rows.length, 0)
  assert.deepEqual(browserErrors, [], 'Uncaught browser errors')
  console.log(`Artifacts: ${directory}`)
  console.log(`Completed ${evidence.length} verification groups`)
} finally {
  await browser.close()
  db.close()
}
