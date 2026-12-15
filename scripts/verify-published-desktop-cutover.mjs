// Use the same disposable database and loopback origin for both portal versions.
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID, verify } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createClient } from '@libsql/client'
import { hashPassword } from 'better-auth/crypto'

const [stage, origin, database, fixturePath, keyPath, stableTag, nativeFixturePath] =
  process.argv.slice(2)
assert.ok(['before', 'after'].includes(stage), 'Specify before or after')
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
assert.match(database, /^file:\/private\/tmp\/.+\.db$/)
assert.match(fixturePath, /^\/private\/tmp\/.+\.json$/)
if (nativeFixturePath) {
  assert.equal(stage, 'after')
  assert.match(nativeFixturePath, /^\/private\/tmp\/.+\.json$/)
}
const publicKey = await readFile(keyPath, 'utf8')
const db = createClient({ url: database })
const previousClientId = 'matterdraft-studio-desktop'
const current = { id: 'casepacket-desktop', callback: 'legal.casepacket.studio:/oauth/callback' }
let cookie

function request(path, { body, form, token } = {}) {
  return fetch(origin + path, {
    method: body || form ? 'POST' : 'GET',
    redirect: 'manual',
    headers: {
      Accept: 'application/json',
      Origin: origin,
      ...(cookie && { Cookie: cookie }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : form ? new URLSearchParams(form) : undefined,
  })
}

function authorization(client, verifier = randomBytes(32).toString('base64url')) {
  return new URLSearchParams({
    client_id: client.id,
    redirect_uri: client.callback,
    response_type: 'code',
    scope: 'openid profile email offline_access',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state: randomUUID(),
    prompt: 'consent',
  })
}

async function authorizationCode(client) {
  const verifier = randomBytes(32).toString('base64url')
  const query = authorization(client, verifier)
  const auth = await request(`/api/auth/oauth2/authorize?${query}`)
  assert.equal(auth.status, 200)
  const continuation = new URL((await auth.json()).url, origin)
  assert.equal(continuation.origin, origin)
  assert.equal(continuation.pathname, '/consent')
  const consent = await request('/api/auth/oauth2/consent', {
    body: { accept: true, oauth_query: continuation.search.slice(1) },
  })
  assert.equal(consent.status, 200)
  const callback = new URL((await consent.json()).url)
  assert.equal(callback.protocol + callback.pathname, client.callback)
  assert.equal(callback.searchParams.get('state'), query.get('state'))
  assert.ok(callback.searchParams.get('code'))
  return { callback, verifier }
}

async function mint(client) {
  const { callback, verifier } = await authorizationCode(client)
  const exchange = await request('/api/auth/oauth2/token', {
    form: {
      grant_type: 'authorization_code',
      client_id: client.id,
      redirect_uri: client.callback,
      code: callback.searchParams.get('code'),
      code_verifier: verifier,
    },
  })
  assert.equal(exchange.status, 200)
  const tokens = await exchange.json()
  assert.ok(tokens.access_token && tokens.refresh_token)
  const info = await request('/api/auth/oauth2/userinfo', { token: tokens.access_token })
  assert.equal(info.status, 200)
  return { tokens, profile: await info.json() }
}

async function trial(token, accountId, version) {
  const response = await request('/api/desktop/trial', {
    token,
    body: { action: 'activate', accountId },
  })
  assert.equal(response.status, 200)
  const grant = await response.json()
  assert.equal(grant.status, 'active')
  const [header, payload, signature] = grant.grant.split('.')
  assert.equal(JSON.parse(Buffer.from(payload, 'base64url')).version, version)
  assert.ok(
    verify(
      null,
      Buffer.from(`${header}.${payload}`),
      publicKey,
      Buffer.from(signature, 'base64url'),
    ),
  )
  return grant
}

async function verifyManualDownload(accountId) {
  assert.match(stableTag, /^v\d+\.\d+\.\d+$/)
  const path = `/api/accounts/${encodeURIComponent(accountId)}/download`
  const catalog = await request(path)
  assert.equal(catalog.status, 200)
  const { installers } = await catalog.json()
  const tested = installers.filter(({ releaseTag }) => releaseTag === stableTag)
  assert.ok(tested.some(({ platform }) => platform === 'macos-arm64'))
  for (const { platform, releaseTag, unsigned, version, extension } of tested) {
    assert.equal(unsigned, false)
    const issued = await request(path, {
      body: {
        platform,
        releaseTag,
        version,
        ...(platform === 'linux-x64' && { format: extension }),
      },
    })
    assert.equal(issued.status, 200)
    const transfer = await request((await issued.json()).url)
    assert.ok([200, 302].includes(transfer.status))
    if (transfer.status === 302) {
      const location = new URL(transfer.headers.get('location'))
      assert.equal(location.origin, 'https://release-assets.githubusercontent.com')
      assert.ok(location.pathname.includes(stableTag))
    } else {
      assert.ok((await transfer.arrayBuffer()).byteLength > 0)
    }
  }
}

try {
  const fixture = stage === 'after' ? JSON.parse(await readFile(fixturePath, 'utf8')) : null
  const email = fixture?.offline.email ?? `upgrade-${randomUUID()}@example.test`
  const password = fixture?.password ?? `Disposable-${randomUUID()}!`
  const subject = fixture?.offline.subject ?? randomUUID()
  if (!fixture) {
    await db.batch([
      {
        sql: `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
          VALUES (?, 'Disposable upgrade', ?, 1, ?, ?)`,
        args: [subject, email, Date.now(), Date.now()],
      },
      {
        sql: `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
          VALUES (?, ?, 'credential', ?, ?, ?, ?)`,
        args: [
          randomUUID(),
          subject,
          subject,
          await hashPassword(password),
          Date.now(),
          Date.now(),
        ],
      },
    ])
  }
  const login = await request('/api/auth/sign-in/email', { body: { email, password } })
  assert.equal(login.status, 200)
  cookie = login.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
  assert.ok(cookie)

  if (!fixture) {
    const {
      rows: [registration],
    } = await db.execute({
      sql: 'SELECT redirect_uris FROM oauth_client WHERE client_id = ? AND disabled = 0',
      args: [previousClientId],
    })
    assert.ok(registration, 'The baseline portal must have the published desktop client enabled')
    const callbacks = JSON.parse(registration.redirect_uris)
    assert.ok(Array.isArray(callbacks) && callbacks.length === 1)
    const [previousCallback] = callbacks
    assert.notEqual(previousCallback, current.callback)
    const { tokens, profile } = await mint({ id: previousClientId, callback: previousCallback })
    assert.equal(profile.sub, subject)
    const workspace = profile.matterdraft_accounts[0]
    const grant = await trial(tokens.access_token, workspace.id, 2)
    await writeFile(
      fixturePath,
      JSON.stringify({
        previousCallback,
        refresh: tokens.refresh_token,
        password,
        grant: grant.grant,
        offline: {
          subject,
          email,
          workspace,
          name: profile.name,
          trialExpiry: grant.expiresAt,
          lastVerifiedTime: grant.serverTime,
        },
      }),
      { mode: 0o600, flag: 'wx' },
    )
    console.log(
      'Published client callback, workspace claims and signed v2 trial verified before retirement.',
    )
  } else {
    const previous = { id: previousClientId, callback: fixture.previousCallback }
    const authorize = await request(`/api/auth/oauth2/authorize?${authorization(previous)}`)
    const rejected = new URL((await authorize.json()).url, origin)
    assert.equal(rejected.searchParams.get('error'), 'client_disabled')
    const invalidRedirect = await request(
      `/api/auth/oauth2/authorize?${authorization({ ...current, callback: previous.callback })}`,
    )
    const redirectError = new URL((await invalidRedirect.json()).url, origin)
    assert.equal(redirectError.origin, origin)
    assert.equal(redirectError.searchParams.get('error'), 'invalid_redirect')
    const refresh = await request('/api/auth/oauth2/token', {
      form: { grant_type: 'refresh_token', client_id: previous.id, refresh_token: fixture.refresh },
    })
    assert.equal(refresh.status, 400)
    assert.equal((await refresh.json()).error, 'invalid_client')
    const { tokens, profile } = await mint(current)
    assert.equal(profile.sub, subject)
    assert.ok(!Object.hasOwn(profile, 'matterdraft_accounts'))
    const accountId = fixture.offline.workspace.id
    assert.ok(profile.casepacket_accounts.some(({ id }) => id === accountId))
    assert.equal(
      (await trial(tokens.access_token, accountId, 3)).expiresAt,
      fixture.offline.trialExpiry,
    )
    await verifyManualDownload(accountId)
    const grantRows = await db.execute({
      sql: 'SELECT user_id FROM oauth_refresh_token WHERE client_id = ?',
      args: [previous.id],
    })
    assert.ok(grantRows.rows.some(({ user_id }) => user_id === subject))
    assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
    if (nativeFixturePath) {
      const { callback, verifier } = await authorizationCode(current)
      await writeFile(
        nativeFixturePath,
        JSON.stringify({
          origin,
          callback: callback.href,
          verifier,
          expected: { offline: fixture.offline },
        }),
        { mode: 0o600, flag: 'wx' },
      )
    }
    console.log(
      'Retired OAuth rejected. CasePacket reopened the same account and trial, and all four stable download routes were exercised.',
    )
  }
} finally {
  db.close()
}
