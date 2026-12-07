import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'

const clientId = 'casepacket-desktop'
const retiredClientId = 'matterdraft-studio-desktop'
const redirectUri = 'legal.casepacket.studio:/oauth/callback'
const migration = readFileSync('drizzle/0015_builtin_desktop_client.sql', 'utf8')
const restoreMigration = {
  idx: 41,
  version: '6',
  when: 1796148600000,
  tag: '0041_restore_published_desktop_client',
  breakpoints: true,
}

test('fresh portals provision a public native client and do not re-enable it on later migrations', async (t) => {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  assert.deepEqual(
    (
      await db.execute({
        sql: 'SELECT hash FROM __drizzle_migrations WHERE created_at = ?',
        args: [restoreMigration.when],
      })
    ).rows,
    [],
  )
  const { rows } = await db.execute({
    sql: 'SELECT * FROM oauth_client WHERE client_id = ?',
    args: [clientId],
  })
  assert.equal(rows.length, 1)
  const registration = rows[0]
  assert.equal(registration.name, 'CasePacket Desktop')
  assert.equal(registration.client_secret, null)
  assert.equal(registration.user_id, null)
  assert.equal(registration.application_type, 'native')
  assert.equal(registration.token_endpoint_auth_method, 'none')
  assert.equal(registration.require_pkce, 1)
  assert.equal(registration.skip_consent, 0)
  assert.equal(registration.disabled, 0)
  assert.deepEqual(JSON.parse(registration.redirect_uris), [redirectUri])
  assert.deepEqual(
    (
      await db.execute({
        sql: 'SELECT disabled, redirect_uris FROM oauth_client WHERE client_id = ?',
        args: [retiredClientId],
      })
    ).rows,
    [{ disabled: 1, redirect_uris: '[]' }],
  )
  assert.deepEqual(JSON.parse(registration.grant_types), ['authorization_code', 'refresh_token'])
  assert.deepEqual(JSON.parse(registration.scopes).sort(), [
    'email',
    'offline_access',
    'openid',
    'profile',
  ])
  const audit = await db.execute({
    sql: "SELECT * FROM audit_event WHERE subject_id = ? AND event_type = 'oauth_client.register'",
    args: [clientId],
  })
  assert.equal(audit.rows.length, 1)
  assert.equal(audit.rows[0].actor_user_id, null)
  await db.execute({
    sql: 'UPDATE oauth_client SET disabled = 1 WHERE client_id = ?',
    args: [clientId],
  })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  assert.equal(
    (
      await db.execute({
        sql: 'SELECT disabled FROM oauth_client WHERE client_id = ?',
        args: [clientId],
      })
    ).rows[0].disabled,
    1,
  )
  assert.equal((await db.execute('SELECT * FROM audit_event')).rows.length, 2)
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
})

test('the callback cleanup works when the superseded restoration was already applied', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'casepacket-client-retirement-'))
  const db = createClient({ url: `file:${join(root, 'portal.db')}` })
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true })
  })
  const before = join(root, 'before')
  cpSync('drizzle', before, { recursive: true })
  cpSync(
    `drizzle/superseded/${restoreMigration.tag}.sql`,
    join(before, `${restoreMigration.tag}.sql`),
  )
  const journalPath = join(before, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'))
  const apply = (entries) => {
    writeFileSync(journalPath, JSON.stringify({ ...journal, entries }))
    return migrate(drizzle(db), { migrationsFolder: before })
  }
  await apply(journal.entries.filter(({ idx }) => idx <= 15))

  const fetchClient = async (id) =>
    (
      await db.execute({
        sql: 'SELECT disabled, redirect_uris FROM oauth_client WHERE client_id = ?',
        args: [id],
      })
    ).rows[0]
  const historicalClient = await fetchClient(retiredClientId)
  assert.equal(historicalClient.disabled, 0)
  assert.notDeepEqual(JSON.parse(historicalClient.redirect_uris), [redirectUri])
  await apply([...journal.entries.filter(({ idx }) => idx <= 40), restoreMigration])
  assert.deepEqual(await fetchClient(retiredClientId), historicalClient)

  await apply(journal.entries.filter(({ idx }) => idx <= 42))
  await db.execute({
    sql: 'UPDATE oauth_client SET redirect_uris = ? WHERE client_id = ?',
    args: [historicalClient.redirect_uris, clientId],
  })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  assert.deepEqual(await fetchClient(retiredClientId), { disabled: 1, redirect_uris: '[]' })
  assert.deepEqual(await fetchClient(clientId), {
    disabled: 0,
    redirect_uris: JSON.stringify([redirectUri]),
  })
})

test('the callback cleanup preserves the original migration entry on upgrade', async (t) => {
  const before = mkdtempSync(join(tmpdir(), 'casepacket-callback-migration-'))
  const db = createClient({ url: 'file::memory:' })
  t.after(() => {
    db.close()
    rmSync(before, { recursive: true })
  })
  const originalCleanup = {
    idx: 43,
    version: '6',
    when: 1796148600002,
    tag: '0043_remove_retired_desktop_callbacks',
    breakpoints: true,
  }
  cpSync('drizzle', before, { recursive: true })
  cpSync(
    `drizzle/superseded/${originalCleanup.tag}.sql`,
    join(before, `${originalCleanup.tag}.sql`),
  )
  const journalPath = join(before, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
  const replacement = journal.entries.find(
    ({ tag }) => tag === '0045_remove_retired_desktop_callbacks',
  )
  journal.entries = [...journal.entries.filter(({ idx }) => idx <= 44), originalCleanup].sort(
    (a, b) => a.idx - b.idx,
  )
  writeFileSync(journalPath, JSON.stringify(journal))
  await migrate(drizzle(db), { migrationsFolder: before })
  const readCleanupHistory = () =>
    db.execute({
      sql: 'SELECT hash, created_at FROM __drizzle_migrations WHERE created_at IN (?, ?) ORDER BY created_at',
      args: [originalCleanup.when, replacement.when],
    })
  const { rows: initialHistory } = await readCleanupHistory()
  assert.equal(initialHistory.length, 1)
  await db.execute({
    sql: 'UPDATE oauth_client SET post_logout_redirect_uris = ? WHERE client_id = ?',
    args: [JSON.stringify(['legal.matterdraft.studio:/oauth/logout']), clientId],
  })

  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  const { rows: finalHistory } = await readCleanupHistory()
  assert.deepEqual(finalHistory[0], initialHistory[0])
  assert.equal(finalHistory[1].created_at, replacement.when)
  const { rows } = await db.execute({
    sql: 'SELECT post_logout_redirect_uris FROM oauth_client WHERE client_id = ?',
    args: [clientId],
  })
  assert.deepEqual(rows, [{ post_logout_redirect_uris: '[]' }])
})

test('upgrading preserves earlier desktop registrations and fails on a conflicting built-in ID', async (t) => {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'))
  for (const entry of journal.entries.filter((entry) => entry.idx < 15)) {
    await db.executeMultiple(readFileSync(`drizzle/${entry.tag}.sql`, 'utf8'))
  }
  await db.execute({
    sql: `INSERT INTO oauth_client (id, client_id, name, redirect_uris, application_type,
      token_endpoint_auth_method) VALUES ('legacy-row', 'legacy-public-id',
      'MatterDraft Studio Desktop', ?, 'native', 'none')`,
    args: [JSON.stringify(JSON.stringify(['org.example.desktop:/oauth/callback']))],
  })
  const previous = (await db.execute("SELECT * FROM oauth_client WHERE id = 'legacy-row'")).rows
  await db.executeMultiple(migration)
  assert.deepEqual(
    (await db.execute("SELECT * FROM oauth_client WHERE id = 'legacy-row'")).rows,
    previous,
  )
  assert.equal((await db.execute('SELECT * FROM oauth_client')).rows.length, 2)
  // A collision must not silently bless or replace an existing registration.
  await assert.rejects(db.executeMultiple(migration), /UNIQUE constraint/)
  assert.equal((await db.execute('SELECT * FROM audit_event')).rows.length, 1)
})

test('cutover from an applied bridge preserves grants, disabled state and unrelated clients', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'casepacket-db-upgrade-'))
  const db = createClient({ url: `file:${join(root, 'portal.db')}` })
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true })
  })
  const before = join(root, 'previous-drizzle')
  cpSync('drizzle', before, { recursive: true })
  const journalPath = join(before, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
  const apply = (entries) => {
    writeFileSync(journalPath, JSON.stringify({ ...journal, entries }))
    return migrate(drizzle(db), { migrationsFolder: before })
  }
  await apply(journal.entries.filter(({ idx }) => idx <= 34))
  const {
    rows: [seedClient],
  } = await db.execute({
    sql: 'SELECT redirect_uris FROM oauth_client WHERE client_id = ?',
    args: [retiredClientId],
  })
  const previousRedirectUris = seedClient.redirect_uris
  const [previousRedirectUri] = JSON.parse(previousRedirectUris)
  assert.notEqual(previousRedirectUri, redirectUri)
  const oldCustomRedirect = new URL('/custom', previousRedirectUri).href
  const oldScheme = new URL(previousRedirectUri).protocol
  const oldLogoutRedirect = new URL('/sign-out', previousRedirectUri).href.replace(
    oldScheme,
    oldScheme.toUpperCase(),
  )
  const otherRedirects = [
    `https://example.test/login?previous=${encodeURIComponent(previousRedirectUri)}`,
    'org.example.desktop:/oauth/callback',
  ]
  const otherLogoutRedirect = 'https://example.test/signed-out'
  await db.execute({
    sql: `INSERT INTO oauth_client (id, client_id, name, redirect_uris, post_logout_redirect_uris,
        application_type, token_endpoint_auth_method)
      VALUES ('earlier', 'earlier', 'MatterDraft Studio Desktop', ?, NULL, 'native', 'none'),
        ('unaudited', 'unaudited', 'MatterDraft Studio Desktop', ?, NULL, 'native', 'none'),
        ('other', 'other', 'CasePacket Desktop', ?, ?, 'native', 'none'),
        ('unrelated', 'unrelated', 'Other Application', ?, NULL, 'native', 'none')`,
    args: [
      JSON.stringify(previousRedirectUris),
      previousRedirectUris,
      JSON.stringify([otherRedirects[0], oldCustomRedirect, otherRedirects[1]]),
      JSON.stringify(JSON.stringify([oldLogoutRedirect, otherLogoutRedirect])),
      JSON.stringify(otherRedirects),
    ],
  })
  await db.executeMultiple(`
    PRAGMA foreign_keys = ON;
    INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
      VALUES ('u1', 'Test Advocate', 'advocate@example.test', 1, 1000, 1000);
    UPDATE oauth_client SET disabled = 1 WHERE client_id = '${retiredClientId}';
    INSERT INTO audit_event (id, event_type, subject_type, subject_id, event_detail, created_at)
      VALUES ('earlier-registration', 'oauth_client.register', 'oauth_client', 'earlier', 'Fixture registration', 1000),
        ('other-registration', 'oauth_client.register', 'oauth_client', 'other', 'Fixture registration', 1000);
    INSERT INTO oauth_consent (id, client_id, user_id, scopes, created_at, updated_at)
      VALUES ('c1', '${retiredClientId}', 'u1', '["openid","profile"]', 1000, 1000);
    INSERT INTO oauth_refresh_token (id, token, client_id, user_id, scopes, expires_at, created_at)
      VALUES ('r1', 'fixture-refresh', '${retiredClientId}', 'u1', '["openid","profile"]', 9999999999999, 1000);
    INSERT INTO oauth_access_token (id, token, client_id, user_id, refresh_id, scopes, expires_at, created_at)
      VALUES ('a1', 'fixture-access', '${retiredClientId}', 'u1', 'r1', '["openid","profile"]', 9999999999999, 1000);
  `)
  const tables = [
    'user',
    'oauth_client',
    'oauth_consent',
    'oauth_refresh_token',
    'oauth_access_token',
    'audit_event',
  ]
  async function records() {
    return Object.fromEntries(
      await Promise.all(
        tables.map(async (table) => [
          table,
          (
            await db.execute(
              table === 'user'
                ? 'SELECT id, name, email, email_verified, image, created_at, updated_at FROM user ORDER BY id'
                : `SELECT * FROM ${table} ORDER BY id`,
            )
          ).rows,
        ]),
      ),
    )
  }
  const retiredJournal = [
    [36, 1796065202977, '0036_casepacket_desktop_callback'],
    [37, 1796066499790, '0037_retire_previous_desktop_callback'],
    [38, 1796119271000, '0038_restore_desktop_callback_bridge'],
  ].map(([idx, when, tag]) => ({ idx, version: '6', when, tag, breakpoints: true }))
  for (const { tag } of retiredJournal) {
    cpSync(`drizzle/superseded/${tag}.sql`, join(before, `${tag}.sql`))
  }
  await apply([...journal.entries.filter(({ idx }) => idx <= 35), ...retiredJournal])
  // Earlier registrations can also store a reversed, double-encoded pair.
  await db.execute({
    sql: 'UPDATE oauth_client SET redirect_uris = ? WHERE client_id = ?',
    args: [JSON.stringify(JSON.stringify([previousRedirectUri, redirectUri])), 'earlier'],
  })
  const expected = await records()
  assert.deepEqual(
    JSON.parse(
      expected.oauth_client.find((row) => row.client_id === retiredClientId).redirect_uris,
    ),
    [redirectUri, previousRedirectUri],
  )

  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  const actual = await records()

  for (const table of ['user', 'oauth_consent', 'oauth_refresh_token', 'oauth_access_token']) {
    assert.deepEqual(actual[table], expected[table])
  }
  const newClient = actual.oauth_client.find((row) => row.client_id === clientId)
  assert.equal(newClient.disabled, 1)
  assert.deepEqual(JSON.parse(newClient.redirect_uris), [redirectUri])
  assert.deepEqual(
    actual.audit_event.filter((row) => row.subject_id !== clientId),
    expected.audit_event,
  )
  for (const row of expected.oauth_client) {
    const actualRow = actual.oauth_client.find((candidate) => candidate.client_id === row.client_id)
    if ([retiredClientId, 'earlier'].includes(row.client_id)) {
      assert.equal(actualRow.disabled, 1)
      assert.equal(actualRow.redirect_uris, '[]')
    } else if (row.client_id === 'unaudited') {
      assert.deepEqual(actualRow, {
        ...row,
        redirect_uris: '[]',
        updated_at: actualRow.updated_at,
      })
    } else if (row.client_id === 'other') {
      assert.deepEqual(actualRow, {
        ...row,
        redirect_uris: JSON.stringify(otherRedirects),
        post_logout_redirect_uris: JSON.stringify([otherLogoutRedirect]),
        updated_at: actualRow.updated_at,
      })
    } else {
      assert.deepEqual(actualRow, row)
    }
  }
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
  assert.equal((await db.execute('PRAGMA integrity_check')).rows[0].integrity_check, 'ok')
})
