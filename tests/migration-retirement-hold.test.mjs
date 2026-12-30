import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { cp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { allowAuthRequest } from '../lib/account-auth-limits.ts'
import { expireAiReports, reportingRetention } from '../lib/ai-reporting-retention.ts'
import { reserveDownloadLinkEmail } from '../lib/download-link-email.ts'
import { listFirmTrialParticipants } from '../server/utils/licence-trials.ts'
import { readOcrRecoveryPolicy } from '../server/utils/ocr-recovery-policy.ts'
import { admitVaultRecoveryAttempt } from '../server/utils/vault-recovery.ts'
import { fileDatabase } from './file-database.mjs'

const project = fileURLToPath(new URL('../', import.meta.url))
const flag = '--allow-disposable-oauth-retirement'

function runMigration(url, args = [], nodeEnv = 'test') {
  return spawnSync(process.execPath, ['scripts/migrate-database.mjs', ...args], {
    cwd: project,
    env: { ...process.env, TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: '', NODE_ENV: nodeEnv },
    encoding: 'utf8',
  })
}

test('migration command holds pending OAuth retirement and permits only a disposable rehearsal', async (t) => {
  const { directory, url, open } = fileDatabase(t, 'oauth-hold-')
  const staged = join(directory, 'pre-cutover')
  await cp(join(project, 'drizzle'), staged, { recursive: true })
  const journalPath = join(staged, 'meta', '_journal.json')
  const journal = JSON.parse(await readFile(journalPath, 'utf8'))
  journal.entries = journal.entries.filter((entry) => entry.idx <= 35)
  await writeFile(journalPath, JSON.stringify(journal))

  const db = open()
  await migrate(drizzle(db), { migrationsFolder: staged })
  const oauthState = async () =>
    (await db.execute('SELECT client_id, disabled, redirect_uris FROM oauth_client ORDER BY id'))
      .rows
  const history = async () =>
    (await db.execute('SELECT hash, created_at FROM __drizzle_migrations ORDER BY id')).rows

  const before = await oauthState()
  const journalBefore = await history()
  assert.equal(before[0].disabled, 0)
  const held = runMigration(url, [], 'production')
  assert.equal(held.status, 1, held.stdout)
  assert.match(held.stderr, /retirement is on hold/)
  assert.deepEqual(await oauthState(), before)
  assert.deepEqual(await history(), journalBefore)

  for (const denied of [
    runMigration(url, [flag], 'production'),
    runMigration('https://127.0.0.1:9', [flag]),
  ]) {
    assert.equal(denied.status, 1)
    assert.match(denied.stderr, /explicit file: database outside production/)
  }
  const rehearsal = runMigration(url, [flag])
  assert.equal(rehearsal.status, 0, rehearsal.stderr)
  const retired = await oauthState()
  assert.equal(
    retired.find(({ client_id }) => client_id === 'matterdraft-studio-desktop').disabled,
    1,
  )
  const journalAfter = await history()
  assert.ok(journalAfter.length > journalBefore.length)
  const permitted = runMigration(url, [], 'production')
  assert.equal(permitted.status, 0, permitted.stderr)
  assert.deepEqual(await oauthState(), retired)
  assert.deepEqual(await history(), journalAfter)
})

test('portal consolidation preserves live state and refuses to discard retired billing rows', async (t) => {
  const { directory, open } = fileDatabase(t, 'portal-consolidation-')
  const migrationsFolder = join(project, 'drizzle')
  const staged = join(directory, 'before-consolidation')
  await cp(migrationsFolder, staged, { recursive: true })
  const journalPath = join(staged, 'meta', '_journal.json')
  const journal = JSON.parse(await readFile(journalPath, 'utf8'))
  journal.entries = journal.entries.filter(({ idx }) => idx < 58)
  await writeFile(journalPath, JSON.stringify(journal))

  const db = open()
  await migrate(drizzle(db), { migrationsFolder: staged })
  const now = Date.now()
  const email = 'owner@example.test'
  const secret = 'synthetic-auth-limit-key'
  const hour = Math.floor(now / 3_600_000)
  const day = Math.floor(now / 86_400_000)
  const signinWindow = Math.floor(now / 900_000) * 900_000
  const subjectHash = createHmac('sha256', secret)
    .update('email:' + email)
    .digest('hex')
  await db.batch(
    [
      "INSERT INTO user (id,email,name) VALUES ('owner','owner@example.test','Owner'), ('other','other@example.test','Other')",
      "INSERT INTO ocr_recovery_policy VALUES (1, 0, 1, 1, 'owner')",
      "INSERT INTO customer_account (id,name,account_type,created_at) VALUES ('firm','Firm','organisation',1)",
      "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES ('firm','owner','owner',1)",
      "INSERT INTO licence_trial VALUES ('firm','owner',1,200)",
      "INSERT INTO licence_trial_participant VALUES ('firm','owner',2)",
      "INSERT INTO account_welcome_email VALUES ('owner',3,4)",
      "INSERT INTO legacy_payment_event VALUES ('synthetic-payment',1)",
      {
        sql: "INSERT INTO account_auth_request_limit VALUES ('signin',?,?,10)",
        args: [subjectHash, signinWindow],
      },
      {
        sql: "INSERT INTO desktop_licence_request_limit VALUES ('user','owner',?,60)",
        args: [hour],
      },
      { sql: "INSERT INTO download_link_email_limit VALUES ('other',?,3)", args: [day] },
      { sql: "INSERT INTO vault_recovery_attempt VALUES ('other',?,8)", args: [now] },
      `INSERT INTO ai_reporting_installation
        (id,account_id,user_id,enabled,consent_version,updated_at) VALUES ('installation','firm','owner',1,4,1)`,
      {
        sql: "INSERT INTO ai_reporting_inventory VALUES ('installation',4,7,?,?,1,'macos-arm64','[]')",
        args: [hour, now],
      },
    ],
    'write',
  )

  await assert.rejects(
    migrate(drizzle(db), { migrationsFolder }),
    /legacy_payment_event_must_be_empty/,
  )
  assert.equal(
    (await db.execute('SELECT COUNT(*) AS rows FROM legacy_payment_event')).rows[0].rows,
    1,
  )
  await db.execute("DELETE FROM legacy_payment_event WHERE id='synthetic-payment'")
  await migrate(drizzle(db), { migrationsFolder })
  await migrate(drizzle(db), { migrationsFolder })

  const { rows: tables } = await db.execute(
    "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations'",
  )
  assert.equal(tables.length, 54)
  for (const table of [
    'desktop_activity_total',
    'desktop_activity_day',
    'cloud_request',
    'cloud_call',
    'cloud_credit_grant',
    'cloud_credit_use',
    'cloud_credit_purchase',
    'licence_adjustment',
    'cloud_credit_adjustment',
  ])
    assert.ok(
      tables.some(({ name }) => name === table),
      'Missing table: ' + table,
    )
  assert.ok(tables.some(({ name }) => name === 'ai_reporting_gpu_check'))
  assert.equal(
    tables.some(({ name }) => name === 'ocr_recovery_policy'),
    false,
  )
  assert.deepEqual(await readOcrRecoveryPolicy(db), {
    version: 1,
    download_enabled: false,
    execution_enabled: true,
  })
  assert.deepEqual(await listFirmTrialParticipants(db, 'firm'), [
    { id: 'owner', name: 'Owner', role: 'owner' },
  ])
  const {
    rows: [welcome],
  } = await db.execute(
    "SELECT welcome_email_attempted_at, welcome_email_sent_at FROM user WHERE id='owner'",
  )
  assert.deepEqual(welcome, { welcome_email_attempted_at: 3, welcome_email_sent_at: 4 })

  assert.equal(await allowAuthRequest(db, 'signin', '192.0.2.1', email, secret, now), false)
  assert.equal(await reserveDownloadLinkEmail(db, 'other', now), false)
  assert.equal(await reserveDownloadLinkEmail(db, 'other', now + 86_400_000), true)
  assert.equal(await reserveDownloadLinkEmail(db, 'other', now), false)
  await assert.rejects(admitVaultRecoveryAttempt(db, 'other'), { code: 'RATE_LIMITED' })
  const {
    rows: [licence],
  } = await db.execute(
    "SELECT window_start, request_count FROM request_limit WHERE scope='desktop_licence_user' AND subject_id='owner'",
  )
  assert.deepEqual(licence, { window_start: hour * 3_600_000, request_count: 60 })
  await db.execute("DELETE FROM user WHERE id='other'")
  assert.deepEqual(
    (await db.execute("SELECT scope FROM request_limit WHERE user_id='other'")).rows,
    [],
  )

  const inventory = async () =>
    (
      await db.execute(
        "SELECT enabled, consent_version, inventory_sequence, inventory_platform FROM ai_reporting_installation WHERE id='installation'",
      )
    ).rows[0]
  assert.deepEqual(await inventory(), {
    enabled: 1,
    consent_version: 4,
    inventory_sequence: 7,
    inventory_platform: 'macos-arm64',
  })
  await expireAiReports(db, now + reportingRetention + 1)
  assert.deepEqual(await inventory(), {
    enabled: 1,
    consent_version: 4,
    inventory_sequence: null,
    inventory_platform: null,
  })
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
})
