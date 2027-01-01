import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'

const project = dirname(dirname(fileURLToPath(import.meta.url)))
const migrationsFolder = join(project, 'drizzle')
// Published Drizzle journal indexes for desktop OAuth retirement.
const retirementMigrationIndexes = [39, 42, 45]
const legacyCallbackTimestamp = 1796148600002
const disposableFlag = '--allow-disposable-oauth-retirement'
const options = process.argv.slice(2)

async function checkMigrationHistory(db, preview) {
  const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8'))
  // Drizzle hashes the entire SQL file, including checkout-specific line endings.
  const migrations = journal.entries.map(({ idx, tag, when }) => {
    const sql = readFileSync(join(migrationsFolder, tag + '.sql'), 'utf8')
    const lf = sql.replaceAll('\r\n', '\n')
    const hashes = new Set(
      [sql, lf, lf.replaceAll('\n', '\r\n')].map((text) =>
        createHash('sha256').update(text).digest('hex'),
      ),
    )
    return { idx, when, hashes }
  })
  const { rows } = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
  )
  const applied = rows.length
    ? (await db.execute('SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at'))
        .rows
    : []
  for (const idx of retirementMigrationIndexes) {
    const migration = migrations.find((entry) => entry.idx === idx)
    if (!migration) throw new Error('OAuth retirement journal changed.')
    const official = applied.find((row) => Number(row.created_at) === migration.when)
    if (!official || !migration.hashes.has(official.hash))
      throw new Error('Desktop OAuth retirement is on hold. No migrations were applied.')

    // One earlier copy of 0045 exists in production. Ignore only that identical
    // row in memory, and only after validating the published entry.
    if (idx === 45) {
      const duplicate = applied.findIndex(
        (row) => Number(row.created_at) === legacyCallbackTimestamp && row.hash === official.hash,
      )
      if (duplicate !== -1) applied.splice(duplicate, 1)
    }
  }
  // Drizzle advances from the last timestamp. Recheck for gaps on apply too.
  if (
    applied.some(
      (row, i) =>
        Number(row.created_at) !== migrations[i]?.when || !migrations[i].hashes.has(row.hash),
    )
  )
    throw new Error(
      'Migration history differs from the local journal. Check the target and release.',
    )
  if (preview) {
    const pending = journal.entries.slice(applied.length)
    console.log(`Pending migrations: ${pending.length}`)
    for (const entry of pending) console.log(entry.tag)
  }
}

// Review the purchase snapshot, including staff edits of a paid term. Never
// infer an entitlement from a mutable catalogue entry or an amount paid.
async function reviewCloudCredits(db) {
  const columns = (await db.execute('PRAGMA table_info(licence_purchase)')).rows
  const hasCredits = columns.some((column) => column.name === 'monthly_cloud_credits')
  const assigned = hasCredits ? 'p.cloud_pass IS NOT NULL OR p.monthly_cloud_credits <> 0' : '0'
  const { rows } = await db.execute({
    sql: `WITH RECURSIVE history(id,account_id,purchase_id) AS (
      SELECT id,account_id,purchase_id FROM licence_term WHERE supersedes_id IS NULL
      UNION ALL
      SELECT t.id,t.account_id,h.purchase_id FROM licence_term t
        JOIN history h ON h.id=t.supersedes_id AND h.account_id=t.account_id
    ), review AS (
      SELECT CASE WHEN t.starts_at>?1 THEN 'scheduled' ELSE 'active' END AS timing,
        CASE WHEN h.purchase_id IS NULL AND t.source='staff_grant' THEN 'staff_grant'
          WHEN p.id IS NULL OR p.status<>'paid' OR p.paid_from IS NULL OR p.paid_through IS NULL
            OR p.paid_from>MAX(t.starts_at,?1) OR p.paid_through<=MAX(t.starts_at,?1)
            THEN 'check_record'
          WHEN ${assigned} THEN 'already_configured'
          ELSE 'review_paid' END AS category,
        a.account_type,p.plan_id,p.plan_revision,p.unit_price AS unit_paise,
        CASE WHEN a.account_type='personal' THEN 1 ELSE MIN(t.seat_quantity,p.quantity) END AS units
      FROM licence_term t JOIN history h ON h.id=t.id
      JOIN customer_account a ON a.id=t.account_id
      LEFT JOIN licence_purchase p ON p.id=h.purchase_id AND p.account_id=t.account_id
      WHERE t.revoked_at IS NULL AND t.ends_at>?1
        AND NOT EXISTS (SELECT 1 FROM licence_term v WHERE v.supersedes_id=t.id)
    ) SELECT timing,category,account_type,plan_id,plan_revision,unit_paise,COUNT(*) AS terms,
      SUM(CASE WHEN category='review_paid' THEN units ELSE 0 END) AS review_units
      FROM review GROUP BY timing,category,account_type,plan_id,plan_revision,unit_paise
      ORDER BY timing,category,account_type,plan_id,plan_revision,unit_paise`,
    args: [Date.now()],
  })
  console.log('Cloud AI licence review (read only)')
  console.log(JSON.stringify(rows, null, 2))
}

async function main() {
  const review = options.includes('--check-cloud-credits')
  const preview = review || options.includes('--check')
  if (options.length > 1 || (options.length && !preview && options[0] !== disposableFlag)) {
    throw new Error('Unknown database migration option.')
  }
  const disposable = options.includes(disposableFlag)
  // Require an explicitly supplied local target before loading any project credentials.
  if (
    disposable &&
    (process.env.NODE_ENV === 'production' || !process.env.TURSO_DATABASE_URL?.startsWith('file:'))
  ) {
    throw new Error('Disposable retirement requires an explicit file: database outside production.')
  }
  const envFile = join(project, '.env')
  if (
    !process.env.TURSO_DATABASE_URL &&
    process.env.NODE_ENV !== 'production' &&
    existsSync(envFile)
  ) {
    process.loadEnvFile(envFile)
  }
  const url = process.env.TURSO_DATABASE_URL
  if (!url) throw new Error('Set TURSO_DATABASE_URL before migrating.')
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
  try {
    if (!disposable) await checkMigrationHistory(db, preview)
    if (review) await reviewCloudCredits(db)
    if (preview) return
    await migrate(drizzle(db), { migrationsFolder })
    console.log('Database migrations applied.')
  } finally {
    db.close()
  }
}

await main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
