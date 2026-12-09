import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@libsql/client/web'
import { readMigrationFiles } from 'drizzle-orm/migrator'

const origin = 'https://casepacket.legal'
const platform = 'https://api.turso.tech/v1/organizations'
const {
  TURSO_ORGANIZATION: organization,
  TURSO_DATABASE: target,
  TURSO_PLATFORM_TOKEN: platformToken,
} = process.env
const slug = /^[a-z0-9][a-z0-9-]{0,63}$/
const host = /^[a-z0-9-]+\.turso\.io$/
const guardMessage = 'Desktop OAuth retirement is on hold. No migrations were applied.'
const migrations = readMigrationFiles({ migrationsFolder: './drizzle' })
const latestMigration = migrations.at(-1)
let stage = 'Configuration'

async function turso(path = '', body) {
  const response = await fetch(`${platform}/${organization}/databases${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${platformToken}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) throw new Error(`Turso API returned HTTP ${response.status}.`)
  return response.json()
}

async function sqlToken(name, access) {
  const { jwt } = await turso(`/${name}/auth/tokens?expiration=20m&authorization=${access}`, {})
  if (typeof jwt !== 'string' || !/^[\w.-]+$/.test(jwt))
    throw new Error('No valid SQL token returned.')
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::add-mask::${jwt}`)
  return jwt
}

async function inspect(url, token, keySet) {
  const db = createClient({ url, authToken: token })
  try {
    const { rows: storedKeys } = await db.execute('SELECT id, public_key FROM jwks')
    const matches = storedKeys.some((row) => {
      const key = JSON.parse(row.public_key)
      return keySet.some(
        (live) =>
          live.kid === row.id &&
          live.kty === 'OKP' &&
          key.kty === live.kty &&
          live.crv === 'Ed25519' &&
          key.crv === live.crv &&
          typeof live.x === 'string' &&
          live.x === key.x,
      )
    })
    if (!matches) throw new Error('Public authentication signing key does not match production.')
    const { rows: journal } = await db.execute(
      'SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at, hash',
    )
    if (!journal.length) throw new Error('Migration journal is empty.')
    await db.execute('SELECT id FROM user LIMIT 1')
    return journal.map((row) => ({ hash: row.hash, time: Number(row.created_at) }))
  } finally {
    db.close()
  }
}

async function verifyBackup(url, token, keys, journal) {
  // A newly restored database can take a few seconds to accept connections.
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const restored = await inspect(url, token, keys)
      if (JSON.stringify(restored) === JSON.stringify(journal)) return
    } catch {
      // Retry the read-only check while Turso provisions the backup.
    }
    await delay(3000)
  }
  throw new Error(
    'The backup could not be opened with matching signing keys and migration history.',
  )
}

async function main() {
  if (!slug.test(organization ?? '') || !slug.test(target ?? '') || !platformToken) {
    throw new Error(
      'Configure TURSO_ORGANIZATION, TURSO_DATABASE, and TURSO_PLATFORM_TOKEN in the protected environment.',
    )
  }
  stage = 'Production database confirmation'
  const { database } = await turso(`/${target}`)
  if (database?.Name !== target || !host.test(database.Hostname) || !slug.test(database.group)) {
    throw new Error('Turso returned an unexpected production database, hostname, or group.')
  }
  const url = `libsql://${database.Hostname}`
  const response = await fetch(`${origin}/api/auth/jwks?release=${Date.now()}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error(`Live signing keys returned HTTP ${response.status}.`)
  const { keys } = await response.json()
  if (!Array.isArray(keys) || keys.length === 0)
    throw new Error('Live signing keys are unavailable.')
  const readToken = await sqlToken(target, 'read-only')
  const journal = await inspect(url, readToken, keys)
  console.log(`Live signing key matches ${database.Hostname}.`)
  const last = journal.at(-1)
  const matches = (migration) =>
    journal.some((entry) => entry.time === migration.folderMillis && entry.hash === migration.hash)
  if (
    ![1796122800000, 1796148600001, 1796148600004].every((time) =>
      migrations.some((migration) => migration.folderMillis === time && matches(migration)),
    )
  )
    throw new Error(guardMessage)
  if (
    !migrations.some(
      (migration) => migration.folderMillis === last.time && migration.hash === last.hash,
    )
  ) {
    throw new Error('The production migration journal does not match this release.')
  }
  if (last.time === latestMigration.folderMillis) {
    console.log('Production is already at this migration revision.')
    return
  }

  stage = 'Point-in-time backup'
  const cutoff = new Date().toISOString()
  const backup = `casepacket-pre-migrate-${Date.now()}`
  const { database: restored } = await turso('', {
    name: backup,
    group: database.group,
    seed: { type: 'database', name: target, timestamp: cutoff },
  })
  if (
    restored?.Name !== backup ||
    !host.test(restored.Hostname) ||
    restored.Hostname === database.Hostname
  ) {
    throw new Error('Turso returned an unexpected backup database.')
  }
  console.log(`Created backup ${backup} at ${cutoff}.`)
  const backupToken = await sqlToken(backup, 'read-only')
  await verifyBackup(`libsql://${restored.Hostname}`, backupToken, keys, journal)
  console.log(`Verified backup ${backup} against the production signing key and migration journal.`)

  stage = 'Guarded migration'
  const current = await inspect(url, readToken, keys)
  if (JSON.stringify(current) !== JSON.stringify(journal)) {
    throw new Error('Production migration history changed after the backup.')
  }
  const writeToken = await sqlToken(target, 'full-access')
  const { TURSO_PLATFORM_TOKEN, ...migrationEnv } = process.env
  const result = spawnSync(process.execPath, ['scripts/migrate-database.mjs'], {
    env: {
      ...migrationEnv,
      NODE_ENV: 'production',
      TURSO_DATABASE_URL: url,
      TURSO_AUTH_TOKEN: writeToken,
    },
    encoding: 'utf8',
    timeout: 300_000,
  })
  if (result.status !== 0) {
    if (result.stderr?.includes(guardMessage)) throw new Error(guardMessage)
    throw new Error(`The guarded migration failed. Verified backup: ${backup}.`)
  }
  stage = 'Post-migration verification'
  const updated = await inspect(url, writeToken, keys)
  const final = updated.at(-1)
  if (final.time !== latestMigration.folderMillis || final.hash !== latestMigration.hash) {
    throw new Error(`The expected migration revision is missing. Verified backup: ${backup}.`)
  }
  console.log(`Production migrations verified. Backup: ${backup}.`)
}

main().catch((error) => {
  // Database-client errors can include query details. Log only controlled text or the error code.
  const message = error.code ? `Database error ${error.code}.` : error.message
  console.error(`${stage}: ${message}`)
  process.exitCode = 1
})
