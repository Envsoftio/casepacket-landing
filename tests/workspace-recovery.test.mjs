import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { pathToFileURL } from 'node:url'
// Run from casepacket_nuxt. Exercise the production handler body and helpers, with fake OAuth, H3 transport and a fresh in-memory DB.
import test from 'node:test'
test('workspace and matter recovery require separate credentials and recheck live authority after reauthentication', async (t) => {
  const local = (path) => import(pathToFileURL(process.cwd() + '/' + path))
  const service = await local('server/utils/vault-recovery.ts')

  const code = readFileSync('server/api/desktop/vault-recovery.post.ts', 'utf8')
  const client = createClient({ url: 'file::memory:' })
  const env = 'CASEPACKET_DESKTOP_VAULT_RECOVERY_ENCRYPTION_KEY'
  const previous = process.env[env]
  t.after(() => {
    client.close()
    if (previous === undefined) delete process.env[env]
    else process.env[env] = previous
  })
  process.env[env] = randomBytes(32).toString('hex')
  await migrate(drizzle(client), { migrationsFolder: './drizzle' })
  const profile = {
    sub: 'test',
    casepacket_authenticated_at: Date.now(),
    casepacket_accounts: [{ id: 'account' }],
  }
  const mocks = {
    auth: { api: { oauth2UserInfo: async () => profile } },
    client,
    readJsonBytes: async (e) => Buffer.from(JSON.stringify(e.body)),
  }
  const dependencies = {
    ...mocks,
    ...service,
    ...(await local('server/utils/application-error.ts')),
  }
  // applicationRoute uses these Nuxt auto-imports in its own module scope.
  const transport = {
    defineEventHandler: (f) => f,
    setHeader: () => {},
    getHeader: () => 'Bearer fixture',
    setResponseStatus: (e, s) => (e.status = s),
  }
  for (const [name, mock] of Object.entries(transport)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
    globalThis[name] = mock
  }
  const handler = Function(
    ...Object.keys(dependencies),
    stripTypeScriptTypes(code.slice(code.indexOf('export default'))).replace(
      'export default',
      'return',
    ),
  )(...Object.values(dependencies))
  await client.batch(
    [
      "INSERT INTO user (id,email,name) VALUES ('test','test@example.test','Test')",
      "INSERT INTO customer_account(id,name,account_type,created_at) VALUES ('account','Test','organisation',1)",
      "INSERT INTO account_membership(account_id,user_id,role,created_at) VALUES ('account','test','owner',1)",
    ],
    'write',
  )
  const body = { accountId: 'account', vaultId: '12'.repeat(32) }
  const secret = randomBytes(32).toString('hex')
  const request = async (action, status, extra = {}) => {
    const event = { body: { ...body, action, ...extra }, status: 200 }
    const response = await handler(event)
    assert.equal(event.status, status)
    return response
  }
  const privateKey = randomBytes(32).toString('hex')
  await request('save', 200, { recoveryKey: secret })
  await request('save_workspace', 200, { recoveryKey: privateKey })

  await request('save_workspace', 200, { recoveryKey: privateKey })
  await request('save_workspace', 409, { recoveryKey: randomBytes(32).toString('hex') })
  await request('save', 409, { recoveryKey: privateKey })
  await request('check_workspace', 403, { accountId: 'other' })
  await request('save_workspace', 422, { memberUserId: 'test', recoveryKey: privateKey })
  assert.equal((await request('recover_workspace', 200)).recoveryKey, privateKey)
  await request('recover_workspace', 422, { memberUserId: 'former' })
  await request('check_workspace', 422, { password: 'unused' })
  await request('check_departed', 422, {
    memberUserId: 'former',
    vaultId: 'workspace:' + body.vaultId,
  })
  const first = await request('recover', 200)
  assert(first.recoveryKey === secret)
  assert.deepEqual(await request('check_restore', 200), { allowed: true })
  const attempts = async () =>
    Number((await client.execute('SELECT sum(request_count) AS n FROM request_limit')).rows[0].n)
  assert.equal(await attempts(), 2)
  assert.deepEqual(await request('check_workspace', 200), { allowed: true })
  profile.casepacket_authenticated_at = Date.now() - 301000
  assert.deepEqual(await request('check_restore', 428), { signInRequired: true })
  await request('check_workspace', 428)
  const commit = { creatorUserId: 'test' }
  assert.deepEqual(await request('check_workspace_commit', 200, commit), { allowed: true })
  await request('check_workspace_commit', 403, { creatorUserId: 'other' })
  await request('check_workspace_commit', 404, { ...commit, vaultId: '13'.repeat(32) })
  await request('check_workspace_commit', 422, { ...commit, recoveryKey: privateKey })
  await request('check_workspace_commit', 422, { ...commit, password: 'bad' })
  profile.casepacket_authenticated_at = Date.now()
  assert.deepEqual(await request('check_workspace', 200), { allowed: true })
  await request('check_restore', 200)
  assert.equal(await attempts(), 2)
  await request('check_workspace', 404, { vaultId: '13'.repeat(32) })
  await request('check_restore', 404, { vaultId: '13'.repeat(32) })
  await client.batch(
    [
      "INSERT INTO user (id,email,name) VALUES ('member','member@example.test','Member')",
      "INSERT INTO account_membership(account_id,user_id,role,created_at) VALUES ('account','member','member',1)",
    ],
    'write',
  )
  profile.sub = 'member'
  await request('check_workspace', 404)
  await request('save_workspace', 200, { recoveryKey: secret })
  assert.equal((await request('recover_workspace', 200)).recoveryKey, secret)
  await request('check_workspace_commit', 403, commit)
  profile.sub = 'test'
  assert.equal((await request('recover_workspace', 200)).recoveryKey, privateKey)
  await client.execute("DELETE FROM account_membership WHERE user_id='test'")
  await request('check_workspace_commit', 404, commit)
  await request('check_restore', 404)
  await request('check_workspace', 404)
  await request('save_workspace', 403, { recoveryKey: privateKey })
  assert.equal(await attempts(), 4)
  assert.equal(
    Number(
      (
        await client.execute(
          "SELECT count(*) AS n FROM audit_event WHERE event_type='vault_recovery.key_released'",
        )
      ).rows[0].n,
    ),
    4,
  )
})
