import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import {
  cloudAccountBalance,
  cloudBalance,
  adjustCloudCredits,
} from '../server/utils/cloud-credits.ts'
import { endOfAccess, verifiedPurchaseTerm } from '../server/utils/licence-terms.ts'
import { cloudPasses } from '../shared/utils/prepaid-pricing.ts'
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

test('only one verified historical copy of 0045 is allowed alongside its official entry', async (t) => {
  const { url, open } = fileDatabase(t, 'migration-history-')
  const db = open()
  await migrate(drizzle(db), { migrationsFolder: join(project, 'drizzle') })
  const journal = JSON.parse(await readFile(join(project, 'drizzle/meta/_journal.json'), 'utf8'))
  const official = journal.entries.find((entry) => entry.idx === 45).when
  const extra = 1796148600002
  const copy = (when) =>
    db.execute({
      sql: 'INSERT INTO __drizzle_migrations(hash,created_at) SELECT hash,? FROM __drizzle_migrations WHERE created_at=?',
      args: [when, official],
    })
  const blocked = (pattern) => {
    const result = runMigration(url, ['--check'])
    assert.equal(result.status, 1)
    assert.match(result.stderr, pattern)
  }
  await copy(extra + 1000)
  blocked(/history differs/)
  await db.execute({
    sql: 'DELETE FROM __drizzle_migrations WHERE created_at=?',
    args: [extra + 1000],
  })
  await copy(extra)
  await copy(extra)
  blocked(/history differs/)
  await db.execute({ sql: 'DELETE FROM __drizzle_migrations WHERE created_at=?', args: [extra] })
  await copy(extra)
  await db.execute({
    sql: "UPDATE __drizzle_migrations SET hash='changed' WHERE created_at=?",
    args: [extra],
  })
  blocked(/history differs/)
  await db.execute({ sql: 'DELETE FROM __drizzle_migrations WHERE created_at=?', args: [extra] })
  await copy(extra)
  await db.execute({ sql: 'DELETE FROM __drizzle_migrations WHERE created_at=?', args: [official] })
  blocked(/retirement is on hold/)
})

test('Cloud AI upgrade previews pending changes and preserves existing portal purchases', async (t) => {
  const { directory, url, open } = fileDatabase(t, 'cloud-upgrade-')
  const staged = join(directory, 'before-cloud')
  await cp(join(project, 'drizzle'), staged, { recursive: true })
  const journalPath = join(staged, 'meta', '_journal.json')
  const journal = JSON.parse(await readFile(journalPath, 'utf8'))
  const pending = journal.entries.filter(({ idx }) => idx >= 68)
  journal.entries = journal.entries.filter(({ idx }) => idx < 68)
  await writeFile(journalPath, JSON.stringify(journal))

  // Reproduce the historical LF deployment on Windows and exercise the reverse
  // checkout direction with a CRLF file. Only the disposable copy is changed.
  for (const { tag, idx } of journal.entries) {
    const path = join(staged, tag + '.sql')
    const sql = await readFile(path, 'utf8')
    await writeFile(path, sql.replace(/\r?\n/g, idx === 40 ? '\r\n' : '\n'))
  }
  const db = open()
  await migrate(drizzle(db), { migrationsFolder: staged })
  await db.execute({
    sql: 'INSERT INTO __drizzle_migrations(hash,created_at) SELECT hash,? FROM __drizzle_migrations WHERE created_at=?',
    args: [1796148600002, journal.entries.find((entry) => entry.idx === 45).when],
  })
  await db.batch(
    [
      "INSERT INTO user(id,email,name) VALUES ('owner','owner@example.test','Owner')",
      "INSERT INTO customer_account(id,name,account_type,personal_owner_user_id,created_at) VALUES ('a','Test','personal','owner',1)",
      "INSERT INTO account_membership(account_id,user_id,role,created_at) VALUES ('a','owner','owner',1)",
      "INSERT INTO licence_plan(id,name,description,account_type,monthly_device_price,status,created_at) VALUES ('old','Original','Test','personal',39900,'published',1)",
      `INSERT INTO licence_purchase(id,account_id,buyer_id,plan_id,plan_revision,plan_name,
      unit_price,total_amount,quantity,status,payment_id,created_at,expires_at,paid_from,paid_through)
      VALUES ('p','a','owner','old',1,'Original',39900,39900,1,'paid','payment',1,2,2,1000)`,
    ],
    'write',
  )

  const history = async () =>
    (await db.execute('SELECT hash,created_at FROM __drizzle_migrations ORDER BY created_at')).rows
  const now = Date.now()
  const start = now - 60000
  const end = endOfAccess(start, 12)
  await db.batch(
    [
      "INSERT INTO customer_account(id,name,account_type,created_at) VALUES ('f','Chamber','organisation',1),('s','Staff','organisation',1)",
      "INSERT INTO staff_access(user_id,role,active,created_at) VALUES ('owner','super_admin',1,1)",
      {
        sql: `INSERT INTO licence_purchase(id,account_id,buyer_id,plan_id,plan_revision,plan_name,
        unit_price,quantity,status,created_at,expires_at,paid_from,paid_through,access_months)
        VALUES ('solo','a','owner','launch-solo',2,'Solo',49900,2,'paid',1,2,?1,?2,12),
        ('firm','f','owner','launch-chamber',1,'Chamber',34900,3,'paid',1,2,?1,?2,12),
        ('next','a','owner','launch-solo',2,'Solo',49900,2,'paid',1,2,?2,?3,1)`,
        args: [start, end, endOfAccess(end, 1)],
      },
      ...['p', 'solo', 'firm', 'next'].map((id) => verifiedPurchaseTerm(id, start)),
      {
        sql: `INSERT INTO licence_term(id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at,supersedes_id)
        VALUES ('edited','f',4,?1,?2,'staff_grant','ref','edit','owner',1,'purchase:firm'),
          ('manual','s',3,?1,?2,'staff_grant','ref','pilot','owner',1,NULL)`,
        args: [start, end],
      },
    ],
    'write',
  )
  const review = () => {
    const result = runMigration(url, ['--check-cloud-credits'])
    assert.equal(result.status, 0, result.stderr)
    assert.doesNotMatch(result.stdout, /owner@example|payment_id|account_id/)
    return JSON.parse(result.stdout.slice(result.stdout.indexOf('[')))
  }
  const original = review()
  assert.deepEqual(
    original.map((r) => [r.timing, r.category, r.account_type, r.terms, r.review_units]),
    [
      ['active', 'review_paid', 'organisation', 1, 3],
      ['active', 'review_paid', 'personal', 1, 1],
      ['active', 'staff_grant', 'organisation', 1, 0],
      ['scheduled', 'review_paid', 'personal', 1, 1],
    ],
  )
  assert.equal(original[1].unit_paise, 49900)
  const before = await history()
  assert.equal(before.length, journal.entries.length + 1)
  const preview = runMigration(url, ['--check'])
  assert.equal(preview.status, 0, preview.stderr)
  assert.deepEqual(preview.stdout.trim().split(/\r?\n/), [
    'Pending migrations: ' + pending.length,
    ...pending.map((entry) => entry.tag),
  ])
  assert.notEqual(runMigration(url, ['--check', flag]).status, 0)
  assert.deepEqual(await history(), before)
  assert.equal(
    (await db.execute("SELECT name FROM sqlite_master WHERE name='cloud_request'")).rows.length,
    0,
  )

  const upgrade = runMigration(url)
  assert.equal(upgrade.status, 0, upgrade.stderr)
  const after = await history()
  assert.deepEqual(after.slice(0, before.length), before)
  assert.deepEqual(
    after.slice(before.length).map((row) => Number(row.created_at)),
    pending.map((entry) => entry.when),
  )
  const { rows } =
    await db.execute(`SELECT p.status,p.payment_id,p.total_amount,p.paid_through,p.cloud_pass,
    p.monthly_cloud_credits,l.cloud_pass AS plan_pass,l.monthly_device_price,m.cloud_cap_milli
    FROM licence_purchase p JOIN licence_plan l ON p.plan_id=l.id
    JOIN account_membership m ON m.account_id=p.account_id AND m.user_id=p.buyer_id WHERE p.id='p'`)
  assert.deepEqual(rows, [
    {
      status: 'paid',
      payment_id: 'payment',
      total_amount: 39900,
      paid_through: 1000,
      cloud_pass: null,
      monthly_cloud_credits: 0,
      plan_pass: null,
      monthly_device_price: 39900,
      cloud_cap_milli: null,
    },
  ])
  for (const table of [
    'cloud_request',
    'cloud_call',
    'cloud_credit_grant',
    'cloud_credit_use',
    'cloud_credit_purchase',
    'licence_adjustment',
    'cloud_credit_adjustment',
  ]) {
    assert.equal((await db.execute('SELECT COUNT(*) AS n FROM ' + table)).rows[0].n, 0)
  }
  await db.execute(
    "INSERT INTO cloud_request(id,account_id,actor_id,matter_ref,feature,created_ms,status,submitted) VALUES ('sample','a','owner','fixture','summary',1,'reserved','{}')",
  )
  const repeated = runMigration(url)
  assert.equal(repeated.status, 0, repeated.stderr)
  assert.deepEqual(await history(), after)
  assert.equal((await db.execute('SELECT id FROM cloud_request')).rows[0].id, 'sample')
  assert.equal(runMigration(url, ['--check']).stdout.trim(), 'Pending migrations: 0')
  // Rehearse the two alternatives on different accounts. No gateway is involved.
  assert.deepEqual(review(), original)
  const personal = await cloudBalance(db, 'a', 'owner', now)
  assert.equal(personal.kind, 'paid')
  assert.equal(personal.availableMilli, 0)
  const add = {
    account: 'a',
    action: 'add',
    amountMilli: cloudPasses.solo.credits * 1000,
    reason: 'Legacy allowance for this period',
    operationId: randomUUID(),
    poolMilli: 0,
    resetsAt: personal.resetsAt,
  }
  await adjustCloudCredits(db, 'owner', add)
  assert.equal((await cloudBalance(db, 'a', 'owner', now)).availableMilli, 1000000)
  await assert.rejects(adjustCloudCredits(db, 'owner', add))
  assert.equal((await cloudBalance(db, 'a', 'owner', personal.resetsAt)).availableMilli, 0)
  assert.equal((await cloudAccountBalance(db, 's', true, now)).kind, null)

  // Only this simulated, explicitly reviewed purchase gets a recurring pass.
  await db.execute({
    sql: 'UPDATE licence_purchase SET cloud_pass=?,monthly_cloud_credits=? WHERE id=? AND cloud_pass IS NULL AND monthly_cloud_credits=0',
    args: ['chamber', cloudPasses.chamber.credits, 'firm'],
  })
  const firm = await cloudAccountBalance(db, 'f', true, now)
  assert.equal(firm.includedMilli, 3000000)
  assert.equal((await cloudAccountBalance(db, 'f', true, firm.resetsAt)).includedMilli, 3000000)
  assert.equal((await cloudAccountBalance(db, 'f', true, end)).includedMilli, 0)
  assert.equal(review().find((r) => r.plan_id === 'launch-chamber').category, 'already_configured')
  assert.deepEqual(await history(), after)

  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
  assert.equal((await db.execute('PRAGMA integrity_check')).rows[0].integrity_check, 'ok')
  await db.execute({
    sql: "UPDATE __drizzle_migrations SET hash='changed' WHERE created_at=?",
    args: [pending[0].when],
  })
  assert.match(runMigration(url, ['--check']).stderr, /history differs/)
  await db.execute({
    sql: 'DELETE FROM __drizzle_migrations WHERE created_at=?',
    args: [pending[0].when],
  })
  for (const args of [['--check-cloud-credits'], []]) {
    const blocked = runMigration(url, args)
    assert.equal(blocked.status, 1)
    assert.match(blocked.stderr, /history differs/)
  }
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
