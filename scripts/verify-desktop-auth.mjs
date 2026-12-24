// Opt-in checks against an isolated local portal, never a hosted database.
import assert from 'node:assert/strict'
import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
  verify,
} from 'node:crypto'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@libsql/client'
import { hashPassword } from 'better-auth/crypto'
import { runAiHealthAlerts } from '../lib/ai-health-alerts.ts'
import { modelRegistryIds } from '../server/utils/ai-models.ts'

const origin = process.env.CASEPACKET_PORTAL_CHECK_URL || 'http://127.0.0.1:3012'
const database = process.env.CASEPACKET_PORTAL_CHECK_DATABASE || ''
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname))
assert.match(database, /^file:\/private\/tmp\/.+\.db$/)
const db = createClient({ url: database })
const clientId = 'casepacket-desktop'
const redirectUri = 'legal.casepacket.studio:/oauth/callback'
const retiredClientId = 'matterdraft-studio-desktop'
const unregisteredRedirectUri = 'org.example.desktop:/oauth/callback'
const email = `desktop-${randomUUID()}@example.test`
const password = `Disposable-${randomUUID()}!`
let cookie = ''
const testDirectories = []

async function call(path, { method = 'GET', body, form, session = true } = {}) {
  return fetch(new URL(path, origin), {
    method,
    redirect: 'manual',
    headers: {
      Origin: origin,
      Accept: 'application/json',
      ...(session && cookie ? { Cookie: cookie } : {}),
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? new URLSearchParams(form) : body ? JSON.stringify(body) : undefined,
  })
}

function authorization(overrides = {}) {
  const verifier = randomBytes(32).toString('base64url')
  const state = randomUUID()
  return {
    verifier,
    state,
    query: new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid profile email offline_access',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      state,
      prompt: 'consent',
      ...overrides,
    }),
  }
}

async function codeFor(overrides) {
  const attempt = authorization(overrides)
  const response = await call(`/api/auth/oauth2/authorize?${attempt.query}`)
  assert.equal(response.status, 200)
  const continuation = await response.json()
  assert.equal(continuation.redirect, true)
  const consent = new URL(continuation.url, origin)
  assert.equal(consent.origin, origin)
  assert.equal(consent.pathname, '/consent')
  const details = await call('/api/portal/oauth-request' + consent.search)
  assert.equal(details.status, 200)
  assert.equal((await details.json()).clientName, 'CasePacket Desktop')
  const approval = await call('/api/auth/oauth2/consent', {
    method: 'POST',
    body: { accept: true, oauth_query: consent.search.slice(1) },
  })
  assert.equal(approval.status, 200)
  const callback = new URL((await approval.json()).url)
  assert.equal(callback.protocol + callback.pathname, redirectUri)
  assert.equal(callback.searchParams.get('state'), attempt.state)
  assert.ok(callback.searchParams.get('code'))
  return { ...attempt, code: callback.searchParams.get('code') }
}

async function exchange(attempt, overrides = {}) {
  return call('/api/auth/oauth2/token', {
    method: 'POST',
    session: false,
    form: {
      grant_type: 'authorization_code',
      client_id: clientId,
      redirect_uri: attempt.query.get('redirect_uri'),
      code: attempt.code,
      code_verifier: attempt.verifier,
      ...overrides,
    },
  })
}

async function verifiedFixture(name, email) {
  if (process.env.CASEPACKET_PORTAL_CHECK_SEED_USERS === '1') {
    // Use the disposable database when public DNS rejects reserved fixture domains.
    const id = randomUUID()
    await db.batch(
      [
        {
          sql: 'INSERT INTO user (id, name, email, email_verified) VALUES (?, ?, ?, 1)',
          args: [id, name, email],
        },
        {
          sql: "INSERT INTO account (id, account_id, provider_id, user_id, password, updated_at) VALUES (?, ?, 'credential', ?, ?, ?)",
          args: [randomUUID(), id, id, await hashPassword(password), Date.now()],
        },
      ],
      'write',
    )
    return { id }
  }
  const signup = await call('/api/auth/sign-up/email', {
    method: 'POST',
    session: false,
    body: { name, email, password },
  })
  assert.equal(signup.status, 200, await signup.clone().text())
  const user = (
    await db.execute({
      sql: 'UPDATE user SET email_verified = 1 WHERE email = ? RETURNING id',
      args: [email],
    })
  ).rows[0]
  assert.ok(user, 'The server must use this disposable database')
  return user
}

try {
  const user = await verifiedFixture('Desktop verification', email)
  const login = await call('/api/auth/sign-in/email', {
    method: 'POST',
    body: { email, password },
  })
  assert.equal(login.status, 200)
  cookie = login.headers
    .getSetCookie()
    .map((item) => item.split(';')[0])
    .join('; ')
  assert.ok(cookie)

  // Vault recovery requests a fresh login even when the browser has a portal session.
  // Exercise the combined sign-in form's signed continuation through consent.
  const fresh = authorization({ prompt: 'login consent' })
  const freshAuthorization = await call(`/api/auth/oauth2/authorize?${fresh.query}`)
  assert.equal(freshAuthorization.status, 200)
  const signInUrl = new URL((await freshAuthorization.json()).url, origin)
  assert.equal(signInUrl.origin, origin)
  assert.equal(signInUrl.pathname, '/sign-in')
  const started = await call('/api/portal/desktop-sign-in' + signInUrl.search)
  assert.equal(started.status, 200)
  const start = (await started.json()).desktop
  assert.equal(start.freshLogin, true)
  assert.equal(start.state, fresh.state)
  assert.equal(start.redirectUri, redirectUri)
  const freshLogin = await call('/api/auth/sign-in/email', {
    method: 'POST',
    body: { email, password, oauth_query: start.signed },
  })
  assert.equal(freshLogin.status, 200)
  cookie = freshLogin.headers
    .getSetCookie()
    .map((item) => item.split(';')[0])
    .join('; ')
  const continuation = new URL((await freshLogin.json()).url, origin)
  assert.equal(continuation.origin, origin)
  assert.equal(continuation.pathname, '/consent')
  const continuedResponse = await call('/api/portal/desktop-sign-in' + continuation.search)
  const continued = (await continuedResponse.json()).desktop
  for (const key of ['clientId', 'state', 'redirectUri']) assert.equal(continued[key], start[key])
  const approval = await call('/api/auth/oauth2/consent', {
    method: 'POST',
    body: { accept: true, oauth_query: continued.signed },
  })
  assert.equal(approval.status, 200)
  const callback = new URL((await approval.json()).url)
  assert.equal(callback.protocol + callback.pathname, redirectUri)
  assert.equal(callback.searchParams.get('state'), fresh.state)
  const token = await exchange({ ...fresh, code: callback.searchParams.get('code') })
  assert.equal(token.status, 200)
  console.log('PASS fresh desktop sign-in continues through consent to the CasePacket callback')

  // No super-admin registration call precedes the first authorization.
  const firstConnection = await exchange(await codeFor())
  assert.equal(firstConnection.status, 200)
  const { refresh_token: refreshToken } = await firstConnection.json()
  assert.ok(refreshToken)
  // Desktop sign-out has no browser cookies. The next authorization must go
  // straight to consent with the original browser session and prior approval.
  const disconnect = await call('/api/auth/oauth2/revoke', {
    method: 'POST',
    session: false,
    form: { client_id: clientId, token: refreshToken, token_type_hint: 'refresh_token' },
  })
  assert.equal(disconnect.status, 200)
  const attempt = await codeFor()
  const tokenResponse = await exchange(attempt)
  assert.equal(tokenResponse.status, 200)
  const tokens = await tokenResponse.json()
  assert.ok(tokens.access_token && tokens.refresh_token)
  const profileResponse = await fetch(`${origin}/api/auth/oauth2/userinfo`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    redirect: 'manual',
  })
  assert.equal(profileResponse.status, 200)
  const profile = await profileResponse.json()
  assert.equal(profile.email, email)
  console.log(
    'PASS desktop sign-out preserves the browser session and reconnects the same customer',
  )
  assert.equal(Object.hasOwn(profile, 'matterdraft_accounts'), false)
  assert.equal(Object.hasOwn(profile, 'matterdraft_trials'), false)
  const personal = profile.casepacket_accounts.find((account) => account.accountType === 'personal')
  assert.ok(personal)
  assert.equal(profile.casepacket_trials.workspaces[personal.id].expiresAt, null)
  const trialResponse = await call(`/api/accounts/${personal.id}/trial`, {
    method: 'POST',
    body: {},
  })
  assert.equal(trialResponse.status, 404)
  const trialProfileResponse = await fetch(`${origin}/api/auth/oauth2/userinfo`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })
  assert.equal(trialProfileResponse.status, 200)
  assert.equal(
    (await trialProfileResponse.json()).casepacket_trials.workspaces[personal.id].expiresAt,
    null,
  )
  console.log('PASS migrated public client and retired portal trial-start route')

  if (process.env.CASEPACKET_PORTAL_CHECK_INSTALLERS === '1') {
    const endpoint = '/api/desktop/updates/unsigned'
    const binary = `${endpoint}/v0.1.1-unsigned.7/darwin-aarch64`
    const updates = (path, token = tokens.access_token) =>
      fetch(origin + path, {
        redirect: 'manual',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
    const unauthorized = await updates(endpoint + '?platform=darwin-aarch64', '')
    assert.equal(unauthorized.status, 401)
    assert.equal(unauthorized.headers.get('x-casepacket-update-protocol'), '2')
    assert.equal((await updates(endpoint, 'invalid-token')).status, 401)
    assert.equal((await updates(binary, '')).status, 401)
    const response = await updates(endpoint)
    assert.equal(response.status, 200, await response.clone().text())
    assert.match(response.headers.get('cache-control'), /no-store/)
    const manifest = await response.json()
    assert.equal(manifest.version, '0.1.1-unsigned.7')
    assert.deepEqual(manifest.platforms['darwin-aarch64'], {
      signature: 'fixture-signature',
      url: origin + binary,
    })
    assert.equal((await updates(endpoint + '?platform=unknown')).status, 400)
    assert.equal(
      (await updates(endpoint + '?platform=darwin-aarch64&platform=windows-x86_64')).status,
      400,
    )
    const targeted = await updates(endpoint + '?platform=darwin-aarch64')
    assert.equal(targeted.status, 200, await targeted.clone().text())
    const targetedBinary = `${endpoint}/v0.1.1-unsigned.8/darwin-aarch64`
    assert.deepEqual(await targeted.json(), {
      version: '0.1.1-unsigned.8',
      platforms: {
        'darwin-aarch64': {
          signature: 'fixture-apple-silicon-signature',
          url: origin + targetedBinary,
        },
      },
    })
    const targetedDownload = await updates(targetedBinary)
    assert.equal(targetedDownload.status, 302)
    assert.equal(
      targetedDownload.headers.get('location'),
      'https://release-assets.githubusercontent.com/v0.1.1-unsigned.8/CasePacket-0.1.1-macOS-arm64.app.tar.gz',
    )
    const windows = await updates(endpoint + '?platform=windows-x86_64')
    assert.equal(windows.status, 200, await windows.clone().text())
    const windowsManifest = await windows.json()
    assert.equal(windowsManifest.version, manifest.version)
    assert.deepEqual(Object.keys(windowsManifest.platforms), ['windows-x86_64'])
    const download = await updates(binary)
    assert.equal(download.status, 302)
    assert.equal(
      download.headers.get('location'),
      'https://release-assets.githubusercontent.com/v0.1.1-unsigned.7/CasePacket-0.1.1-macOS-arm64.app.tar.gz',
    )
    assert.match(download.headers.get('cache-control'), /no-store/)
    console.log('PASS authenticated Apple Silicon and shared updater feeds and download redirects')
  }

  if (process.env.CASEPACKET_PORTAL_CHECK_VAULT_RECOVERY === 'true') {
    let vaultId = randomBytes(32).toString('hex')
    const recoveryKey = randomBytes(32).toString('hex')
    const vaultRequest = (body, token = tokens.access_token) =>
      fetch(`${origin}/api/desktop/vault-recovery`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ accountId: personal.id, vaultId, ...body }),
      })
    assert.equal((await vaultRequest({ action: 'save', recoveryKey }, '')).status, 401)
    const saved = await vaultRequest({ action: 'save', recoveryKey })
    assert.equal(saved.status, 200, await saved.clone().text())
    assert.deepEqual(await saved.json(), { saved: true })
    assert.equal((await vaultRequest({ action: 'recover', password: 'incorrect' })).status, 403)
    const recovered = await vaultRequest({ action: 'recover', password })
    assert.equal(recovered.status, 200, await recovered.clone().text())
    assert.match(recovered.headers.get('cache-control'), /no-store/)
    assert.equal((await recovered.json()).recoveryKey === recoveryKey, true)
    const signedIn = await vaultRequest({ action: 'recover' })
    assert.equal(signedIn.status, 200, await signedIn.clone().text())
    assert.equal((await signedIn.json()).recoveryKey === recoveryKey, true)
    await db.execute({
      sql: 'UPDATE session SET created_at = ? WHERE user_id = ?',
      args: [Date.now() - 6 * 60 * 1000, user.id],
    })
    assert.equal((await vaultRequest({ action: 'recover' })).status, 428)

    const ownerCookie = cookie
    async function fixtureMember(role) {
      const email = `backup-${role}-${randomUUID()}@example.test`
      const { id } = await verifiedFixture(role, email)
      const signIn = await call('/api/auth/sign-in/email', {
        method: 'POST',
        session: false,
        body: { email, password },
      })
      assert.equal(signIn.status, 200)
      cookie = signIn.headers
        .getSetCookie()
        .map((item) => item.split(';')[0])
        .join('; ')
      const response = await exchange(await codeFor())
      assert.equal(response.status, 200, await response.clone().text())
      const { access_token: access } = await response.json()
      cookie = ownerCookie
      return { id, access }
    }

    const accountId = randomUUID()
    const [creator, admin, outsider] = [
      await fixtureMember('member'),
      await fixtureMember('admin'),
      await fixtureMember('outsider'),
    ]
    await db.execute({
      sql: "INSERT INTO customer_account (id, name, account_type, created_at) VALUES (?, 'Backup verification firm', 'organisation', 1)",
      args: [accountId],
    })
    for (const [id, role] of [
      [user.id, 'owner'],
      [creator.id, 'member'],
      [admin.id, 'admin'],
    ]) {
      await db.execute({
        sql: 'INSERT INTO account_membership (account_id, user_id, role, created_at) VALUES (?, ?, ?, 1)',
        args: [accountId, id, role],
      })
    }

    const backupDriver = process.env.CASEPACKET_PORTAL_CHECK_BACKUP_DRIVER
    const fixture = backupDriver ? await mkdtemp('/private/tmp/casepacket-firm-backup-') : null
    if (fixture) testDirectories.push(fixture)
    const backup = fixture ? join(fixture, 'firm.casepacket') : null
    function rustWorkspace(name, commands) {
      const run = spawnSync(backupDriver, ['workflow', join(fixture, name)], {
        input: commands.map((command) => JSON.stringify(command)).join('\n') + '\n',
        encoding: 'utf8',
      })
      assert.equal(run.status, 0, run.stderr)
      return run.stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    }
    const memberMatter = 'Synthetic former member backup'
    if (backup) {
      const [setup, status, matter] = rustWorkspace('member', [
        {
          method: 'POST',
          path: '/vault/device-setup',
          body: { password: 'synthetic source credential', recovery_key: recoveryKey },
        },
        { method: 'GET', path: '/vault/status' },
        { method: 'POST', path: '/matters', body: { name: memberMatter } },
      ])
      assert.equal(setup.status, 200)
      assert.equal(matter.status, 201)
      vaultId = status.body.recovery_id
      const [, savedBackup] = rustWorkspace('member', [
        {
          method: 'POST',
          path: '/vault/unlock',
          body: { credential: 'synthetic source credential' },
        },
        {
          method: 'SAVE_BACKUP',
          path: matter.body.id,
          destination: backup,
          account_id: accountId,
          user_id: creator.id,
        },
      ])
      assert.equal(savedBackup.status, 200)
    }
    assert.equal(
      (await vaultRequest({ action: 'save', accountId, recoveryKey }, creator.access)).status,
      200,
    )
    assert.equal(
      (await vaultRequest({ action: 'recover', accountId }, outsider.access)).status,
      403,
    )
    const departed = { accountId, memberUserId: creator.id }
    assert.equal((await vaultRequest({ action: 'check_departed', ...departed })).status, 403)
    assert.equal(
      (await vaultRequest({ action: 'recover_departed', ...departed, password })).status,
      403,
    )
    await db.execute({
      sql: 'DELETE FROM account_membership WHERE account_id = ? AND user_id = ?',
      args: [accountId, creator.id],
    })
    await db.execute({
      sql: 'DELETE FROM customer_account WHERE personal_owner_user_id = ?',
      args: [creator.id],
    })
    await db.execute({ sql: 'DELETE FROM user WHERE id = ?', args: [creator.id] })
    assert.equal(
      (await vaultRequest({ action: 'check_departed', ...departed }, admin.access)).status,
      403,
    )
    assert.equal(
      (await vaultRequest({ action: 'recover_departed', ...departed, password }, admin.access))
        .status,
      403,
    )
    assert.equal((await vaultRequest({ action: 'check_departed', ...departed })).status, 200)
    assert.equal(
      (await vaultRequest({ action: 'recover_departed', ...departed, password: 'incorrect' }))
        .status,
      403,
    )
    const ownerRestore = await vaultRequest({ action: 'recover_departed', ...departed, password })
    assert.equal(ownerRestore.status, 200, await ownerRestore.clone().text())
    const ownerKey = (await ownerRestore.json()).recoveryKey
    assert.equal(ownerKey === recoveryKey, true)
    if (backup) {
      const [setup, restored, matters] = rustWorkspace('owner', [
        {
          method: 'POST',
          path: '/vault/device-setup',
          body: { password: 'synthetic owner credential' },
        },
        { method: 'RESTORE_BACKUP', path: '', source: backup, recovery_key: ownerKey },
        { method: 'GET', path: '/matters' },
      ])
      assert.equal(setup.status, 200)
      assert.equal(restored.status, 201, JSON.stringify(restored))
      assert.equal(matters.body[0].name, memberMatter)
      console.log('PASS the owner opened the former member’s backup in a separate Rust workspace')
    }
    const activity = await call(`/api/membership/accounts/${accountId}/audit`)
    assert.equal(activity.status, 200, await activity.clone().text())
    const releases = (await activity.json()).events.filter(
      (event) => event.event_type === 'vault_recovery.member_key_released',
    )
    assert.equal(releases.length, 1)
    assert.equal(releases[0].actor_user_id, user.id)
    assert.equal(releases[0].subject_id, creator.id)
    // The owner has used six attempts across both actions. The next two
    // password checks consume the shared limit before either route can release again.
    for (let i = 0; i < 2; i++)
      assert.equal(
        (await vaultRequest({ action: 'recover_departed', ...departed, password: 'incorrect' }))
          .status,
        403,
      )
    assert.equal((await vaultRequest({ action: 'recover', password })).status, 429)
    assert.equal(
      (await vaultRequest({ action: 'recover_departed', ...departed, password })).status,
      429,
    )
    console.log(
      'PASS recent sign-in, account isolation, departed-member restore, owner activity and shared rate limit',
    )
    console.log('PASS desktop vault recovery requires the current account password')
  }

  const trialVerifyKey = process.env.CASEPACKET_PORTAL_CHECK_TRIAL_PUBLIC_KEY
  if (trialVerifyKey) {
    const requestTrial = (token = tokens.access_token, grantVersion) =>
      fetch(`${origin}/api/desktop/trial`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ accountId: personal.id, action: 'activate', grantVersion }),
      })
    assert.equal((await requestTrial('')).status, 401)
    assert.equal((await requestTrial('invalid-token')).status, 401)
    const activation = await requestTrial()
    assert.equal(activation.status, 200, await activation.clone().text())
    const { status, grant, expiresAt, serverTime } = await activation.json()
    assert.equal(status, 'active')
    assert.equal(expiresAt - serverTime, 7 * 24 * 60 * 60 * 1000)
    const updatedProfile = await fetch(`${origin}/api/auth/oauth2/userinfo`, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    assert.equal(updatedProfile.status, 200)
    assert.equal(
      (await updatedProfile.json()).casepacket_trials.workspaces[personal.id].expiresAt,
      expiresAt,
    )
    const checkGrant = (signedGrant) => {
      const [header, payload, signature] = signedGrant.split('.')
      assert.equal(JSON.parse(Buffer.from(header, 'base64url')).typ, 'casepacket-trial+jwt')
      const claims = JSON.parse(Buffer.from(payload, 'base64url'))
      assert.equal(claims.version, 3)
      assert.equal(claims.iss, 'casepacket-licensing')
      assert.equal(claims.aud, clientId)
      assert.ok(
        verify(
          null,
          Buffer.from(`${header}.${payload}`),
          trialVerifyKey,
          Buffer.from(signature, 'base64url'),
        ),
      )
    }
    checkGrant(grant)
    assert.equal((await requestTrial(tokens.access_token, 2)).status, 422)
    const repeated = await requestTrial(tokens.access_token, 3)
    assert.equal(repeated.status, 200)
    const current = await repeated.json()
    assert.equal(current.expiresAt, expiresAt)
    checkGrant(current.grant)
    console.log('PASS CasePacket trial grants are signed and preserve expiry on retry')

    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const postLicence = (path, body) =>
      fetch(`${origin}/api/desktop/licence${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
    const challenge = await postLicence('/challenge', {
      accountId: personal.id,
      publicKey: publicKey.export({ format: 'jwk' }).x,
      platform: 'macos-arm64',
    })
    assert.equal(challenge.status, 200, await challenge.clone().text())
    const { challengeId, payload } = await challenge.json()
    const licence = await postLicence('', {
      accountId: personal.id,
      action: 'activate',
      computer: {
        challengeId,
        signature: sign(null, Buffer.from(payload), privateKey).toString('base64url'),
      },
    })
    assert.equal(licence.status, 200, await licence.clone().text())
    assert.equal((await licence.json()).status, 'active')
    console.log('PASS desktop licence challenge and activation read JSON bodies')
  }

  const wrongVerifier = await exchange(await codeFor(), {
    code_verifier: randomBytes(32).toString('base64url'),
  })
  assert.equal(wrongVerifier.status, 400)
  const missingVerifier = await exchange(await codeFor(), { code_verifier: '' })
  assert.equal(missingVerifier.status, 400)
  const wrongRedirect = await exchange(await codeFor(), { redirect_uri: unregisteredRedirectUri })
  assert.equal(wrongRedirect.status, 400)
  const unknownClient = await exchange(await codeFor(), { client_id: 'unregistered-client' })
  assert.ok([400, 401].includes(unknownClient.status))
  for (const overrides of [
    { code_challenge: '', code_challenge_method: '' },
    { code_challenge_method: 'plain' },
    { redirect_uri: unregisteredRedirectUri },
    { client_id: retiredClientId },
    { redirect_uri: 'legal.casepacket.studio:/other' },
    { redirect_uri: 'https://example.test/stolen' },
  ]) {
    const { query } = authorization(overrides)
    const response = await call(`/api/auth/oauth2/authorize?${query}`)
    const location =
      response.status === 200 ? (await response.json()).url : response.headers.get('location')
    if (location) {
      const target = new URL(location, origin)
      assert.notEqual(target.pathname, '/consent')
      if (overrides.redirect_uri) {
        assert.notEqual(target.protocol + target.pathname, overrides.redirect_uri)
      }
      assert.equal(
        target.hostname === 'example.test',
        false,
        'Never redirect to an unregistered host',
      )
      assert.equal(target.searchParams.has('code'), false)
      assert.equal(target.searchParams.has('error'), true)
    } else assert.ok(response.status >= 400)
  }
  console.log('PASS missing/wrong PKCE, unknown client, and unregistered callbacks are rejected')

  const legacyRedirect = 'legal.matterdraft.studio:/oauth/callback'
  const { query: retiredQuery } = authorization({
    client_id: retiredClientId,
    redirect_uri: legacyRedirect,
  })
  const retiredAuthorization = await call('/api/auth/oauth2/authorize?' + retiredQuery)
  assert.equal(retiredAuthorization.status, 400)
  assert.equal((await retiredAuthorization.json()).error, 'invalid_client')
  const retiredRefresh = await call('/api/auth/oauth2/token', {
    method: 'POST',
    session: false,
    form: {
      grant_type: 'refresh_token',
      client_id: retiredClientId,
      refresh_token: 'disposable-retired-client',
    },
  })
  assert.equal(retiredRefresh.status, 400)
  assert.equal((await retiredRefresh.json()).error, 'invalid_client')
  console.log('PASS retired desktop authorization and refresh are blocked by the portal')

  const refresh = await call('/api/auth/oauth2/token', {
    method: 'POST',
    session: false,
    form: { grant_type: 'refresh_token', client_id: clientId, refresh_token: tokens.refresh_token },
  })
  assert.equal(refresh.status, 200)
  const rotated = await refresh.json()
  assert.ok(rotated.access_token && rotated.refresh_token)
  assert.notEqual(rotated.refresh_token, tokens.refresh_token)
  await db.execute({
    sql: 'UPDATE oauth_client SET disabled = 1 WHERE client_id = ?',
    args: [clientId],
  })
  try {
    const response = await call('/api/auth/oauth2/token', {
      method: 'POST',
      session: false,
      form: {
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: rotated.refresh_token,
      },
    })
    assert.ok([400, 401, 403].includes(response.status))
  } finally {
    await db.execute({
      sql: 'UPDATE oauth_client SET disabled = 0 WHERE client_id = ?',
      args: [clientId],
    })
  }
  assert.equal((await exchange(attempt)).status, 400, 'Authorization codes are single-use')
  console.log('PASS refresh rotation, disabled-client rejection, and code replay rejection')

  {
    const exchangeResult = await exchange(await codeFor())
    assert.equal(exchangeResult.status, 200)
    const { access_token: accessToken } = await exchangeResult.json()
    const desktop = (path, body, token = accessToken) =>
      fetch(`${origin}/api/desktop/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
    assert.equal((await call('/api/internal/ai-reporting')).status, 403)
    assert.equal((await call('/api/internal/ai-analytics')).status, 403)
    const installationId = randomUUID()
    const event = {
      id: randomUUID(),
      kind: 'test_passed',
      hour: Math.floor(Date.now() / 3_600_000),
    }
    const foreground = { id: randomUUID(), kind: 'app_foreground', hour: event.hour }
    const report = {
      action: 'report',
      accountId: personal.id,
      installationId,
      consentVersion: 1,
      events: [event, foreground],
    }
    assert.equal((await desktop('ai-reporting', report)).status, 403)
    const enrollment = await desktop('ai-reporting', {
      action: 'enroll_usage',
      accountId: personal.id,
      installationId,
    })
    assert.equal(enrollment.status, 200, await enrollment.clone().text())
    assert.equal(
      (
        await desktop('ai-reporting', {
          ...report,
          events: [{ ...event, prompt: 'rejected by schema' }],
        })
      ).status,
      422,
    )
    assert.equal(
      (await desktop('ai-reporting', { ...report, accountId: 'other-account' })).status,
      403,
    )
    assert.equal((await desktop('ai-reporting', report)).status, 200)
    assert.equal((await desktop('ai-reporting', report)).status, 200)
    assert.equal((await db.execute('SELECT COUNT(*) AS n FROM ai_reporting_event')).rows[0].n, 2)
    const customerCookie = cookie
    const staffLogin = async (role = 'super_admin') => {
      const email = `report-admin-${randomUUID()}@example.test`
      await verifiedFixture('Synthetic AI administrator', email)
      await db.execute({
        sql: 'INSERT INTO staff_access (user_id, role, active, created_at) SELECT id, ?, 1, ? FROM user WHERE email = ?',
        args: [role, Date.now(), email],
      })
      const signIn = () =>
        call('/api/auth/sign-in/email', {
          method: 'POST',
          body: { email, password },
          session: false,
        })
      let login = await signIn()
      // All fixture accounts share the loopback IP and its sign-in limit.
      const seconds = Number(login.headers.get('X-Retry-After'))
      if (login.status === 429 && seconds > 0 && seconds <= 10) {
        await delay(seconds * 1000 + 100)
        login = await signIn()
      }
      assert.equal(login.status, 200)
      return login.headers
        .getSetCookie()
        .map((item) => item.split(';')[0])
        .join('; ')
    }
    try {
      cookie = await staffLogin()
      const diagnostics = await call('/api/internal/ai-reporting')
      assert.equal(diagnostics.status, 200)
      assert.equal((await diagnostics.json()).installations[0].diagnostic, 'test_passed')
      const detail = await call(`/api/internal/ai-reporting?installation=${installationId}`)
      assert.equal(detail.status, 200)
      assert.equal((await detail.json()).detail.desktop.foregroundHours, 1)
      assert.equal(
        (await desktop('ai-reporting', { action: 'delete', accountId: personal.id })).status,
        200,
      )
      assert.equal((await desktop('ai-reporting', report)).status, 403)
      assert.deepEqual((await (await call('/api/internal/ai-reporting')).json()).installations, [])

      const hourMs = 3_600_000
      const closedHour = Math.floor(Date.now() / hourMs) - 1
      const now = (closedHour + 1) * hourMs
      for (let index = 0; index < 5; index += 1) {
        const id = randomUUID()
        const account = randomUUID()
        await db.batch(
          [
            {
              sql: "INSERT INTO customer_account (id,name,account_type,created_at) VALUES (?, 'Synthetic alert account', 'personal', ?)",
              args: [account, now],
            },
            {
              sql: "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES (?, ?, 'owner', ?)",
              args: [account, user.id, now],
            },
            {
              sql: 'INSERT INTO ai_reporting_installation (id,account_id,user_id,enabled,consent_version,updated_at) VALUES (?, ?, ?, 1, 1, ?)',
              args: [id, account, user.id, now],
            },
            ...Array.from({ length: 2 }, () => ({
              sql: "INSERT INTO ai_reporting_event (installation_id,id,model_id,kind,hour,received_at) VALUES (?, ?, ?, 'download_integrity', ?, ?)",
              args: [id, randomUUID(), modelRegistryIds.essential, closedHour, closedHour * hourMs],
            })),
          ],
          'write',
        )
      }
      const expected = [
        { metric: 'artifact_verification_failures', windowStart: closedHour * hourMs, count: 10 },
      ]
      const localAlerts = []
      await runAiHealthAlerts(db, now, (alert) => localAlerts.push(alert))
      assert.deepEqual(localAlerts, expected)
      await runAiHealthAlerts(db, now)
      await runAiHealthAlerts(db, now)
      assert.equal((await call('/api/internal/ai-analytics', { session: false })).status, 401)
      cookie = await staffLogin('product_analyst')
      assert.equal((await call('/api/internal/ai-reporting')).status, 403)
      const analytics = await call('/api/internal/ai-analytics')
      assert.equal(analytics.status, 200)
      assert.deepEqual((await analytics.json()).healthAlerts, expected)
      console.log('PASS aggregate AI health spike test sink, deduplication, and analytics access')
    } finally {
      cookie = customerCookie
    }
    console.log('PASS scoped OAuth reporting, retries, and deletion')
  }

  if (process.env.CASEPACKET_PORTAL_CHECK_AI_MODELS === 'true') {
    const endpoint = '/api/internal/ai-models'
    const modelToken = await exchange(await codeFor())
    assert.equal(modelToken.status, 200)
    const { access_token: modelAccessToken } = await modelToken.json()
    const offer = (token = modelAccessToken, catalog = false) =>
      fetch(`${origin}/api/desktop/ai-model${catalog ? '?models=1' : ''}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
    const setEnabled = (enabled) =>
      call(endpoint, { method: 'POST', body: { action: 'downloads', id: 'qwen3.5-2b', enabled } })
    assert.equal((await offer('')).status, 401)
    const initial = await offer()
    assert.equal(initial.status, 200, await initial.clone().text())
    const initialOffer = await initial.json()
    assert.equal(initialOffer.enabled, false)
    assert.equal(initialOffer.model.id, 'qwen3.5-2b-q8-0')
    assert.equal((await call(endpoint, { session: false })).status, 401)
    assert.equal((await call(endpoint)).status, 403)
    assert.equal((await setEnabled(true)).status, 403)
    const customerCookie = cookie
    const staffEmail = `ai-admin-${randomUUID()}@example.test`
    assert.equal(
      (
        await call('/api/auth/sign-up/email', {
          method: 'POST',
          body: { name: 'AI verification admin', email: staffEmail, password },
          session: false,
        })
      ).status,
      200,
    )
    await db.execute({
      sql: 'UPDATE user SET email_verified = 1 WHERE email = ?',
      args: [staffEmail],
    })
    const staff = (
      await db.execute({ sql: 'SELECT id FROM user WHERE email = ?', args: [staffEmail] })
    ).rows[0]
    const login = await call('/api/auth/sign-in/email', {
      method: 'POST',
      body: { email: staffEmail, password },
      session: false,
    })
    assert.equal(login.status, 200)
    cookie = login.headers
      .getSetCookie()
      .map((item) => item.split(';')[0])
      .join('; ')
    try {
      await db.execute({
        sql: "INSERT INTO staff_access (user_id, role, active, created_at) VALUES (?, 'support_operator', 1, ?)",
        args: [staff.id, Date.now()],
      })
      assert.equal((await call(endpoint)).status, 403)
      assert.equal((await setEnabled(true)).status, 403)
      await db.execute({
        sql: "UPDATE staff_access SET role = 'super_admin' WHERE user_id = ?",
        args: [staff.id],
      })
      const registry = await call(endpoint)
      assert.equal(registry.status, 200)
      const { models, variants } = await registry.json()
      const productNames = [
        'CasePacket AI Lite',
        'CasePacket AI Core',
        'CasePacket AI Plus',
        'CasePacket AI Pro',
        'CasePacket AI Search',
      ]
      assert.deepEqual(
        models.map(({ displayName }) => displayName),
        productNames,
      )
      assert.ok(variants.length > 0)
      assert.ok(variants.every(({ displayName }) => productNames.includes(displayName)))
      assert.equal((await setEnabled('true')).status, 422)
      assert.equal((await setEnabled(true)).status, 200)
      assert.equal((await (await offer()).json()).enabled, true)
      assert.equal((await offer('', true)).status, 401)
      const modelCatalog = await offer(modelAccessToken, true)
      assert.equal(modelCatalog.status, 200)
      const offerBody = await modelCatalog.json()
      assert.deepEqual(
        offerBody.models.filter((model) => model.download_enabled).map((model) => model.tier),
        ['essential'],
      )
      const publicOffer = await call('/api/ai/model-catalog', { session: false })
      assert.equal(publicOffer.status, 200)
      assert.deepEqual(await publicOffer.json(), offerBody)
      for (const query of ['', '?quantization=q8', '?catalog=published&model_ids=1']) {
        const response = await call(`/api/ai/model-catalog${query}`, { session: false })
        assert.equal(response.status, 200)
        const { models } = await response.json()
        const qwen = models.filter(({ tier }) => tier !== 'search')
        assert.equal(qwen.length, 4)
        assert.ok(qwen.every(({ url }) => /-Q8_0\.gguf$/.test(url)))
      }
      assert.equal((await setEnabled(true)).status, 200)
      assert.equal((await setEnabled(false)).status, 200)
      assert.equal((await (await offer()).json()).enabled, false)
      const audit = await db.execute({
        sql: "SELECT event_type FROM audit_event WHERE actor_user_id = ? AND subject_type = 'ai_model' ORDER BY rowid",
        args: [staff.id],
      })
      assert.deepEqual(
        audit.rows.map((row) => row.event_type),
        ['ai_model.enable_downloads', 'ai_model.disable_downloads'],
      )

      for (const enabled of [true, false]) {
        const update = await call(endpoint, {
          method: 'POST',
          body: { action: 'ocr_recovery_policy', control: 'execution', enabled },
        })
        assert.equal(update.status, 200, await update.clone().text())
        const policy = await call('/api/ai/ocr-recovery-policy', { session: false })
        assert.equal(policy.status, 200)
        assert.equal((await policy.json()).execution_enabled, enabled)
      }
      console.log('PASS super-admin can allow and pause Better scan search')
    } finally {
      cookie = customerCookie
    }
    console.log('PASS super-admin model availability, desktop delivery, staff roles, and audit')
  }

  const ticketPath = `/api/accounts/${personal.id}/tickets`
  const ticket = await call(ticketPath, {
    method: 'POST',
    body: {
      category: 'question',
      subject: 'Synthetic support request',
      body: 'हिन्दी scan fixture',
      submissionKey: randomUUID(),
    },
  })
  assert.equal(ticket.status, 200, await ticket.clone().text())
  const { ticketId } = await ticket.json()
  const reply = await call(`${ticketPath}/${ticketId}/replies`, {
    method: 'POST',
    body: { body: 'Synthetic follow-up', submissionKey: randomUUID() },
  })
  assert.equal(reply.status, 200, await reply.clone().text())
  const organisation = await call('/api/membership/organisations', {
    method: 'POST',
    body: { name: 'Synthetic verification chamber' },
  })
  assert.equal(organisation.status, 200, await organisation.clone().text())
  console.log('PASS customer support and membership writes')

  const webhookSecret = process.env.CASEPACKET_PORTAL_CHECK_WEBHOOK_SECRET
  if (webhookSecret) {
    const body = '{ "event": "fixture.ignored", "text": "हिन्दी" }\n'
    const signature = createHmac('sha256', webhookSecret).update(body).digest('hex')
    const webhook = (value) =>
      fetch(`${origin}/api/webhooks/razorpay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature },
        body: value,
      })
    const exact = await webhook(body)
    assert.equal(exact.status, 200, await exact.clone().text())
    assert.deepEqual(await exact.json(), { received: true })
    assert.equal((await webhook(body.trim())).status, 403)
    console.log('PASS webhook signature covers the original JSON bytes')
  }

  await db.execute({
    sql: "INSERT INTO staff_access (user_id, role, active, created_at) VALUES (?, 'super_admin', 1, ?)",
    args: [user.id, Date.now()],
  })
  const status = await call('/api/internal/desktop-client')
  assert.equal(status.status, 200)
  assert.equal((await status.json()).clientId, clientId)
  const lookup = await call('/api/internal/desktop-client', { method: 'POST' })
  assert.equal(lookup.status, 200)
  assert.equal((await lookup.json()).created, false)
  const staffAttempt = authorization()
  staffAttempt.query.delete('prompt')
  assert.equal((await call(`/api/auth/oauth2/authorize?${staffAttempt.query}`)).status, 403)
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
  console.log('PASS admin status/compatibility lookup and staff desktop sign-in rejection')
} finally {
  db.close()
  for (const directory of testDirectories) await rm(directory, { recursive: true, force: true })
}
