import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createClient } from '@libsql/client'
import { hashPassword } from 'better-auth/crypto'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { canonicalEmail, normaliseEmail } from '../lib/email-address.ts'

const migrationsFolder = fileURLToPath(new URL('../drizzle/', import.meta.url))
const envFile = fileURLToPath(new URL('../.env', import.meta.url))
const quote = (name) => '"' + name.replaceAll('"', '""') + '"'

async function applicationTables(db) {
  const { rows } = await db.execute(`SELECT name FROM sqlite_schema
    WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name <> '__drizzle_migrations'
    ORDER BY name`)
  return rows.map(({ name }) => name)
}

async function latestMigration(db) {
  const { rows } = await db.execute(`SELECT hash, created_at FROM __drizzle_migrations
    ORDER BY created_at DESC LIMIT 1`)
  return rows[0]
}

async function seedSuperAdmin(db, inputEmail) {
  const address = normaliseEmail(inputEmail)
  if (!address) throw new Error('Enter a valid super-admin email address.')
  if (process.stdin.isTTY) throw new Error('Pass the super-admin password on standard input.')
  const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '')
  if (password.length < 8 || password.length > 128 || /[\r\n\0]/.test(password)) {
    throw new Error('The super-admin password must contain 8 to 128 characters on one line.')
  }

  const id = randomUUID()
  const now = Date.now()
  await db.batch(
    [
      {
        sql: `INSERT INTO user (id, name, email, email_verified, canonical_email, created_at, updated_at)
          VALUES (?, ?, ?, 1, ?, ?, ?)`,
        args: [id, address.local, address.email, canonicalEmail(address.email), now, now],
      },
      {
        sql: `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
          VALUES (?, ?, 'credential', ?, ?, ?, ?)`,
        args: [randomUUID(), id, id, await hashPassword(password), now, now],
      },
      {
        sql: "INSERT INTO staff_access (user_id, role, active, created_at) VALUES (?, 'super_admin', 1, ?)",
        args: [id, now],
      },
      {
        sql: `INSERT INTO audit_event (id, event_type, subject_type, subject_id, event_detail, created_at)
          VALUES (?, 'staff.bootstrap', 'user', ?, 'Seeded during database reset', ?)`,
        args: [randomUUID(), id, now],
      },
    ],
    'write',
  )
}

async function main() {
  const [flag, confirmedUrl, adminFlag, adminEmail, ...extra] = process.argv.slice(2)
  if (!process.env.TURSO_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile)
  const url = process.env.TURSO_DATABASE_URL
  if (
    !url ||
    flag !== '--confirm' ||
    confirmedUrl !== url ||
    (adminFlag !== undefined && (adminFlag !== '--super-admin' || !adminEmail)) ||
    extra.length
  ) {
    throw new Error(
      'Usage: npm run db:reset -- --confirm <exact TURSO_DATABASE_URL> [--super-admin <email>]',
    )
  }

  const seed = createClient({ url: 'file::memory:' })
  const target = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
  try {
    await migrate(drizzle(seed), { migrationsFolder })
    if (adminEmail) await seedSuperAdmin(seed, adminEmail)
    const tables = await applicationTables(seed)
    const expected = await latestMigration(seed)
    const seeds = await seed.batch(
      tables.map((name) => 'SELECT * FROM ' + quote(name)),
      'read',
    )

    const tx = await target.transaction('write')
    try {
      const actual = await latestMigration(tx)
      if (actual?.hash !== expected.hash || actual?.created_at !== expected.created_at) {
        throw new Error('Run npm run db:migrate against the target first.')
      }
      if (JSON.stringify(await applicationTables(tx)) !== JSON.stringify(tables)) {
        throw new Error('The target schema differs from the migrated seed database.')
      }

      const {
        rows: [head],
      } = await tx.execute('SELECT sequence, issued_at FROM ai_catalog_head WHERE id = 1')
      if (!head) throw new Error('The target catalogue revision is missing.')
      const revoked = await tx.execute('SELECT 1 FROM ai_model WHERE revoked = 1 LIMIT 1')
      if (revoked.rows.length) {
        throw new Error(
          'A seed-only reset would discard catalogue revocations cached by desktop clients.',
        )
      }
      await tx.execute('PRAGMA defer_foreign_keys = ON')
      const {
        rows: [pragma],
      } = await tx.execute('PRAGMA defer_foreign_keys')
      if (Number(pragma?.defer_foreign_keys) !== 1) {
        throw new Error('The target does not support deferred foreign-key checks.')
      }

      await tx.batch(tables.map((name) => 'DELETE FROM ' + quote(name)))
      for (const [index, { columns, rows }] of seeds.entries()) {
        if (!rows.length) continue
        const fields = columns.map(quote).join(', ')
        const placeholders = columns.map(() => '?').join(', ')
        const sql = `INSERT INTO ${quote(tables[index])} (${fields}) VALUES (${placeholders})`
        await tx.batch(rows.map((row) => ({ sql, args: columns.map((column) => row[column]) })))
      }
      await tx.execute({
        sql: 'UPDATE ai_catalog_head SET sequence = max(sequence, ? + 1), issued_at = max(issued_at, ? + 1) WHERE id = 1',
        args: [head.sequence, head.issued_at],
      })

      if ((await tx.execute('PRAGMA foreign_key_check')).rows.length) {
        throw new Error('The reset failed foreign-key validation.')
      }
      await tx.commit()
      console.log(
        adminEmail
          ? 'Database reset with a verified super admin.'
          : 'Database reset to migration defaults.',
      )
    } finally {
      tx.close()
    }
  } finally {
    seed.close()
    target.close()
  }
}

await main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
