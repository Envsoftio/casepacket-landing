import assert from 'node:assert/strict'
import test from 'node:test'
import { checkoutMode } from '../server/utils/razorpay-payment-links.ts'
import { registerHooks } from 'node:module'
import * as h3 from 'h3'
import { createHmac, randomUUID } from 'node:crypto'
import {
  desktopCloudUsage,
  runCloudAi,
  cloudAiReport,
  cloudAiExchange,
  findCloudMembers,
} from '../server/utils/cloud-ai.ts'
import { createClient } from '@libsql/client'
import { fileDatabase } from './file-database.mjs'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { cloudPasses, passPrice } from '../shared/utils/prepaid-pricing.ts'
import { saveLicencePlan } from '../server/utils/licence-plans.ts'
import { quoteAdjustment, changeOptions } from '../server/utils/licence-adjustments.ts'
import {
  accountPurchases,
  checkoutPurchase,
  handlePaymentWebhook,
  reservePurchase,
} from '../server/utils/licence-purchases.ts'
import { saveCouponOffer } from '../server/utils/coupon-offers.ts'
import {
  assignLicenceSeat,
  verifiedPurchaseTerm,
  endOfAccess,
  changeLicenceTerm,
  currentLicenceTerm,
  changeOrganisationSeat,
} from '../server/utils/licence-terms.ts'
import {
  cloudBalance,
  adjustCloudCredits,
  cloudMilliCredits,
  recordCloudGrant,
  reserveCloudCredits,
  setCloudMemberCap,
  settleCloudCredits,
} from '../server/utils/cloud-credits.ts'

const start = Date.UTC(2028, 0, 31, 10)
const day = 86400000
const denied = { code: 'ACCESS_DENIED' }
const conflict = { code: 'CONFLICT' }

function mockTopUp(t, db, account = 'a', buyer = 'o', mode = 'test') {
  for (const [key, value] of Object.entries({
    NODE_ENV: mode === 'live' ? 'production' : 'test',
    CONTEXT: mode === 'live' ? 'production' : 'dev',
    BETTER_AUTH_URL: 'https://example.test',
    RAZORPAY_MODE: mode,
    RAZORPAY_CHECKOUT_PAUSED: 'false',
    RAZORPAY_KEY_ID: mode === 'live' ? 'rzp_live_fixture' : 'rzp_test_local',
    RAZORPAY_KEY_SECRET: 'test-only',
    RAZORPAY_WEBHOOK_SECRET: 'test-signature',
  })) {
    const prior = process.env[key]
    t.after(() => (prior === undefined ? delete process.env[key] : (process.env[key] = prior)))
    process.env[key] = value
  }
  const links = []
  const requests = []
  const transport = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'POST') {
      const body = JSON.parse(options.body)
      requests.push(body)
      const link = {
        ...body,
        id: 'plink_pack' + requests.length,
        amount_paid: 0,
        status: 'created',
        short_url: 'https://rzp.io/example',
      }
      links.push(link)
      if (links.length === 1) throw new Error('Response lost after link creation')
      return Response.json(link)
    }
    if (url.includes('?reference_id=')) return Response.json({ payment_links: links })
    return Response.json(links.find((link) => url.endsWith('/' + link.id)))
  })
  const checkout = (input) =>
    checkoutPurchase(db, account, buyer, { checkoutMode: mode, ...input }, 'https://example.test')
  const purchase = (packCredits = 750, quotedTotal = 4900) =>
    checkout({ action: 'topup', packCredits, quotedTotal })
  const capture = () => {
    const link = links.at(-1)
    link.status = 'paid'
    link.amount_paid = link.amount
    link.payments = [
      {
        payment_id: 'pay_pack' + links.length,
        status: 'captured',
        amount: link.amount,
        created_at: Math.floor(Date.now() / 1000),
      },
    ]
    return link
  }
  const webhook = (valid = true) => {
    const { id, reference_id } = links.at(-1)
    const bytes = Buffer.from(
      JSON.stringify({
        event: 'payment_link.paid',
        payload: { payment_link: { entity: { id, reference_id } } },
      }),
    )
    const signature = createHmac('sha256', valid ? 'test-signature' : 'wrong')
      .update(bytes)
      .digest('hex')
    return handlePaymentWebhook(db, bytes, signature)
  }
  return { links, requests, transport, checkout, purchase, capture, webhook }
}

test('live checkout requires a production HTTPS portal and matching server credentials', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db, 'a', 'o', 'live')
  const enabled = process.env
  assert.equal(checkoutMode(), 'live')
  t.after(() => {
    process.env = enabled
  })
  for (const invalid of [
    { RAZORPAY_MODE: '' },
    { RAZORPAY_MODE: 'test' },
    { RAZORPAY_KEY_ID: 'rzp_test_fixture' },
    { RAZORPAY_KEY_SECRET: ' ' },
    { RAZORPAY_WEBHOOK_SECRET: '' },
    { NODE_ENV: 'development' },
    { CONTEXT: 'deploy-preview' },
    { BETTER_AUTH_URL: 'http://example.test' },
    { BETTER_AUTH_URL: '' },
  ]) {
    process.env = { ...enabled, ...invalid }
    assert.equal(checkoutMode(), null)
    await assert.rejects(mock.purchase(), { code: 'DEPENDENCY_UNAVAILABLE' })
  }
  process.env = enabled
  await assert.rejects(mock.checkout({ action: 'purchase', checkoutMode: 'test' }), conflict)
  await assert.rejects(mock.checkout({ action: 'resume', checkoutMode: undefined }), conflict)
  assert.equal(mock.transport.mock.callCount(), 0)
})

test('live prepaid purchase, top-up, upgrade and renewal require verified capture exactly once', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db, 'a', 'o', 'live')
  const plan = await publishPass(db, 'solo')
  const plus = await publishPass(db, 'solo-plus')
  const buy = (p, quotedTotal) =>
    mock.checkout({
      action: 'purchase',
      planId: p.id,
      revision: p.revision,
      quantity: 2,
      accessMonths: 1,
      quotedTotal,
    })
  async function confirm(amount) {
    const link = mock.capture()
    assert.match(link.reference_id, /^L_[a-f0-9-]{36}$/)
    assert.equal(link.amount, amount)
    assert.equal(link.currency, 'INR')
    assert.equal(link.accept_partial, false)
    await assert.rejects(mock.webhook(false), denied)
    link.payments[0].amount--
    await assert.rejects(mock.webhook(), { code: 'DEPENDENCY_UNAVAILABLE' })
    link.payments[0].amount++
    await mock.webhook()
    await mock.webhook()
  }
  await buy(plan, 39900)
  assert.equal(await currentLicenceTerm(db, 'a'), null)
  process.env.RAZORPAY_CHECKOUT_PAUSED = 'true'
  await assert.rejects(mock.checkout({ action: 'resume' }), { code: 'DEPENDENCY_UNAVAILABLE' })
  await mock.checkout({ action: 'check' })
  await confirm(39900)
  process.env.RAZORPAY_CHECKOUT_PAUSED = 'false'
  const original = await currentLicenceTerm(db, 'a')
  assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, 1000000)
  await mock.purchase()
  await confirm(4900)
  assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, 1750000)
  const change = await quoteAdjustment(db, 'a', { targetPass: 'solo-plus' })
  await mock.checkout({ action: 'change', change })
  await confirm(10000)
  assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, 3750000)
  assert.equal((await currentLicenceTerm(db, 'a')).endsAt, original.endsAt)
  await buy(plus, 49900)
  await confirm(49900)
  const terms = (
    await db.execute(
      "SELECT supersedes_id,starts_at FROM licence_term WHERE source='purchase' ORDER BY starts_at",
    )
  ).rows
  // The upgrade records one revision of the first term. Only the renewal adds time.
  assert.equal(terms.length, 3)
  assert.equal(terms.filter((t) => t.supersedes_id === original.id).length, 1)
  assert.equal(terms.filter((t) => t.supersedes_id === null).length, 2)
  assert.equal(terms[2].starts_at, original.endsAt)
  assert.equal(mock.requests.length, 4)
  for (const {
    arguments: [url, options],
  } of mock.transport.mock.calls) {
    assert.ok(url.startsWith('https://api.razorpay.com/v1/payment_links'))
    assert.equal(options.redirect, 'error')
    assert.equal(
      options.headers.Authorization,
      'Basic ' + Buffer.from('rzp_live_fixture:test-only').toString('base64'),
    )
  }
})

test('a pending test order cannot be resumed or reconciled with live credentials', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db)
  await paid(db, 'solo', 2, 1, Date.now() - day)
  await mock.purchase()
  mock.capture()
  const calls = mock.transport.mock.callCount()
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: 'rzp_live_fixture',
    RAZORPAY_MODE: 'live',
    NODE_ENV: 'production',
    CONTEXT: 'production',
  })
  await assert.rejects(
    mock.checkout({ action: 'resume', topUp: true, checkoutMode: 'live' }),
    conflict,
  )
  await assert.rejects(mock.webhook(), conflict)
  assert.equal(mock.transport.mock.callCount(), calls)
  assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, 1000000)
})

test('near expiry a new credit pack or upgrade cannot reserve an unusable payment link', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db, 'a', 'o', 'live')
  const at = Date.now() - day
  await paid(db, 'solo', 2, 1, at)
  await publishPass(db, 'solo-plus')
  t.mock.method(Date, 'now', () => endOfAccess(at, 1) - 10 * 60_000)
  await assert.rejects(mock.purchase(), conflict)
  const change = await quoteAdjustment(db, 'a', { targetPass: 'solo-plus' })
  await assert.rejects(mock.checkout({ action: 'change', change }), conflict)
  assert.equal(mock.transport.mock.callCount(), 0)
  assert.equal((await accountPurchases(db, 'a')).pendingTopUp, null)
  assert.equal((await accountPurchases(db, 'a')).adjustment, null)
})

test('all three packs use verified Razorpay captures once, independently of licence renewals', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db)
  const pass = await paid(db, 'solo', 2, 12, Date.now() - 1000)
  let available = 1000000
  for (const [credits, paise] of [
    [750, 4900],
    [1600, 9900],
    [4250, 24900],
  ]) {
    const { checkoutUrl } = await mock.purchase(credits, paise)
    assert.equal(checkoutUrl, 'https://rzp.io/example')
    const request = mock.requests.at(-1)
    assert.equal(request.amount, paise)
    assert.equal(request.currency, 'INR')
    assert.equal(request.accept_partial, false)
    assert.equal(request.callback_url, 'https://example.test/a/a/billing?checkout=topup')
    assert.match(request.description, new RegExp(credits + ' Cloud AI credits'))
    assert.equal((await accountPurchases(db, 'a')).pendingTopUp.total, paise)
    await assert.rejects(mock.purchase(), conflict)
    assert.equal((await mock.checkout({ action: 'resume', topUp: true })).checkoutUrl, checkoutUrl)
    assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, available)
    mock.capture()
    if (credits === 1600) await mock.checkout({ action: 'check', topUp: true })
    else await Promise.all([mock.webhook(), mock.webhook()])
    await mock.webhook()
    const billing = await accountPurchases(db, 'a')
    assert.equal(billing.lastPayment.id, pass.id)
    assert.equal(billing.pendingTopUp, null)
    assert.equal(billing.lastTopUp.credits, credits)
    assert.equal(billing.lastTopUp.total, paise)
    assert.ok(Math.abs(billing.lastTopUp.expiresAt - Date.now() - 90 * day) < 5000)
    available += credits * 1000
    assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, available)
  }
  assert.equal(mock.requests.length, 3)
  const summary = await cloudAiReport(db, 1, { account: 'a' })
  assert.equal(summary.balance.pool.topUpMilli, 6600000)
  assert.equal(summary.balance.pool.poolMilli, available)
  assert.equal((await db.execute('SELECT * FROM licence_term')).rows.length, 1)
  assert.equal(
    (await db.execute("SELECT * FROM audit_event WHERE event_type='cloud_credit_purchase.paid'"))
      .rows.length,
    3,
  )
})

test('top-ups reject trials, invalid amounts, coupons and non-billing members before creating links', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db, 'f', 'm')
  const now = Date.now()
  await db.execute({
    sql: "INSERT INTO licence_trial(account_id,started_by_user_id,started_at,expires_at) VALUES ('f','o',?,?)",
    args: [now - 1000, now + day],
  })
  await assert.rejects(mock.purchase(), denied)
  await paid(db, 'chamber', 3, 1, now - 500)
  await assert.rejects(mock.purchase())
  await db.execute(
    "UPDATE account_membership SET role='billing_manager' WHERE account_id='f' AND user_id='m'",
  )
  await assert.rejects(mock.purchase(4250, 4900), conflict)
  await assert.rejects(mock.purchase(9999), { code: 'INVALID_INPUT' })
  await assert.rejects(
    mock.checkout({ action: 'topup', packCredits: 750, quotedTotal: 4900, couponCode: 'DISCOUNT' }),
    { code: 'INVALID_INPUT' },
  )
  assert.equal(mock.transport.mock.callCount(), 0)
  await assignLicenceSeat(db, 'f', 'o', 'o', 3, now)
  await mock.purchase()
  mock.capture()
  await mock.webhook()
  assert.equal((await cloudBalance(db, 'f', 'o')).availableMilli, 3750000)
  assert.equal((await cloudBalance(db, 'f', 'm')).availableMilli, 0)
  assert.equal((await accountPurchases(db, 'a')).lastTopUp, null)
})

test('unverified, mismatched and cancelled top-ups never issue credits', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db)
  await paid(db, 'solo', 2, 1, Date.now() - 1000)
  await mock.purchase()
  const link = mock.capture()
  await assert.rejects(mock.webhook(false), denied)
  const payment = link.payments[0]
  for (const [obj, key, bad] of [
    [payment, 'status', 'authorised'],
    [payment, 'amount', 1],
    [link, 'currency', 'USD'],
    [link, 'amount_paid', 100],
    [link, 'amount', 9900],
  ]) {
    const valid = obj[key]
    obj[key] = bad
    await assert.rejects(mock.webhook(), { code: 'DEPENDENCY_UNAVAILABLE' })
    obj[key] = valid
  }
  link.status = 'cancelled'
  link.amount_paid = 0
  link.payments = []
  await mock.checkout({ action: 'check', topUp: true })
  assert.equal((await accountPurchases(db, 'a')).pendingTopUp, null)
  await mock.purchase()
  mock.links.at(-1).status = 'expired'
  await mock.checkout({ action: 'check', topUp: true })
  assert.equal((await db.execute('SELECT * FROM cloud_credit_grant')).rows.length, 0)
  assert.equal(
    (await db.execute("SELECT * FROM cloud_credit_purchase WHERE status='expired'")).rows.length,
    2,
  )
})

test('a revoked pass cannot resume an unpaid pack and checking status still works', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db)
  const pass = await paid(db, 'solo', 2, 1, Date.now() - 1000)
  await mock.purchase()
  await changeLicenceTerm(db, 'a', 'o', {
    action: 'revoke',
    previousId: 'purchase:' + pass.id,
    reason: 'Refund',
  })
  await assert.rejects(mock.checkout({ action: 'resume', topUp: true }), denied)
  mock.links.at(-1).status = 'expired'
  await mock.checkout({ action: 'check', topUp: true })
  assert.equal((await accountPurchases(db, 'a')).pendingTopUp, null)
  assert.equal((await db.execute('SELECT * FROM cloud_credit_grant')).rows.length, 0)
})

test('top-up receipt and grant roll back together and can be reconciled', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db)
  await paid(db, 'solo', 2, 1, Date.now() - 1000)
  await mock.purchase()
  mock.capture()
  await db.execute(
    "CREATE TRIGGER reject_grant BEFORE INSERT ON cloud_credit_grant BEGIN SELECT RAISE(ABORT,'retry'); END",
  )
  await assert.rejects(mock.webhook(), /retry/)
  assert.ok((await accountPurchases(db, 'a')).pendingTopUp)
  await db.execute('DROP TRIGGER reject_grant')
  await mock.webhook()
  assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, 1750000)
})

// The injected transport never leaves this process. Exercise the real relay,
// archive and licence transactions together.
async function customerRelay(t, firm = false, cap = 30, url) {
  const db = await fixture(t, url)
  const now = Date.now()
  if (firm) {
    await paid(db, 'chamber-plus', 2, 1, now - 1000)
    await assignLicenceSeat(db, 'f', 'm', 'o', 2, now)
  } else {
    await db.execute({
      sql: "INSERT INTO licence_trial (account_id,started_by_user_id,started_at,expires_at) VALUES ('a','o',?,?)",
      args: [now - 1000, now + day],
    })
  }
  const access = {
    customer: true,
    account: firm ? 'f' : 'a',
    actor: firm ? 'm' : 'o',
    matter: 'b'.repeat(64),
    model: firm ? 'deepseekv4.1-flash-1017' : 'glm5.3-flash',
    terms: 'synthetic',
    cap,
    until: cap === null ? null : now + 60000,
    apiKey: 'mock',
    permitSecret: 'test',
  }
  const base = { accountId: access.account, matterRef: access.matter }
  const transport = () => assert.fail('Unexpected dispatch')
  const policy = await runCloudAi(db, access, { ...base, action: 'policy' }, transport)
  assert.equal(policy.model, 'CasePacket Cloud AI')
  const raw = firm
    ? { kind: 'judgment', pages: [{ page: 1, text: 'Example order' }] }
    : { kind: 'notice', format: 'Example', text: 'आदेश\n"quoted"', instructionsText: 'Review' }
  const max = policy.credits[firm ? 'analysis' : 'draft'] + Buffer.byteLength(JSON.stringify(raw))
  const request = {
    ...base,
    action: 'run',
    permit: policy.permit,
    requestId: randomUUID(),
    input: { ...raw, approvedMaximumMilli: max },
  }
  const usage = {
    prompt_tokens: 1200,
    completion_tokens: 200,
    prompt_tokens_details: { cached_tokens: 700 },
    completion_tokens_details: { reasoning_tokens: 50 },
  }
  const answer = firm
    ? { points: [{ section: 'Decision', page: 1, quote: 'Example', text: 'Example' }] }
    : { draft: 'Example reply' }
  const response = (counts = usage, result = answer) =>
    Response.json({
      model: access.model,
      usage: counts,
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }],
    })
  const balance = () => cloudBalance(db, access.account, access.actor)
  const run = (send = transport, body = request) => runCloudAi(db, access, body, send)
  return { db, access, policy, request, raw, max, response, balance, run }
}

test('desktop customer policy follows the verified member, selected matter and server model', async (t) => {
  const { db, request, response } = await customerRelay(t)
  const now = Date.now()
  await paid(db, 'chamber-plus', 2, 1, now - 1000)
  await assignLicenceSeat(db, 'f', 'm', 'o', 2, now)
  const saved = process.env
  process.env = { ...saved }
  for (const key of Object.keys(process.env))
    if (key.startsWith('CLOUD_AI_')) delete process.env[key]
  Object.assign(process.env, {
    CLOUD_AI_ENABLED: 'customer-v1',
    CLOUD_AI_SARVAM_KEY: 'fixture',
    BETTER_AUTH_SECRET: 'fixture',
  })
  globalThis.cloudFixture = db
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '../../../lib/db')
        return {
          shortCircuit: true,
          url: 'data:text/javascript,export const client=globalThis.cloudFixture',
        }
      if (specifier === '../../../lib/auth')
        return {
          shortCircuit: true,
          url: "data:text/javascript,export const auth={api:{oauth2UserInfo:async({headers})=>{const sub=headers.get('authorization').slice(7);return {sub,email_verified:sub!=='unverified'}}}}",
        }
      return next(
        specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) ? specifier + '.ts' : specifier,
        context,
      )
    },
  })
  const globals = ['defineEventHandler', 'getHeader', 'setHeader', 'setResponseStatus']
  t.after(() => {
    hooks.deregister()
    process.env = saved
    delete globalThis.cloudFixture
    for (const k of globals) delete globalThis[k]
  })
  for (const k of globals) globalThis[k] = h3[k]
  t.mock.method(console, 'warn', () => {})
  const sent = []
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const payload = JSON.parse(options.body)
    sent.push([payload.model, payload.reasoning_effort])
    const result = await response().json()
    return Response.json({ ...result, model: payload.model })
  })
  const { default: route } = await import('../server/api/desktop/cloud-ai.post.ts')
  const handle = h3.toWebHandler(h3.createApp().use(route))
  async function call(actor, body, status = 200) {
    const res = await handle(
      new Request('https://local.test/api/desktop/cloud-ai', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: {
          'content-type': 'application/json',
          ...(actor && { authorization: 'Bearer ' + actor }),
        },
      }),
    )
    assert.equal(res.status, status)
    return res.json()
  }
  const personal = { action: 'policy', accountId: 'a', matterRef: request.matterRef }
  const other = { ...personal, matterRef: 'e'.repeat(64) }
  const firm = { ...other, accountId: 'f' }
  for (const key of ['CLOUD_AI_ENABLED', 'CLOUD_AI_SARVAM_KEY', 'BETTER_AUTH_SECRET']) {
    const value = process.env[key]
    process.env[key] = ''
    await call('o', personal, 403)
    process.env[key] = value
  }
  await call('', personal, 401)
  await call('unverified', personal, 403)
  await call('m', { ...personal, actor: 'o' }, 403)
  await call('x', firm, 403)
  await call('o', { ...personal, matterRef: 'bad' }, 403)
  const grant = await call('o', { ...personal, model: 'deepseekv4.1-flash-1017' })
  assert.equal(grant.model, 'CasePacket Cloud AI')
  const usage = { action: 'usage', accountId: 'a' }
  await call('m', { ...usage, actor: 'o' }, 403)
  assert.equal((await call('o', usage)).availableMilli, 200000)
  assert.match(grant.terms, /Sarvam.*India.*zero data retention.*model training disabled/)
  assert.match(grant.terms, /cached.*two weeks/)
  assert.match(grant.terms, /CasePacket retains your queries and AI responses/)
  assert.equal(grant.remaining, null)
  // Legacy settings must not change a customer's disclosure or block a request with available credits.
  Object.assign(process.env, {
    CLOUD_AI_TERMS: 'obsolete',
    CLOUD_AI_MAX_CALLS: '2',
    CLOUD_AI_UNTIL_MS: '1',
  })
  const refreshed = await call('o', personal)
  assert.equal(refreshed.terms, grant.terms)
  assert.equal(refreshed.permit, grant.permit)
  assert.equal(refreshed.remaining, null)
  assert.equal(grant.credits.availableMilli, 200000)
  const second = await call('o', other)
  const member = await call('m', firm)
  assert.notEqual(grant.permit, second.permit)
  assert.notEqual(member.permit, second.permit)
  const run = { ...request, permit: grant.permit }
  await call('o', { ...run, matterRef: other.matterRef }, 403)
  await call('m', { ...run, accountId: 'f' }, 403)
  assert.deepEqual(sent, [])
  await call('o', run)
  await call('o', run, 409)
  process.env.CLOUD_AI_MODEL = 'deepseekv4.1-flash-1017'
  const chamber = {
    ...request,
    ...firm,
    action: 'run',
    requestId: randomUUID(),
    permit: member.permit,
  }
  await call('m', chamber, 403)
  const deepseek = await call('m', firm)
  assert.equal(deepseek.terms, grant.terms)
  await call('m', { ...chamber, permit: deepseek.permit })
  await db.execute("UPDATE licence_seat_assignment SET ended_at=1 WHERE user_id='m'")
  await call('m', { ...chamber, requestId: randomUUID(), permit: deepseek.permit }, 403)
  assert.deepEqual(sent, [
    ['glm5.3-flash', 'low'],
    ['deepseekv4.1-flash-1017', 'none'],
  ])
  const rows = (
    await db.execute('SELECT account_id,actor_id,matter_ref FROM cloud_request ORDER BY account_id')
  ).rows
  assert.deepEqual(
    rows.map((r) => Object.values(r)),
    [
      ['a', 'o', personal.matterRef],
      ['f', 'm', firm.matterRef],
    ],
  )
  process.env.CLOUD_AI_MODEL = 'unsupported'
  await call('o', personal, 403)
  delete process.env.CLOUD_AI_MODEL
  process.env.CLOUD_AI_ENABLED = 'internal-v1'
  await call('o', personal, 403)
  Object.assign(process.env, {
    CLOUD_AI_ACTOR: 'o',
    CLOUD_AI_ACCOUNT: personal.accountId,
    CLOUD_AI_MATTER: personal.matterRef,
  })
  await call('o', personal, 403)
  process.env.CLOUD_AI_UNTIL_MS = String(Date.now() + 60000)
  const internal = await call('o', personal)
  assert.equal(internal.remaining, 1)
  await call('o', other, 403)
  delete process.env.CLOUD_AI_ENABLED
  await call('o', personal, 403)
})

async function creditAdmin(db, account) {
  await db.execute(
    "INSERT INTO staff_access(user_id,role,active,created_at) VALUES ('x','super_admin',1,1)",
  )
  return async (action, amountMilli, extra = {}) => {
    const {
      balance: { pool },
    } = await cloudAiReport(db, 1, { account })
    return {
      account,
      action,
      amountMilli,
      operationId: randomUUID(),
      poolMilli: pool.poolMilli,
      resetsAt: pool.resetsAt,
      reason: 'Ticket 42',
      ...extra,
    }
  }
}

test('manual credits are audited once, expire on reset and protect reservations', async (t) => {
  const { db, run, max, balance, response } = await customerRelay(t)
  const prepare = await creditAdmin(db, 'a')
  const apply = (input) => adjustCloudCredits(db, 'x', input)
  const add = await prepare('add', 1250)
  await assert.rejects(adjustCloudCredits(db, 'm', add), denied)
  for (const fields of [
    { amountMilli: 0 },
    { amountMilli: -1 },
    { amountMilli: 1.5 },
    { reason: ' ' },
    { resetsAt: 0 },
    { poolMilli: 0 },
    { action: 'other' },
  ])
    await assert.rejects(apply({ ...add, ...fields }))
  const attempts = await Promise.allSettled([apply(add), apply(add)])
  assert.equal(attempts.filter((a) => a.status === 'fulfilled').length, 1)
  assert.equal((await balance()).poolMilli, 201250)
  await apply(await prepare('deduct', 1250))
  await assert.rejects(apply(add), conflict)
  await run(async () => {
    await assert.rejects(apply(await prepare('deduct', 200001 - max)), conflict)
    await apply(await prepare('deduct', 200000 - max))
    assert.equal((await balance()).heldMilli, max)
    assert.equal((await balance()).availableMilli, 0)
    return response()
  })
  const {
    balance: { history },
  } = await cloudAiReport(db, 1, { account: 'a' })
  assert.equal(history.length, 3)
  assert.equal(history[2].by, 'x@example.test')
  assert.equal(history[2].reason, 'Ticket 42')
  assert.equal(history[2].beforeMilli, 200000)
  assert.equal(history[2].afterMilli, 201250)
  assert.equal((await cloudBalance(db, 'a', 'o', Date.now() + 2 * day)).availableMilli, 0)
})

test('refund restores the Chamber pool and cap exactly once without changing original usage or cost', async (t) => {
  const { db, run, balance, response, request } = await customerRelay(t, true)
  const prepare = await creditAdmin(db, 'f')
  await setCloudMemberCap(db, 'f', 'o', { userId: 'm', capMilli: 50000 })
  await run(async () => response())
  const original = await cloudAiReport(db, 1)
  const archiveId = original.rows[0].id
  const refund = await prepare('refund', 2000, { archiveId })
  const apply = (input) => adjustCloudCredits(db, 'x', input)
  for (const fields of [{ amountMilli: 1999 }, { archiveId: request.requestId }, { account: 'a' }])
    await assert.rejects(apply({ ...refund, ...fields }), conflict)
  assert.equal((await balance()).availableMilli, 48000)
  await apply(refund)
  assert.equal((await balance()).availableMilli, 50000)
  assert.equal((await balance()).poolMilli, 6000000)
  await assert.rejects(apply(await prepare('refund', 2000, { archiveId })), conflict)
  const report = await cloudAiReport(db, 1, { account: 'f' })
  assert.equal(report.cost, original.cost)
  assert.equal(report.rows[0].chargedMilli, 2000)
  assert.equal(report.rows[0].refundedMilli, 2000)
  assert.equal(report.refundedMilli, 2000)
  assert.equal(report.balance.history[0].archiveId, archiveId)
  assert.equal((await cloudAiExchange(db, archiveId)).delivered.chargedMilli, 2000)
  await run(async () => response(null), { ...request, requestId: randomUUID() })
  const held = (await cloudAiReport(db, 1)).rows.find((r) => r.heldMilli)
  await assert.rejects(
    apply(await prepare('refund', held.heldMilli, { archiveId: held.id })),
    conflict,
  )
})

test('manual deductions and refunds split across expiring sources and roll back with their audit', async (t) => {
  const { db, run, response, balance } = await customerRelay(t, true)
  const prepare = await creditAdmin(db, 'f')
  const apply = (input) => adjustCloudCredits(db, 'x', input)
  await db.execute({
    sql: "INSERT INTO cloud_credit_grant VALUES ('pack','f','topup',1500,?,?,NULL)",
    args: [Date.now() - 1, Date.now() + day],
  })
  await run(async () => response())
  const archiveId = (await cloudAiReport(db, 1)).rows[0].id
  const refund = await prepare('refund', 2000, { archiveId })
  const later = Date.now() + 2 * day
  const clock = t.mock.method(Date, 'now', () => later)
  await assert.rejects(apply(await prepare('refund', 2000, { archiveId })), conflict)
  clock.mock.restore()
  await db.execute(
    "CREATE TRIGGER fail_credit BEFORE INSERT ON cloud_credit_adjustment WHEN NEW.source_id!='pack' BEGIN SELECT RAISE(ABORT,'write failed'); END",
  )
  await assert.rejects(apply(refund))
  assert.equal((await cloudAiReport(db, 1, { account: 'f' })).balance.history.length, 0)
  assert.equal((await balance()).poolMilli, 5999500)
  await db.execute('DROP TRIGGER fail_credit')
  await apply(refund)
  assert.equal((await balance()).topUpMilli, 1500)
  assert.equal((await balance()).poolMilli, 6001500)
  await apply(await prepare('deduct', 2000))
  assert.equal((await balance()).topUpMilli, 0)
  assert.equal((await balance()).poolMilli, 5999500)
  assert.equal((await db.execute('SELECT * FROM cloud_credit_adjustment')).rows.length, 4)
})

test('superadmin report scopes customer charges, holds and estimated costs without exposing prompts', async (t) => {
  const { db, run, response, request, max } = await customerRelay(t, true)
  await setCloudMemberCap(db, 'f', 'o', { userId: 'm', capMilli: 50000 })
  const matches = await findCloudMembers(db, 'M@EXAMPLE')
  assert.equal(matches.rows.length, 1)
  const { account, actor } = matches.rows[0]
  assert.equal(
    (await cloudAiReport(db, 1, { account, actor })).balance.member.availableMilli,
    50000,
  )
  await run(async () => response())
  await run(async () => response(null), { ...request, requestId: randomUUID() })
  const scoped = await cloudAiReport(db, 1, {
    account,
    actor,
    days: 7,
    model: 'deepseekv4.1-flash-1017',
  })
  assert.equal(scoped.requests, 2)
  assert.equal(scoped.completed, 2)
  assert.equal(scoped.chargedMilli, 2000)
  assert.equal(scoped.heldMilli, max)
  assert.equal(scoped.cost, 18175)
  assert.equal(scoped.unpriced, 1)
  assert.equal(scoped.balance.pool.poolMilli, 6000000 - 2000 - max)
  assert.equal(scoped.balance.member.availableMilli, 50000 - 2000 - max)
  assert.equal(scoped.balance.member.capMilli, 50000)
  assert.ok(!JSON.stringify(scoped).includes('Example order'))
  const row = scoped.rows.find((r) => r.chargedMilli === 2000)
  assert.equal(row.email, 'm@example.test')
  assert.notEqual(row.id, request.requestId)
  assert.equal((await cloudAiExchange(db, row.id)).requestId, request.requestId)
  const owner = await cloudAiReport(db, 1, { account, actor: 'o' })
  assert.equal(owner.requests, 0)
  assert.equal(owner.balance.pool.poolMilli, scoped.balance.pool.poolMilli)
  assert.equal(owner.balance.member.availableMilli, 0)
  for (const filter of [{ account: 'a' }, { status: 'failed' }, { model: 'glm5.3-flash' }]) {
    const other = await cloudAiReport(db, 1, filter)
    assert.equal(other.requests, 0)
    assert.equal(other.cost, null)
    assert.equal(other.chargedMilli, 0)
  }
})

test('multiple funding sources and model calls do not duplicate dashboard costs or charges', async (t) => {
  const { db, run, response, request } = await customerRelay(t)
  await run(async () => response())
  const {
    rows: [original],
  } = await db.execute('SELECT * FROM cloud_request')
  await db.execute('UPDATE cloud_credit_use SET charged_milli=1500')
  await db.execute({
    sql: `INSERT INTO cloud_credit_use(account_id,request_id,source_id,actor_id,period_start,reserved_milli,charged_milli,created_at,settled_at)
    SELECT account_id,request_id,'second',actor_id,period_start,500,500,created_at,settled_at FROM cloud_credit_use WHERE request_id=?`,
    args: [request.requestId],
  })
  await db.execute({
    sql: `INSERT INTO cloud_call(request_id,ordinal,estimated_micro_inr,model,sent)
    VALUES (?,2,100,'deepseekv4.1-flash-1017','{}')`,
    args: [original.id],
  })
  const all = await cloudAiReport(db, 1)
  assert.equal(all.calls, 2)
  assert.equal(all.cost, 17600)
  assert.equal(all.rows[0].cost, all.cost)
  assert.equal(all.chargedMilli, 2000)
  assert.equal(all.rows[0].chargedMilli, 2000)
  const filtered = await cloudAiReport(db, 1, { model: 'deepseekv4.1-flash-1017' })
  assert.equal(filtered.cost, 100)
  assert.equal(filtered.rows[0].cost, 100)
  assert.equal(filtered.calls, 1)
  await db.execute({ sql: 'UPDATE cloud_request SET created_ms=?', args: [Date.now() - 8 * day] })
  assert.equal((await cloudAiReport(db, 1, { days: 7 })).requests, 0)
  assert.equal((await cloudAiReport(db, 1, { days: 30 })).requests, 1)
})

test('customer trial reserves before sending and charges provider totals once after validation', async (t) => {
  const { db, access, policy, request, raw, max, response, balance, run } = await customerRelay(t)
  assert.equal(policy.credits.availableMilli, 200000)
  assert.equal((await balance()).heldMilli, 0)
  const sent = await run(async (_, options) => {
    assert.equal((await balance()).heldMilli, max)
    const payload = JSON.parse(options.body)
    assert.deepEqual(JSON.parse(payload.messages[1].content), raw)
    assert.equal(payload.max_tokens, 4096)
    return response()
  })
  assert.equal(sent.result.chargedMilli, 2000)
  assert.equal(sent.requestId, request.requestId)
  assert.equal((await balance()).availableMilli, 198000)
  assert.equal((await balance()).heldMilli, 0)
  await assert.rejects(run(), conflict)
  const saved = (await db.execute('SELECT * FROM cloud_request')).rows
  assert.equal(saved.length, 1)
  assert.equal(JSON.parse(saved[0].delivered).chargedMilli, 2000)
  assert.equal(JSON.parse(saved[0].submitted).requestId, request.requestId)
  const summary = await desktopCloudUsage(db, access.account, access.actor)
  assert.equal(summary.availableMilli, 198000)
  assert.equal(summary.includedMilli, 200000)
  assert.equal(summary.history.length, 1)
  assert.equal(summary.history[0].preview, raw.instructionsText)
  assert.equal(summary.history[0].chargedMilli, 2000)
  assert.equal(summary.history[0].heldMilli, 0)
  assert.doesNotMatch(JSON.stringify(summary), /glm5|deepseek|आदेश|quoted|delivered|submitted/i)
  await assert.rejects(desktopCloudUsage(db, access.account, 'outsider'), denied)
  await db.execute("UPDATE cloud_request SET actor_id='other'")
  assert.deepEqual((await desktopCloudUsage(db, access.account, access.actor)).history, [])
  assert.equal(await settleCloudCredits(db, access.account, request.requestId, []), 2000)
})

test('customer mode rejects changed approval, internal permits, lost access and over-budget requests before dispatch', async (t) => {
  const { db, request, access, run, max } = await customerRelay(t, true)
  const internal = await runCloudAi(
    db,
    { ...access, customer: false },
    { ...request, action: 'policy' },
    () => assert.fail(),
  )
  await assert.rejects(run(undefined, { ...request, permit: internal.permit }), denied)
  for (const n of [undefined, 0, max - 1, max + 1])
    await assert.rejects(
      run(undefined, { ...request, input: { ...request.input, approvedMaximumMilli: n } }),
      conflict,
    )
  await setCloudMemberCap(db, 'f', 'o', { userId: 'm', capMilli: max - 1 })
  await assert.rejects(run(undefined, { ...request, customer: false, chargedMilli: 0 }), conflict)
  await db.execute("UPDATE licence_seat_assignment SET ended_at=1 WHERE user_id='m'")
  await assert.rejects(run(), denied)
  for (const table of ['cloud_request', 'cloud_call', 'cloud_credit_use'])
    assert.equal((await db.execute('SELECT * FROM ' + table)).rows.length, 0)
})

test('shared credits cannot be overspent while a response is outstanding, and excess usage is absorbed', async (t) => {
  const { db, request, response, balance, run, max } = await customerRelay(t, true)
  await setCloudMemberCap(db, 'f', 'o', { userId: 'm', capMilli: max })
  const done = await run(async () => {
    await assert.rejects(run(undefined, { ...request, requestId: randomUUID() }), conflict)
    await assert.rejects(run(), conflict)
    return response({ prompt_tokens: 50000, completion_tokens: 400 })
  })
  assert.equal(done.result.chargedMilli, max)
  assert.equal((await balance()).availableMilli, 0)
  assert.equal((await balance()).poolMilli, 6000000 - max)
})

test('provider timeout includes time already spent in the handler and immediately releases credits', async (t) => {
  const { db, access, request, balance, max, run } = await customerRelay(t)
  const now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const timer = t.mock.method(AbortSignal, 'timeout', () =>
    AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')),
  )
  access.startedAt = now - 7000
  let held
  await assert.rejects(
    run(async (_, { signal }) => {
      held = (await balance()).heldMilli
      signal.throwIfAborted()
    }),
    { code: 'DEPENDENCY_UNAVAILABLE' },
  )
  assert.equal(timer.mock.calls[0].arguments[0], 38000)
  assert.equal(held, max)
  assert.equal((await balance()).availableMilli, 200000)
  assert.equal((await db.execute('SELECT status FROM cloud_request')).rows[0].status, 'failed')
  access.startedAt = now - 45000
  await assert.rejects(run(undefined, { ...request, requestId: randomUUID() }), {
    code: 'DEPENDENCY_UNAVAILABLE',
  })
  assert.equal((await db.execute('SELECT * FROM cloud_request')).rows.length, 1)
})

test('an interrupted Chamber delivery releases both funding sources once and keeps the receipt', async (t) => {
  const { db, balance, response, run, max, request } = await customerRelay(t, true, null)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await setCloudMemberCap(db, 'f', 'o', { userId: 'm', capMilli: max })
  await db.execute({
    sql: "INSERT INTO cloud_credit_grant VALUES ('pack','f','topup',1500,?,?,NULL)",
    args: [now - 1, now + day],
  })
  // Simulate a crash after archiving the provider receipt but before either final write.
  await db.execute(
    "CREATE TRIGGER interrupted BEFORE UPDATE OF status ON cloud_request BEGIN SELECT RAISE(ABORT,'interrupted'); END",
  )
  await assert.rejects(
    run(() => response()),
    /interrupted/,
  )
  await db.execute('DROP TRIGGER interrupted')
  now += 119999
  assert.equal((await balance()).heldMilli, max)
  assert.equal((await balance()).availableMilli, 0)
  now++
  await db.execute(
    "CREATE TRIGGER blocked BEFORE UPDATE ON cloud_credit_use BEGIN SELECT RAISE(ABORT,'blocked'); END",
  )
  await assert.rejects(balance(), /blocked/)
  assert.equal((await db.execute('SELECT status FROM cloud_request')).rows[0].status, 'reserved')
  await db.execute('DROP TRIGGER blocked')
  const report = await cloudAiReport(db, 1, { account: 'f', actor: 'm' })
  assert.equal(report.failed, 1)
  assert.equal(report.heldMilli, 0)
  assert.equal(report.balance.pool.topUpMilli, 1500)
  assert.equal(report.balance.member.availableMilli, max)
  assert.ok(report.cost > 0)
  const uses = (await db.execute('SELECT charged_milli,settled_at FROM cloud_credit_use')).rows
  assert.equal(uses.length, 2)
  assert.ok(uses.every((row) => row.charged_milli === 0 && row.settled_at === now))
  await assert.rejects(run(), conflict)
  assert.equal(
    await settleCloudCredits(db, 'f', request.requestId, [{ input: 500, output: 20 }]),
    0,
  )
  assert.equal((await balance()).poolMilli, 6001500)
})

test('expired top-up recovery restores the Chamber member cap without extending the pack', async (t) => {
  // Separate server invocations need independent connections to the same database.
  const file = fileDatabase(t, 'cloud-recovery-')
  const { db, balance, run, max } = await customerRelay(t, true, null, file.url)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await setCloudMemberCap(db, 'f', 'o', { userId: 'm', capMilli: max })
  await db.execute({
    sql: "INSERT INTO cloud_credit_grant VALUES ('expiring','f','topup',?,?,?,NULL)",
    args: [max, now - 1, now + 60000],
  })
  await db.execute(
    "CREATE TRIGGER interrupted BEFORE UPDATE OF status ON cloud_request BEGIN SELECT RAISE(ABORT,'interrupted'); END",
  )
  await assert.rejects(
    run(() => new Response(null, { status: 503 })),
    /interrupted/,
  )
  await db.execute('DROP TRIGGER interrupted')
  now += 120000
  const [first, second] = await Promise.all([balance(), cloudBalance(file.open(), 'f', 'm')])
  for (const result of [first, second]) {
    assert.equal(result.availableMilli, max)
    assert.equal(result.topUpMilli, 0)
    assert.equal(result.poolMilli, 6000000)
  }
  assert.equal((await cloudAiReport(db, 1)).failed, 1)
})

test('a new reservation recovers a stale request without releasing a fresh or completed hold', async (t) => {
  const { db, request, run, response, balance, max } = await customerRelay(t, false, null)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const next = () => ({ ...request, requestId: randomUUID() })
  await run(() => response(null), next())
  await run(() => response(), next())
  await db.execute(
    "CREATE TRIGGER interrupted BEFORE UPDATE OF status ON cloud_request BEGIN SELECT RAISE(ABORT,'interrupted'); END",
  )
  await assert.rejects(
    run(() => {
      throw new Error('stopped')
    }),
    /interrupted/,
  )
  now += 90000
  await assert.rejects(
    run(() => {
      throw new Error('stopped')
    }, next()),
    /interrupted/,
  )
  await db.execute('DROP TRIGGER interrupted')
  now += 31000
  const remaining = 200000 - 2000 - 2 * max
  await reserveCloudCredits(db, 'a', 'o', 'next', remaining)
  const report = await cloudAiReport(db, 1)
  assert.equal(report.completed, 2)
  assert.equal(report.failed, 1)
  assert.equal(report.chargedMilli, 2000)
  assert.equal(report.heldMilli, 2 * max)
  assert.equal((await balance()).availableMilli, 0)
  assert.equal((await balance()).heldMilli, remaining + 2 * max)
  await assert.rejects(run(), conflict)
})

test('provider and validation failures release holds, preserving billable provider evidence', async (t) => {
  const { db, request, response, balance, run } = await customerRelay(t, true)
  for (const send of [
    () => {
      throw new Error('timeout')
    },
    () => new Response(null, { status: 429 }),
    () =>
      response(undefined, {
        points: [{ section: 'Decision', page: 1, quote: 'invented', text: 'bad' }],
      }),
  ]) {
    const body = { ...request, requestId: randomUUID() }
    await assert.rejects(run(send, body), { code: 'DEPENDENCY_UNAVAILABLE' })
    await assert.rejects(run(undefined, body), conflict)
    assert.equal((await balance()).availableMilli, 6000000)
  }
  assert.equal(
    (await db.execute("SELECT * FROM cloud_request WHERE status='failed'")).rows.length,
    3,
  )
  assert.equal(
    (await db.execute('SELECT * FROM cloud_call WHERE estimated_micro_inr>0')).rows.length,
    1,
  )
})

test('unknown usage remains reserved for reconciliation and the relay cap rolls back new holds', async (t) => {
  const { db, request, response, balance, run, max } = await customerRelay(t, false, 1)
  const result = await run(() => response({ prompt_tokens: 500 }))
  assert.equal(result.result.chargedMilli, null)
  assert.equal((await balance()).heldMilli, max)
  await assert.rejects(run(undefined, { ...request, requestId: randomUUID() }), conflict)
  assert.equal((await balance()).heldMilli, max)
  await settleCloudCredits(db, 'a', request.requestId, [{ input: 500, output: 200 }])
  assert.equal((await balance()).availableMilli, 198700)
})

test('failure to archive rolls back reservation or settlement, never billing undelivered work', async (t) => {
  const { db, response, balance, run } = await customerRelay(t)
  await db.execute(
    "CREATE TRIGGER fail_call BEFORE INSERT ON cloud_call BEGIN SELECT RAISE(ABORT,'test'); END",
  )
  await assert.rejects(run(), /test/)
  assert.equal((await balance()).heldMilli, 0)
  await db.execute('DROP TRIGGER fail_call')
  await db.execute(
    "CREATE TRIGGER fail_delivery BEFORE UPDATE OF delivered ON cloud_request BEGIN SELECT RAISE(ABORT,'test'); END",
  )
  await assert.rejects(
    run(() => response()),
    { code: 'DEPENDENCY_UNAVAILABLE' },
  )
  assert.equal((await balance()).availableMilli, 200000)
  assert.equal(
    (await db.execute('SELECT charged_milli FROM cloud_credit_use')).rows[0].charged_milli,
    0,
  )
})
async function fixture(t, url = 'file::memory:') {
  const db = createClient({ url })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      "INSERT INTO user(id,email,name) VALUES ('o','o@example.test','Owner'),('m','m@example.test','Member'),('x','x@example.test','Other')",
      "INSERT INTO customer_account(id,name,account_type,personal_owner_user_id,created_at) VALUES ('a','A','personal','o',1),('f','F','organisation',NULL,1)",
      "INSERT INTO account_membership(account_id,user_id,role,created_at,trial_joined_at) VALUES ('a','o','owner',1,NULL),('f','o','owner',1,1),('f','m','member',1,1),('f','x','member',1,NULL)",
    ],
    'write',
  )
  return db
}
async function publishPass(db, pass) {
  const firm = pass.startsWith('chamber')
  const draft = await saveLicencePlan(db, 'o', {
    action: 'create',
    name: 'Test plan',
    description: 'Example',
    accountType: firm ? 'organisation' : 'personal',
    minimumDevices: 2,
    monthlyPrice: cloudPasses[pass].monthly,
    cloudPass: pass,
  })
  return saveLicencePlan(db, 'o', {
    action: 'publish',
    id: draft.id,
    revision: draft.revision,
  })
}
async function paid(db, pass, quantity = 2, months = 12, at = start) {
  const account = pass.startsWith('chamber') ? 'f' : 'a'
  const plan = await publishPass(db, pass)
  const purchase = await reservePurchase(db, account, 'o', {
    planId: plan.id,
    revision: plan.revision,
    quantity,
    accessMonths: months,
    cloudPass: 'solo-pro',
  })
  await db.execute({
    sql: "UPDATE licence_purchase SET status='paid',paid_from=?,paid_through=? WHERE id=?",
    args: [at, endOfAccess(at, months), purchase.id],
  })
  await db.execute(verifiedPurchaseTerm(purchase.id, at))
  return purchase
}
async function grant(db, account, proof) {
  const tx = await db.transaction('write')
  try {
    const added = await recordCloudGrant(tx, account, proof)
    await tx.commit()
    return added
  } finally {
    tx.close()
  }
}

test('upgrades preserve spend, holds, dates and devices across successive tier changes', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db)
  const at = Date.now() - 10 * day
  const pass = await paid(db, 'solo', 2, 1, at)
  await assert.rejects(quoteAdjustment(db, 'a', { targetPass: 'solo-pro' }))
  await publishPass(db, 'solo-plus')
  await publishPass(db, 'solo-pro')
  await reserveCloudCredits(db, 'a', 'o', 'used', 3000)
  await settleCloudCredits(db, 'a', 'used', [{ input: 2000, output: 0 }])
  await reserveCloudCredits(db, 'a', 'o', 'held', 4000)
  for (const [targetPass, price, extra, total] of [
    ['solo-plus', 10000, 2000000, 3000000],
    ['solo-pro', 20000, 4000000, 7000000],
  ]) {
    const change = await quoteAdjustment(db, 'a', { targetPass })
    assert.equal(change.total, price)
    assert.equal(change.lines[0].addedMilli, extra)
    await mock.checkout({ action: 'change', change })
    assert.equal(mock.requests.at(-1).amount, price)
    assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, total - extra - 6000)
    await assert.rejects(mock.checkout({ action: 'change', change }), conflict)
    mock.capture()
    await Promise.all([mock.webhook(), mock.webhook()])
    const balance = await cloudBalance(db, 'a', 'o')
    assert.equal(balance.availableMilli, total - 6000)
    assert.equal(balance.pass, targetPass)
    assert.equal(balance.heldMilli, 4000)
    const term = await currentLicenceTerm(db, 'a')
    assert.equal(term.endsAt, endOfAccess(at, 1))
    assert.equal(term.seatQuantity, 2)
    assert.equal((await accountPurchases(db, 'a')).lastPayment.id, pass.id)
    await assert.rejects(mock.checkout({ action: 'change', change }))
  }
  assert.equal(
    (await db.execute("SELECT * FROM licence_adjustment WHERE status='paid'")).rows.length,
    2,
  )
  assert.deepEqual((await changeOptions(db, 'a', Date.now())).upgrades, [])
})

test('annual upgrade bills only the current and remaining paid months and resets from the original anchor', async (t) => {
  const db = await fixture(t)
  await paid(db, 'junior', 2, 12, start)
  await publishPass(db, 'junior-plus')
  const at = Date.UTC(2028, 2, 2)
  const quote = await quoteAdjustment(db, 'a', { targetPass: 'junior-plus' }, at)
  assert.equal(quote.total, 110000)
  assert.equal(quote.lines[0].firstMilli, 2200000)
  assert.equal(quote.lines[0].renewal, 269900)
  assert.equal(quote.lines[0].resetAt, Date.UTC(2028, 2, 31, 10))
  await assert.rejects(quoteAdjustment(db, 'a', { addSeats: 1 }, at))
  await assert.rejects(quoteAdjustment(db, 'a', { targetPass: 'solo-pro' }, at))
})

test('half-month Chamber addition updates capacity and shared credits once, including a prepaid renewal', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db, 'f')
  const at = Date.now() - 200
  const anchor = at - 15 * day
  const end = endOfAccess(anchor, 1)
  const midpoint = anchor + (end - anchor) / 2
  const now = t.mock.method(Date, 'now', () => midpoint)
  await paid(db, 'chamber', 2, 1, anchor)
  await paid(db, 'chamber-plus', 2, 1, end)
  for (const id of ['o', 'm']) await assignLicenceSeat(db, 'f', id, 'o', 2, anchor)
  const change = await quoteAdjustment(db, 'f', { addSeats: 1 })
  assert.deepEqual(
    change.lines.map((l) => [l.amount, l.addedMilli, l.renewal]),
    [
      [17450, 500000, 104700],
      [44900, 3000000, 134700],
    ],
  )
  assert.equal(change.total, 62350)
  await mock.checkout({ action: 'change', change })
  assert.equal((await currentLicenceTerm(db, 'f')).seatQuantity, 2)
  assert.equal((await cloudBalance(db, 'f', 'o')).availableMilli, 2000000)
  mock.capture()
  await mock.checkout({ action: 'check' })
  await mock.webhook()
  assert.equal((await currentLicenceTerm(db, 'f')).seatQuantity, 3)
  await changeOrganisationSeat(db, 'f', 'o', { action: 'assign', userId: 'x' })
  assert.equal((await cloudBalance(db, 'f', 'x')).availableMilli, 2500000)
  assert.equal((await cloudBalance(db, 'f', 'm', end)).availableMilli, 9000000)
  assert.equal((await currentLicenceTerm(db, 'f', end)).seatQuantity, 3)
  now.mock.restore()
})

test('annual Chamber seats use the contracted price, with partial credits only until reset', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db, 'f')
  const anchor = Date.UTC(2026, 0, 1)
  const mid = Date.UTC(2026, 6, 16, 12)
  t.mock.method(Date, 'now', () => mid)
  await paid(db, 'chamber', 2, 12, anchor)
  await publishPass(db, 'chamber-plus')
  await assignLicenceSeat(db, 'f', 'o', 'o', 2, anchor)
  const upgrade = await quoteAdjustment(db, 'f', { targetPass: 'chamber-plus' })
  assert.equal(upgrade.total, 120000)
  await mock.checkout({ action: 'change', change: upgrade })
  mock.capture()
  await mock.webhook()
  assert.equal((await cloudBalance(db, 'f', 'o')).availableMilli, 6000000)
  const change = await quoteAdjustment(db, 'f', { addSeats: 2 })
  assert.equal(
    change.total,
    Math.round((369900 * 2 * (endOfAccess(anchor, 12) - mid)) / (365 * day)),
  )
  assert.equal(change.lines[0].addedMilli, 3000000)
  await mock.checkout({ action: 'change', change })
  mock.capture()
  await mock.webhook()
  assert.equal((await cloudBalance(db, 'f', 'o')).availableMilli, 9000000)
  assert.equal((await cloudBalance(db, 'f', 'o', Date.UTC(2026, 7, 1))).availableMilli, 12000000)
})

test('invalid, stale or ineligible changes cannot dispatch, and superseded payments are held for review', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db, 'f')
  await assert.rejects(quoteAdjustment(db, 'f', { addSeats: 1 }))
  const now = Date.now()
  const pass = await paid(db, 'chamber', 2, 1, now - 2 * day)
  const change = await quoteAdjustment(db, 'f', { addSeats: 1 })
  for (const addSeats of [0, -1, 1.1, 99])
    await assert.rejects(quoteAdjustment(db, 'f', { addSeats }))
  await assert.rejects(
    mock.checkout({ action: 'change', change: { ...change, total: 1 } }),
    conflict,
  )
  await assert.rejects(
    mock.checkout({ action: 'change', change: { ...change, at: now - 600000 } }),
    conflict,
  )
  await assert.rejects(mock.checkout({ action: 'change', change, couponCode: 'NO' }))
  await assert.rejects(checkoutPurchase(db, 'f', 'm', { action: 'change', change }), conflict)
  assert.equal(mock.transport.mock.callCount(), 0)
  await mock.checkout({ action: 'change', change })
  await changeLicenceTerm(db, 'f', 'o', {
    action: 'revoke',
    previousId: 'purchase:' + pass.id,
    reason: 'Correction',
  })
  await assert.rejects(mock.checkout({ action: 'resume' }), conflict)
  mock.capture()
  await mock.webhook()
  assert.equal((await accountPurchases(db, 'f')).adjustment.status, 'review')
  assert.equal(await currentLicenceTerm(db, 'f'), null)
})

test('cancelled changes release checkout and late captures grant nothing', async (t) => {
  const db = await fixture(t)
  const mock = mockTopUp(t, db)
  await paid(db, 'solo', 2, 1, Date.now() - day)
  await publishPass(db, 'solo-pro')
  const change = await quoteAdjustment(db, 'a', { targetPass: 'solo-pro' })
  assert.equal(change.total, 30000)
  assert.equal(change.lines[0].addedMilli, 6000000)
  await mock.checkout({ action: 'change', change })
  mock.links[0].status = 'cancelled'
  await mock.checkout({ action: 'check' })
  assert.equal((await accountPurchases(db, 'a')).adjustment, null)
  await mock.checkout({ action: 'change', change })
  t.mock.method(Date, 'now', () => change.expiresAt + 1000)
  mock.capture()
  await mock.webhook()
  assert.equal((await accountPurchases(db, 'a')).adjustment.status, 'review')
  assert.equal((await cloudBalance(db, 'a', 'o')).availableMilli, 1000000)
})

test('approved plans keep base discounts separate from increments', () => {
  const prices = {
    junior: [199, 1499, 200],
    'junior-plus': [299, 2699, 2200],
    solo: [399, 2999, 1000],
    'solo-plus': [499, 4199, 3000],
    'solo-pro': [699, 6599, 7000],
    chamber: [349, 2499, 1000],
    'chamber-plus': [449, 3699, 3000],
  }
  for (const [id, [month, annual, credits]] of Object.entries(prices)) {
    const p = cloudPasses[id]
    assert.equal(passPrice(p.monthly, 1, 1, 10, id).total, month * 100)
    assert.equal(passPrice(p.monthly, 1, 12, 15, id).total, annual * 100)
    assert.equal(p.credits, credits)
  }
  assert.equal(passPrice(49900, 1, 6, 10, 'solo-plus').total, 39900 * 6 * 0.9 + 60000)
  assert.equal(passPrice(49900, 1, 6, 10, null).total, 49900 * 6 * 0.9)
  assert.equal(cloudMilliCredits({ input: 1220, output: 570 }), 3500)
  assert.throws(() => cloudMilliCredits({ input: 1.5, output: 0 }))
})

test('annual Solo Plus renews from January 31, once per person even with two devices', async (t) => {
  const db = await fixture(t)
  const p = await paid(db, 'solo-plus')
  assert.equal(p.total_amount, 419900)
  await db.execute({
    sql: "UPDATE licence_plan SET cloud_pass='solo-pro' WHERE id=?",
    args: [p.plan_id],
  })
  const balance = (at) => cloudBalance(db, 'a', 'o', at)
  assert.equal((await balance(start - 1)).availableMilli, 0)
  assert.equal((await balance(start)).availableMilli, 3000000)
  await reserveCloudCredits(db, 'a', 'o', 'job', 5000, start)
  assert.equal(
    await settleCloudCredits(db, 'a', 'job', [
      { input: 1200, output: 200 },
      { input: 1, output: 0 },
    ]),
    2001,
  )
  assert.equal(await settleCloudCredits(db, 'a', 'job', []), 2001)
  assert.equal((await balance(Date.UTC(2028, 1, 29, 10) - 1)).availableMilli, 2997999)
  const feb = await balance(Date.UTC(2028, 1, 29, 10))
  assert.equal(feb.availableMilli, 3000000)
  assert.equal(feb.resetsAt, Date.UTC(2028, 2, 31, 10))
  assert.equal((await balance(endOfAccess(start, 12))).availableMilli, 0)
  await assert.rejects(reserveCloudCredits(db, 'a', 'o', 'job', 1, feb.resetsAt), conflict)
  await assert.rejects(cloudBalance(db, 'a', 'x', start), denied)
})

test('trial membership, competing reservations, duplicate delivery and expiry', async (t) => {
  const db = await fixture(t)
  for (const account of ['a', 'f'])
    await db.execute({
      sql: "INSERT INTO licence_trial(account_id,started_by_user_id,started_at,expires_at) VALUES (?,'o',?,?)",
      args: [account, start, start + 7 * day],
    })
  assert.equal((await cloudBalance(db, 'a', 'o', start)).availableMilli, 200000)
  assert.equal((await cloudBalance(db, 'f', 'm', start)).availableMilli, 500000)
  await assert.rejects(reserveCloudCredits(db, 'f', 'x', 'outsider', 1, start), denied)
  const jobs = await Promise.allSettled(
    ['o', 'm'].map((actor) => reserveCloudCredits(db, 'f', actor, actor, 300000, start)),
  )
  assert.equal(jobs.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(jobs.find((r) => r.status === 'rejected').reason.code, 'CONFLICT')
  const request = jobs[0].status === 'fulfilled' ? 'o' : 'm'
  await assert.rejects(reserveCloudCredits(db, 'f', 'o', request, 1, start), conflict)
  await reserveCloudCredits(db, 'a', 'o', request, 1, start)
  assert.equal(await settleCloudCredits(db, 'f', request, [null]), null)
  assert.equal((await cloudBalance(db, 'f', 'm', start)).heldMilli, 300000)
  assert.equal(await settleCloudCredits(db, 'f', request, []), 0)
  await reserveCloudCredits(db, 'f', 'm', 'new', 2000, start)
  assert.equal(await settleCloudCredits(db, 'f', 'new', [{ input: 5000, output: 50 }]), 2000)
  await db.execute(
    "UPDATE account_membership SET trial_joined_at=2 WHERE account_id='f' AND user_id='x'",
  )
  assert.equal((await cloudBalance(db, 'f', 'x', start)).availableMilli, 498000)
  assert.equal((await cloudBalance(db, 'a', 'o', start + 7 * day)).availableMilli, 0)
  assert.equal((await cloudBalance(db, 'f', 'm', start + 7 * day)).availableMilli, 0)
})

test('five Chamber Plus seats pool once, enforce seat access, caps and revocation', async (t) => {
  const db = await fixture(t)
  const p = await paid(db, 'chamber-plus', 5)
  assert.equal(p.total_amount, 369900 * 5)
  for (const id of ['m', 'o']) await assignLicenceSeat(db, 'f', id, 'o', 5, start)
  assert.equal((await cloudBalance(db, 'f', 'm', start)).availableMilli, 15000000)
  await assert.rejects(reserveCloudCredits(db, 'f', 'x', 'no-seat', 1, start), denied)
  await assert.rejects(setCloudMemberCap(db, 'f', 'm', { userId: 'm', capMilli: 900 }), denied)
  await setCloudMemberCap(db, 'f', 'o', { userId: 'm', capMilli: 900 })
  await reserveCloudCredits(db, 'f', 'm', 'ask', 900, start)
  await assert.rejects(reserveCloudCredits(db, 'f', 'm', 'again', 1, start), conflict)
  await settleCloudCredits(db, 'f', 'ask', [{ input: 101, output: 4 }])
  assert.equal((await cloudBalance(db, 'f', 'm', start)).availableMilli, 783)
  assert.equal((await cloudBalance(db, 'f', 'o', start)).availableMilli, 15000000 - 117)
  assert.equal((await cloudBalance(db, 'f', 'm', endOfAccess(start, 1))).availableMilli, 900)
  await changeLicenceTerm(
    db,
    'f',
    'o',
    { action: 'revoke', previousId: 'purchase:' + p.id, reason: 'Refund' },
    start + 1,
  )
  assert.equal((await cloudBalance(db, 'f', 'o', start + 2)).availableMilli, 0)
})

test('top-ups require payment and active access, spend earliest first, expire after 90 days', async (t) => {
  const db = await fixture(t)
  const proof = { kind: 'topup', paymentId: 'pay_test', paise: 4900, paidAt: start }
  await assert.rejects(grant(db, 'a', proof), denied)
  await paid(db, 'solo', 2, 1)
  assert.equal(await grant(db, 'a', proof), true)
  assert.equal(await grant(db, 'a', proof), false)
  await assert.rejects(grant(db, 'a', { ...proof, paise: 9900 }), conflict)
  await reserveCloudCredits(db, 'a', 'o', 'two', 1100000, start)
  await settleCloudCredits(db, 'a', 'two', [{ input: 1010000, output: 0 }])
  assert.equal((await cloudBalance(db, 'a', 'o', start)).availableMilli, 740000)
  assert.equal((await cloudBalance(db, 'a', 'o', start + 40 * day)).availableMilli, 0)
  await paid(db, 'solo', 2, 2, start + 65 * day)
  assert.equal((await cloudBalance(db, 'a', 'o', start + 65 * day)).availableMilli, 1740000)
  await reserveCloudCredits(db, 'a', 'o', 'pack', 500, start + 65 * day)
  await settleCloudCredits(db, 'a', 'pack', [{ input: 50, output: 0 }])
  assert.equal((await cloudBalance(db, 'a', 'o', start + 90 * day)).availableMilli, 1000000)
})

test('student credits are one-time and cannot be renewed by replay', async (t) => {
  const db = await fixture(t)
  const student = { kind: 'student', userId: 'o', startsAt: start, expiresAt: start + 7 * day }
  assert.equal(await grant(db, 'a', student), true)
  assert.equal(await grant(db, 'a', student), false)
  await assert.rejects(grant(db, 'a', { ...student, expiresAt: start + 8 * day }), conflict)
  assert.equal((await cloudBalance(db, 'a', 'o', start)).availableMilli, 100000)
  assert.equal((await cloudBalance(db, 'a', 'o', start + 7 * day)).availableMilli, 0)
})

test('coupon cannot discount the cloud increment and checkout cannot select its own tier', async (t) => {
  const db = await fixture(t)
  const input = {
    action: 'create',
    name: 'Solo Pro',
    description: 'Example',
    accountType: 'personal',
    minimumDevices: 2,
    monthlyPrice: 69900,
    cloudPass: 'solo-pro',
  }
  await assert.rejects(saveLicencePlan(db, 'o', { ...input, monthlyPrice: 39900 }), {
    code: 'INVALID_INPUT',
  })
  await assert.rejects(saveLicencePlan(db, 'o', { ...input, cloudPass: 'chamber-plus' }), {
    code: 'INVALID_INPUT',
  })
  const draft = await saveLicencePlan(db, 'o', input)
  const plan = await saveLicencePlan(db, 'o', { ...draft, action: 'publish' })
  const offer = await saveCouponOffer(db, 'o', {
    action: 'create',
    code: 'BASEONLY',
    discountAmount: 60000,
    planId: plan.id,
    audience: 'personal',
    accessMonths: 1,
    purchaseKind: 'first',
    startsAt: Date.now() - 60000,
    endsAt: Date.now() + 60000,
    redemptionLimit: 1,
  })
  await saveCouponOffer(db, 'o', { ...offer, action: 'publish' })
  const purchase = await reservePurchase(db, 'a', 'o', {
    planId: plan.id,
    revision: plan.revision,
    quantity: 2,
    cloudPass: 'junior',
    couponCode: 'BASEONLY',
    quotedTotal: 30100,
  })
  assert.equal(purchase.monthly_cloud_credits, 7000)
  assert.equal(purchase.total_amount, 30100)
  assert.equal(purchase.coupon_discount, 39800)
  assert.equal((await cloudBalance(db, 'a', 'o', start)).availableMilli, 0)
})

test('staff edits cannot reset a paid period or turn extra days or seats into grants', async (t) => {
  const db = await fixture(t)
  const p = await paid(db, 'chamber', 5, 1)
  await assignLicenceSeat(db, 'f', 'o', 'o', 5, start)
  await reserveCloudCredits(db, 'f', 'o', 'task', 5000, start)
  await settleCloudCredits(db, 'f', 'task', [{ input: 3000, output: 500 }])
  await changeLicenceTerm(
    db,
    'f',
    'o',
    {
      action: 'revise',
      previousId: 'purchase:' + p.id,
      seatQuantity: 6,
      startsAt: start,
      endsAt: start + 50 * day,
      reference: 'correction',
      reason: 'Extra support days',
    },
    start + 1,
  )
  assert.equal((await cloudBalance(db, 'f', 'o', start + 2)).availableMilli, 4995000)
  assert.equal((await cloudBalance(db, 'f', 'o', start + 33 * day)).availableMilli, 0)
})
