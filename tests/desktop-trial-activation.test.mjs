import assert from 'node:assert/strict'
import { generateKeyPairSync, verify } from 'node:crypto'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { activateDesktopTrial } from '../server/utils/desktop-trial-activation.ts'
import { listDesktopTrialWorkspaces, trialDuration } from '../server/utils/licence-trials.ts'

test('legacy personal activation preserves existing expiries and cannot activate a firm', async (t) => {
  const signing = generateKeyPairSync('ed25519')
  const env = {
    CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY_ID: 'CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY',
    CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY: signing.privateKey.export({
      format: 'pem',
      type: 'pkcs8',
    }),
    CASEPACKET_LICENCE_TRIALS_ENABLED: '',
  }
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key]
    t.after(() =>
      previous === undefined ? delete process.env[key] : (process.env[key] = previous),
    )
    process.env[key] = value
  }
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      "INSERT INTO user (id, email, name) VALUES ('owner', 'owner@example.test', 'Owner'), ('legacy-owner', 'legacy@example.test', 'Legacy owner'), ('member', 'member@example.test', 'Member')",
      "INSERT INTO customer_account (id, name, account_type, created_at) VALUES ('new', 'New', 'personal', 1), ('existing', 'Existing', 'personal', 1), ('second', 'Second', 'personal', 1), ('firm', 'Firm', 'organisation', 1)",
      "INSERT INTO account_membership (account_id, user_id, role, created_at) VALUES ('new', 'owner', 'owner', 1), ('existing', 'owner', 'owner', 1), ('existing', 'legacy-owner', 'owner', 1), ('second', 'owner', 'owner', 1), ('new', 'member', 'member', 1), ('firm', 'owner', 'owner', 1)",
    ],
    'write',
  )
  const earlierExpiry = Date.now() + trialDuration / 2
  await db.execute({
    sql: "INSERT INTO licence_trial (account_id, started_by_user_id, started_at, expires_at) VALUES ('existing', 'legacy-owner', ?, ?)",
    args: [earlierExpiry - trialDuration, earlierExpiry],
  })
  const retiredTables = await db.execute(
    "SELECT name FROM sqlite_schema WHERE name IN ('trial_installation', 'trial_challenge')",
  )
  assert.deepEqual(retiredTables.rows, [])
  const activate = (account) => activateDesktopTrial(db, account, 'owner')

  await assert.rejects(activateDesktopTrial(db, 'new', 'member'), {
    code: 'ACCESS_DENIED',
  })
  await assert.rejects(activate('firm'), { code: 'ACCESS_DENIED' })
  assert.equal((await listDesktopTrialWorkspaces(db, 'owner')).workspaces.new.canStart, true)
  const active = await activate('new')
  assert.equal(active.status, 'active')
  assert.equal(active.expiresAt - active.serverTime, trialDuration)
  for (const activation of [active, await activate('new')]) {
    assert.equal(activation.status, 'active')
    assert.equal(activation.expiresAt, active.expiresAt)
    const [header, payload, signature] = activation.grant.split('.')
    assert.ok(
      verify(
        null,
        Buffer.from(`${header}.${payload}`),
        signing.publicKey,
        Buffer.from(signature, 'base64url'),
      ),
    )
    assert.equal(JSON.parse(Buffer.from(header, 'base64url')).typ, 'casepacket-trial+jwt')
    const claims = JSON.parse(Buffer.from(payload, 'base64url'))
    assert.equal(claims.iss, 'casepacket-licensing')
    assert.equal(claims.aud, 'casepacket-desktop')
    assert.equal(claims.version, 3)
    assert.equal(claims.accountId, 'new')
    assert.equal(claims.sub, 'owner')
    assert.equal(claims.installationKey, undefined)
    assert.equal(claims.expiresAt, active.expiresAt)
  }
  const usage = await listDesktopTrialWorkspaces(db, 'owner')
  assert.equal(usage.workspaces.second.canStart, false)
  assert.equal(usage.workspaces.new.expiresAt, active.expiresAt)
  assert.equal(usage.workspaces.existing.expiresAt, earlierExpiry)
  assert.equal(usage.workspaces.firm.canStart, true)
  assert.equal((await activate('second')).status, 'trial_ended')
  const activateExisting = () => activateDesktopTrial(db, 'existing', 'legacy-owner')
  assert.equal((await activate('existing')).expiresAt, earlierExpiry)
  assert.equal((await activateExisting()).expiresAt, earlierExpiry)
  await db.execute(
    "UPDATE licence_trial SET expires_at = started_at + 1 WHERE account_id = 'existing'",
  )
  assert.equal((await activate('existing')).status, 'trial_ended')
  assert.equal((await activateExisting()).status, 'trial_ended')
})
