import assert from 'node:assert/strict'
import { createCipheriv, randomBytes } from 'node:crypto'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import {
  admitVaultRecoveryAttempt,
  checkDepartedMemberBackup,
  checkVaultRestore,
  hasRecentVaultSignIn,
  recoverDepartedMemberVaultKey,
  recoverVaultKey,
  saveVaultRecoveryKey,
  workspaceRecoveryIdentity,
} from '../server/utils/vault-recovery.ts'

test('recovery encrypts keys, binds them to vault and membership, and audits release', async (t) => {
  const name = 'CASEPACKET_DESKTOP_VAULT_RECOVERY_ENCRYPTION_KEY'
  const original = process.env[name]
  const encryptionKey = randomBytes(32).toString('hex')
  process.env[name] = encryptionKey
  t.after(() => {
    if (original === undefined) delete process.env[name]
    else process.env[name] = original
  })
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      "INSERT INTO user (id, email, name) VALUES ('advocate', 'user@example.test', 'Advocate'), ('colleague', 'colleague@example.test', 'Colleague')",
      "INSERT INTO customer_account (id, name, account_type, created_at) VALUES ('chamber', 'Chamber', 'organisation', 1)",
      "INSERT INTO account_membership (account_id, user_id, role, created_at) VALUES ('chamber', 'advocate', 'member', 1), ('chamber', 'colleague', 'owner', 1)",
    ],
    'write',
  )
  const identity = { accountId: 'chamber', userId: 'advocate', vaultId: '12'.repeat(32) }
  const otherVault = { ...identity, vaultId: '34'.repeat(32) }
  const recoveryKey = randomBytes(32).toString('hex')
  await saveVaultRecoveryKey(db, identity, recoveryKey)
  await saveVaultRecoveryKey(db, identity, recoveryKey)
  await assert.rejects(saveVaultRecoveryKey(db, identity, 'ac'.repeat(32)), { code: 'CONFLICT' })
  for (let attempt = 0; attempt < 10; attempt++)
    assert.deepEqual(await checkVaultRestore(db, identity), { allowed: true })
  assert.equal((await db.execute('SELECT * FROM request_limit')).rows.length, 0)
  await assert.rejects(checkVaultRestore(db, otherVault), { code: 'NOT_FOUND' })
  await assert.rejects(recoverVaultKey(db, otherVault), { code: 'NOT_FOUND' })
  await assert.rejects(recoverVaultKey(db, { ...identity, userId: 'colleague' }), {
    code: 'NOT_FOUND',
  })
  const records = await db.execute('SELECT ciphertext FROM vault_recovery_key')
  assert.equal(records.rows.length, 1)
  const ciphertext = records.rows[0].ciphertext
  assert.match(ciphertext, /^2\.[A-Za-z0-9_-]{80}$/)
  assert.equal(
    Buffer.from(ciphertext.slice(2), 'base64url').includes(Buffer.from(recoveryKey, 'hex')),
    false,
  )
  await db.execute({
    sql: 'INSERT INTO vault_recovery_key VALUES (?, ?, ?, ?, 1)',
    args: [otherVault.accountId, otherVault.userId, otherVault.vaultId, ciphertext],
  })
  await assert.rejects(recoverVaultKey(db, otherVault), { code: 'DEPENDENCY_UNAVAILABLE' })
  process.env[name] = randomBytes(32).toString('hex')
  await assert.rejects(recoverVaultKey(db, identity), { code: 'DEPENDENCY_UNAVAILABLE' })
  process.env[name] = encryptionKey
  assert.equal(await recoverVaultKey(db, identity), recoveryKey)
  const audit = await db.execute(
    "SELECT actor_user_id, subject_id, event_detail FROM audit_event WHERE event_type = 'vault_recovery.key_released'",
  )
  assert.equal(audit.rows.length, 1)
  assert.equal(audit.rows[0].actor_user_id, identity.userId)
  assert.equal(audit.rows[0].subject_id, identity.vaultId)
  assert.equal(audit.rows[0].event_detail, '{}')

  const nonce = randomBytes(12)
  const legacyCipher = createCipheriv('aes-256-gcm', Buffer.from(encryptionKey, 'hex'), nonce)
  legacyCipher.setAAD(
    Buffer.from(
      JSON.stringify(['matterdraft-vault-recovery-v1', 'chamber', 'advocate', identity.vaultId]),
    ),
  )
  const encrypted = Buffer.concat([legacyCipher.update(recoveryKey, 'hex'), legacyCipher.final()])
  const legacyCiphertext = Buffer.concat([nonce, legacyCipher.getAuthTag(), encrypted]).toString(
    'base64url',
  )
  for (const prefix of ['', '2.', '3.']) {
    await db.execute({
      sql: 'UPDATE vault_recovery_key SET ciphertext = ? WHERE vault_id = ?',
      args: [prefix + legacyCiphertext, identity.vaultId],
    })
    await assert.rejects(recoverVaultKey(db, identity), { code: 'DEPENDENCY_UNAVAILABLE' })
    await assert.rejects(saveVaultRecoveryKey(db, identity, recoveryKey), {
      code: 'DEPENDENCY_UNAVAILABLE',
    })
  }
  await db.execute("DELETE FROM account_membership WHERE user_id = 'advocate'")
  await assert.rejects(checkVaultRestore(db, identity), { code: 'NOT_FOUND' })
  await assert.rejects(recoverVaultKey(db, identity), { code: 'NOT_FOUND' })
  await assert.rejects(saveVaultRecoveryKey(db, identity, recoveryKey), { code: 'ACCESS_DENIED' })

  for (let attempt = 0; attempt < 8; attempt++) await admitVaultRecoveryAttempt(db, 'advocate')
  await assert.rejects(admitVaultRecoveryAttempt(db, 'advocate'), { code: 'RATE_LIMITED' })
  await admitVaultRecoveryAttempt(db, 'colleague')
  await db.execute(
    "UPDATE request_limit SET window_start = 0 WHERE scope = 'vault_recovery' AND user_id = 'advocate'",
  )
  await admitVaultRecoveryAttempt(db, 'advocate')
})

test('backup restore requires a recent browser sign-in', () => {
  const now = Date.now()
  assert.equal(hasRecentVaultSignIn(now - 1000, now), true)
  assert.equal(hasRecentVaultSignIn(now - 5 * 60 * 1000, now), false)
  assert.equal(hasRecentVaultSignIn(now + 1000, now), false)
  assert.equal(hasRecentVaultSignIn(undefined, now), false)
})

test('firm backups survive member and login removal and are released only to the owner', async (t) => {
  const name = 'CASEPACKET_DESKTOP_VAULT_RECOVERY_ENCRYPTION_KEY'
  const original = process.env[name]
  process.env[name] = randomBytes(32).toString('hex')
  t.after(() => {
    if (original === undefined) delete process.env[name]
    else process.env[name] = original
  })
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.execute('PRAGMA foreign_keys = ON')
  for (const id of ['former', 'owner', 'admin', 'billing_manager', 'member', 'outsider']) {
    await db.execute({
      sql: 'INSERT INTO user (id, email, name) VALUES (?, ?, ?)',
      args: [id, id + '@example.test', id],
    })
  }
  await db.execute(
    "INSERT INTO customer_account (id, name, account_type, created_at) VALUES ('firm', 'Firm', 'organisation', 1)",
  )
  for (const id of ['former', 'owner', 'admin', 'billing_manager', 'member']) {
    await db.execute({
      sql: "INSERT INTO account_membership (account_id, user_id, role, created_at) VALUES ('firm', ?, ?, 1)",
      args: [id, id === 'former' ? 'member' : id],
    })
  }
  const identity = { accountId: 'firm', userId: 'former', vaultId: 'ef'.repeat(32) }
  const recoveryKey = randomBytes(32).toString('hex')
  await saveVaultRecoveryKey(db, identity, recoveryKey)
  const privateIdentity = workspaceRecoveryIdentity(identity)
  const privateKey = randomBytes(32).toString('hex')
  await saveVaultRecoveryKey(db, privateIdentity, privateKey)
  assert.deepEqual(await checkVaultRestore(db, privateIdentity), { allowed: true })
  await assert.rejects(checkDepartedMemberBackup(db, identity, 'owner'), { code: 'ACCESS_DENIED' })
  await assert.rejects(recoverDepartedMemberVaultKey(db, identity, 'owner'), {
    code: 'ACCESS_DENIED',
  })

  await db.execute(
    "DELETE FROM account_membership WHERE account_id = 'firm' AND user_id = 'former'",
  )
  await assert.rejects(recoverVaultKey(db, identity), { code: 'NOT_FOUND' })
  await checkDepartedMemberBackup(db, identity, 'owner')
  await assert.rejects(checkVaultRestore(db, privateIdentity), { code: 'NOT_FOUND' })
  await assert.rejects(recoverVaultKey(db, privateIdentity), { code: 'NOT_FOUND' })
  await assert.rejects(checkDepartedMemberBackup(db, privateIdentity, 'owner'), {
    code: 'ACCESS_DENIED',
  })
  await assert.rejects(recoverDepartedMemberVaultKey(db, privateIdentity, 'owner'), {
    code: 'ACCESS_DENIED',
  })
  await db.execute("DELETE FROM user WHERE id = 'former'")
  const retained = await db.execute(
    "SELECT user_id FROM vault_recovery_key WHERE account_id = 'firm'",
  )
  assert.deepEqual(
    retained.rows.map((row) => row.user_id),
    ['former', 'former'],
  )

  for (const denied of ['admin', 'billing_manager', 'member', 'outsider']) {
    await assert.rejects(checkDepartedMemberBackup(db, identity, denied), { code: 'ACCESS_DENIED' })
    await assert.rejects(recoverDepartedMemberVaultKey(db, identity, denied), {
      code: 'ACCESS_DENIED',
    })
  }
  await assert.rejects(
    recoverDepartedMemberVaultKey(db, { ...identity, vaultId: '99'.repeat(32) }, 'owner'),
    {
      code: 'ACCESS_DENIED',
    },
  )
  assert.equal(
    (
      await db.execute(
        "SELECT id FROM audit_event WHERE account_id = 'firm' AND event_type='vault_recovery.member_key_released'",
      )
    ).rows.length,
    0,
  )
  assert.equal(await recoverDepartedMemberVaultKey(db, identity, 'owner'), recoveryKey)
  const audit = await db.execute(
    "SELECT event_type, actor_user_id, subject_type, subject_id FROM audit_event WHERE account_id = 'firm' AND event_type='vault_recovery.member_key_released'",
  )
  assert.deepEqual(
    { ...audit.rows[0] },
    {
      event_type: 'vault_recovery.member_key_released',
      actor_user_id: 'owner',
      subject_type: 'user',
      subject_id: 'former',
    },
  )
  assert.equal(audit.rows.length, 1)
  await db.execute("DELETE FROM customer_account WHERE id = 'firm'")
  assert.equal((await db.execute('SELECT * FROM vault_recovery_key')).rows.length, 0)
})
