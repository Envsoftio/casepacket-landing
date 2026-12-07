import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { canUseOrganisationAsPersonal, ensureInitialAccount } from '../lib/customer-accounts.ts'
import { reserveDownloadLinkEmail } from '../lib/download-link-email.ts'
import { signupDetails } from '../lib/signup-details.ts'
import { reserveVerificationEmail } from '../lib/verification-email.ts'

test('signup details are validated and normalised together', () => {
  const firm = {
    signupAccountType: 'organisation',
    signupOrganisationName: '  Rao Chambers ',
    signupTeamSize: '11+',
    contactMobile: '9876543210',
  }
  assert.deepEqual(signupDetails(firm), {
    ...firm,
    signupOrganisationName: 'Rao Chambers',
    contactMobile: '+919876543210',
  })
  for (const body of [
    { ...firm, signupAccountType: 'staff' },
    { ...firm, signupAccountType: 'personal' },
    { ...firm, signupOrganisationName: 'a' },
    { ...firm, signupOrganisationName: 'a'.repeat(101) },
    { ...firm, signupTeamSize: undefined },
    { ...firm, signupTeamSize: '1' },
    { ...firm, contactMobile: '1234567890' },
    { ...firm, contactMobile: 9876543210 },
    { signupTeamSize: '2-3' },
  ]) {
    assert.throws(() => signupDetails(body))
  }
  assert.equal(signupDetails({ contactMobile: '+442079460018' }).contactMobile, '+442079460018')
})

test('initial workspace creation is idempotent across two clients and respects pending invitations', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'casepacket-signup-'))
  const url = `file:${join(directory, 'portal.db')}`
  const db = createClient({ url })
  const second = createClient({ url })
  t.after(() => {
    second.close()
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })

  for (const [id, type] of [
    ['firm', 'organisation'],
    ['solo', 'personal'],
    ['invited', null],
    ['legacy', null],
    ['staff', 'organisation'],
  ]) {
    await db.execute({
      sql: 'INSERT INTO user (id, name, email, signup_account_type, signup_organisation_name) VALUES (?, ?, ?, ?, ?)',
      args: [id, id, `${id}@example.test`, type, type === 'organisation' ? 'Rao Chambers' : null],
    })
  }
  const start = (id, database = db) =>
    ensureInitialAccount({ id, name: id, email: `${id}@example.test` }, database)
  await db.execute(
    "INSERT INTO staff_access (user_id, role, created_at) VALUES ('staff', 'super_admin', 0)",
  )
  await Promise.all([start('firm'), start('firm', second)])
  const accounts = await db.execute('SELECT id, name, account_type FROM customer_account')
  assert.equal(accounts.rows.length, 1)
  const firmId = accounts.rows[0].id
  assert.deepEqual(accounts.rows[0], {
    id: firmId,
    name: 'Rao Chambers',
    account_type: 'organisation',
  })
  assert.deepEqual(
    (await db.execute('SELECT account_id, user_id, role FROM account_membership')).rows,
    [{ account_id: firmId, user_id: 'firm', role: 'owner' }],
  )
  assert.equal(
    (
      await db.execute(
        "SELECT COUNT(*) AS n FROM audit_event WHERE event_type = 'organisation.created'",
      )
    ).rows[0].n,
    1,
  )
  assert.equal(await canUseOrganisationAsPersonal(db, firmId, 'firm'), true)
  await db.execute({
    sql: `INSERT INTO organisation_invitation (id, account_id, invitee_email, invited_role,
      invitation_type, token_hash, invitation_status, invited_by_user_id, created_at, expires_at)
      VALUES ('pending', ?, 'invited@example.test', 'member', 'member', 'fixture', 'pending', 'firm', 0, ?)`,
    args: [firmId, Date.now() + 60_000],
  })
  assert.equal(await canUseOrganisationAsPersonal(db, firmId, 'firm'), false)
  await start('invited')
  await start('staff')
  await start('solo')
  await start('legacy')
  const owners = await db.execute(
    "SELECT personal_owner_user_id FROM customer_account WHERE account_type = 'personal' ORDER BY 1",
  )
  assert.deepEqual(
    owners.rows.map((row) => row.personal_owner_user_id),
    ['legacy', 'solo'],
  )
  await db.execute({ sql: 'DELETE FROM customer_account WHERE id = ?', args: [firmId] })
  await start('firm')
  assert.equal(
    (
      await db.execute(
        "SELECT COUNT(*) AS n FROM customer_account WHERE account_type = 'organisation'",
      )
    ).rows[0].n,
    0,
  )
})

test('verification email cooldown is shared across clients and excludes verified and unknown accounts', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'casepacket-verification-'))
  const url = `file:${join(directory, 'portal.db')}`
  const db = createClient({ url })
  const other = createClient({ url })
  t.after(() => {
    other.close()
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.execute(`INSERT INTO user (id, name, email, email_verified)
    VALUES ('waiting', 'Waiting', 'waiting@example.test', 0), ('confirmed', 'Confirmed', 'confirmed@example.test', 1)`)

  const sentAt = 100_000
  const attempts = await Promise.all([
    reserveVerificationEmail(db, 'waiting@example.test', sentAt),
    reserveVerificationEmail(other, 'waiting@example.test', sentAt),
  ])
  assert.equal(attempts.filter(Boolean).length, 1)
  assert.equal(
    await reserveVerificationEmail(other, 'waiting@example.test', sentAt + 59_999),
    false,
  )
  assert.equal(await reserveVerificationEmail(other, 'waiting@example.test', sentAt + 60_000), true)
  assert.equal(await reserveVerificationEmail(db, 'confirmed@example.test', sentAt), false)
  assert.equal(await reserveVerificationEmail(db, 'missing@example.test', sentAt), false)
})

test('invitation previews distinguish pending, expired, revoked and unknown links', async (t) => {
  const { invitationPreview, invitationTokenHash } = await import('../lib/invitation-preview.ts')
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      "INSERT INTO user (id, name, email) VALUES ('owner','Inviter','owner@example.test')",
      "INSERT INTO customer_account (id, account_type, name, created_at) VALUES ('firm','organisation','Test Chambers',0)",
    ],
    'write',
  )
  const now = 500
  for (const [index, status, expiry] of [
    ['p', 'pending', 1000],
    ['e', 'pending', now],
    ['r', 'revoked', 1000],
  ]) {
    const token = index.repeat(43)
    await db.execute({
      sql: `INSERT INTO organisation_invitation (id, account_id, invitee_email, invited_role, invitation_type,
        token_hash, invitation_status, invited_by_user_id, created_at, expires_at)
        VALUES (?, 'firm', 'invitee@example.test', 'member', 'member', ?, ?, 'owner', 0, ?)`,
      args: [index, invitationTokenHash(token), status, expiry],
    })
    assert.deepEqual(await invitationPreview(db, token, now), {
      firmName: 'Test Chambers',
      inviterName: 'Inviter',
      email: 'invitee@example.test',
      type: 'member',
      status: index === 'e' ? 'expired' : status,
    })
  }
  assert.equal(await invitationPreview(db, 'unknown'.padEnd(43, '_'), now), null)
  assert.equal(await invitationPreview(db, 'invalid', now), null)
})

test('download link emails allow three requests per recipient on each UTC day', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'casepacket-download-link-'))
  const url = `file:${join(directory, 'portal.db')}`
  const db = createClient({ url })
  const second = createClient({ url })
  t.after(() => {
    second.close()
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.execute(
    "INSERT INTO user (id, name, email) VALUES ('u','User','u@example.test'),('v','Other','v@example.test')",
  )
  const day = 86_400_000
  const attempts = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      reserveDownloadLinkEmail(index % 2 ? db : second, 'u', day - 1),
    ),
  )
  assert.equal(attempts.filter(Boolean).length, 3)
  assert.equal(await reserveDownloadLinkEmail(second, 'v', day - 1), true)
  assert.equal(await reserveDownloadLinkEmail(db, 'u', day), true)
})
