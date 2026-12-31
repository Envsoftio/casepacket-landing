import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@libsql/client'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'

const project = dirname(dirname(fileURLToPath(import.meta.url)))
const migrationsFolder = join(project, 'drizzle')
// Published Drizzle journal indexes for desktop OAuth retirement.
const retirementMigrationIndexes = [39, 42, 45]
const disposableFlag = '--allow-disposable-oauth-retirement'
const options = process.argv.slice(2)

async function checkMigrationHistory(db, preview) {
  const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8'))
  const migrations = readMigrationFiles({ migrationsFolder })
  const retirement = retirementMigrationIndexes.map((index) => {
    const position = journal.entries.findIndex((entry) => entry.idx === index)
    if (position === -1) throw new Error('OAuth retirement journal changed.')
    return migrations[position]
  })
  const { rows } = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
  )
  const applied = rows.length
    ? (await db.execute('SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at'))
        .rows
    : []
  if (
    retirement.some(
      ({ hash, folderMillis }) =>
        !applied.some((row) => row.hash === hash && Number(row.created_at) === folderMillis),
    )
  ) {
    throw new Error('Desktop OAuth retirement is on hold. No migrations were applied.')
  }
  if (preview) {
    // Drizzle advances from the last timestamp. A gap could silently skip an upgrade.
    if (applied.some((row, i) => Number(row.created_at) !== migrations[i]?.folderMillis))
      throw new Error(
        'Migration history differs from the local journal. Check the target and release.',
      )
    const pending = journal.entries.slice(applied.length)
    console.log(`Pending migrations: ${pending.length}`)
    for (const entry of pending) console.log(entry.tag)
  }
}

async function main() {
  const preview = options.includes('--check')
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
