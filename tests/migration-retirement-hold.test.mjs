import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'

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
  const directory = await mkdtemp(join(tmpdir(), 'casepacket-oauth-hold-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const staged = join(directory, 'pre-cutover')
  await cp(join(project, 'drizzle'), staged, { recursive: true })
  const journalPath = join(staged, 'meta', '_journal.json')
  const journal = JSON.parse(await readFile(journalPath, 'utf8'))
  journal.entries = journal.entries.filter((entry) => entry.idx <= 35)
  await writeFile(journalPath, JSON.stringify(journal))

  const url = 'file:' + join(directory, 'portal.db')
  const db = createClient({ url })
  t.after(() => db.close())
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
