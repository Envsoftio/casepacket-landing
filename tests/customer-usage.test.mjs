import { registerHooks } from 'node:module'
import * as h3 from 'h3'
import { createClient } from '@libsql/client'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { drizzle } from 'drizzle-orm/libsql'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  personalUsage,
  readUsage,
  timeline,
  overviewUsage,
  stages,
} from '../server/utils/customer-usage.ts'
import { listCustomers } from '../server/utils/customer-directory.ts'
import { updateAiReporting } from '../server/utils/ai-reporting.ts'
const day = 86400000
async function fixture(t) {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  const now = Math.floor(Date.now() / 3600000) * 3600000
  const sql = (sql, ...args) => db.execute({ sql, args })
  await sql(
    "INSERT INTO user(id,name,email,created_at) VALUES('u','Test','customer@example.test',?)",
    now - 40 * day,
  )
  await sql(
    "INSERT INTO customer_account(id,name,account_type,created_at) VALUES('a','One','personal',1),('b','Two','organisation',1)",
  )
  await sql(
    "INSERT INTO account_membership(account_id,user_id,role,created_at) VALUES('a','u','owner',1),('b','u','owner',1)",
  )
  async function computer(accountId) {
    const installationId = randomUUID()
    const run = (data) =>
      updateAiReporting(db, 'u', accountId, { accountId, installationId, ...data })
    const { consentVersion } = await run({ action: 'enroll_usage' })
    const send = (...events) => run({ action: 'report', consentVersion, events })
    const action = (action, days, extra = {}) =>
      send({
        id: randomUUID(),
        hour: (now - days * day) / 3600000,
        kind: 'app_feature',
        action,
        ...extra,
      })
    const state = (n, days = 0) =>
      send({
        id: randomUUID(),
        hour: now / 3600000 - days * 24,
        kind: 'app_state',
        schema_version: 1,
        state: {
          appVersion: '0.1.1',
          firstOpenedHour: null,
          platform: 'macos-arm64',
          sequence: 1,
          totals: {
            matters: n,
            mattersArchived: 0,
            mattersEverCreated: n,
            documents: n,
            pages: 2 * n,
            bundles: 0,
          },
        },
      })
    return { action, state, installationId }
  }
  return { db, sql, now, computer, read: () => readUsage(db, 'u', 30, now) }
}
test('journey, activity, trial urgency, failure priority, later success and staff exclusion', async (t) => {
  const { db, sql, now, computer, read } = await fixture(t)
  const check = async (step, activity, attention) => {
    const r = await read()
    assert.equal(r.stage, stages[step])
    assert.equal(r.activity, activity)
    if (attention) assert.match(r.attention, attention)
    else assert.equal(r.attention, null)
  }
  await check(0, 'Never used')
  assert.equal((await read()).matters, null)
  await sql('UPDATE user SET email_verified=1')
  await sql('UPDATE user SET confirmed_at=?', now - 3 * day)
  await check(1, 'Never used', /Confirmed/)
  const a = await computer('a')
  await a.action('app_started', 32)
  await check(2, 'Stopped', /Opened/)
  await a.action('matter_created', 12)
  await check(3, 'Quiet')
  await a.state(1)
  await check(3, 'Quiet', /week without/)
  await a.action('bundle_completed', 1)
  await check(4, 'Active')
  await a.action('bundle_saved', 1)
  await check(5, 'Active')
  await sql(
    "INSERT INTO licence_trial(account_id,started_by_user_id,started_at,expires_at) VALUES('a','u',?,?)",
    now - 4 * day,
    now + day,
  )
  await check(5, 'Active', /Trial/)
  for (let i = 0; i < 3; i++) await a.action('import_failed', 1, { reason: 'too_large' })
  await check(5, 'Active', /Document import/)
  await a.action('document_imported', 0)
  await check(5, 'Active', /Trial/)
  const history = await timeline(db, 'u', '')
  assert.ok(history.items.some((e) => e.reasons[0]?.count === 3))
  const b = await computer('b')
  await b.state(3)
  const r = await read()
  assert.equal(r.matters, 4)
  assert.equal(r.documents, 4)
  assert.equal(r.bundles, 1)
  assert.equal(r.computers.length, 2)
  const list = await listCustomers(db, '', 1, undefined, now, undefined, {
    stage: 'Saved a bundle',
    attention: '1',
  })
  assert.equal(list.customers.length, 1)
  assert.equal(list.counts.Active, 1)
  assert.equal((await overviewUsage(db, now, 0)).periods[0].current, 1)
  await sql("INSERT INTO staff_access VALUES('u','super_admin',1,1)")
  assert.equal((await listCustomers(db, '', 1)).customers.length, 0)
})
test('three active days, inactivity cutoff and ageing out of reminders', async (t) => {
  const { computer, read, sql, now } = await fixture(t)
  const a = await computer('a')
  for (const days of [18, 17, 16]) await a.action('bundle_completed', days)
  assert.match((await read()).attention, /three days/)
  await sql('UPDATE desktop_activity_total SET last_at=?', now - 61 * day)
  assert.equal((await read()).attention, null)
  await sql('UPDATE user SET created_at=?', now - 61 * day)
  await sql('DELETE FROM desktop_activity_total')
  await a.action('app_started', 4)
  assert.equal((await read()).attention, null)
})
test('migration backfills retained legacy events on a populated database', async (t) => {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await db.executeMultiple(`CREATE TABLE user(id,email_verified);
 CREATE TABLE oauth_access_token(user_id,created_at,client_id);
 CREATE TABLE oauth_refresh_token(user_id,created_at,client_id);
 CREATE TABLE desktop_download(user_id,requested_at);
 CREATE TABLE ai_reporting_installation(id TEXT PRIMARY KEY,user_id,account_id,last_reported_at);
 CREATE TABLE ai_reporting_event(installation_id,kind,hour,feature,outcome,received_at);
 INSERT INTO ai_reporting_installation VALUES('a','u','x',999);
 INSERT INTO ai_reporting_event VALUES('a','app_feature',18,'matter_created',NULL,80),('a','app_foreground',19,NULL,NULL,81),('a','job_requested',19,'AI-05',NULL,90),('a','job_terminal',19,'AI-05','failed',92);`)
  for (const s of readFileSync('drizzle/0065_desktop_activity.sql', 'utf8').split(
    '--> statement-breakpoint',
  ))
    await db.execute(s)
  assert.equal(
    (await db.execute('select first_reported_at from ai_reporting_installation')).rows[0]
      .first_reported_at,
    80,
  )
  assert.deepEqual(
    (await db.execute('select day,action from desktop_activity_day order by action')).rows.map(
      (r) => [r.day, r.action],
    ),
    [
      [1, 'active_hour'],
      [1, 'ai_failed'],
      [1, 'ai_requested'],
      [0, 'matter_created'],
    ],
  )
  assert.equal((await db.execute('select sum(count) n from desktop_activity_total')).rows[0].n, 4)
})

test('named endpoints are private and audit every super admin view', async (t) => {
  const { db, sql } = await fixture(t)
  const target = randomUUID()
  await sql('INSERT INTO user(id,name,email) VALUES(?,?,?)', target, 'Test', 'target@example.test')
  for (const user of ['analyst', 'staff', 'customer']) {
    await sql(
      'INSERT INTO user(id,name,email) VALUES(?,?,?)',
      user,
      user,
      user + '-role@example.test',
    )
    if (user !== 'customer')
      await sql(
        'INSERT INTO staff_access VALUES(?,?,1,1)',
        user,
        user === 'staff' ? 'super_admin' : 'product_analyst',
      )
  }
  const name = 'customerUsageDb'
  globalThis[name] = db
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (
        ['../../../../../lib/db', '../../../lib/db', '../../lib/db', './db'].includes(specifier)
      ) {
        return {
          shortCircuit: true,
          url: 'data:text/javascript,export const client=globalThis.' + name,
        }
      }
      if (specifier === '../../lib/auth') {
        return {
          shortCircuit: true,
          url: "data:text/javascript,export const auth={api:{getSession:async({headers})=>{const id=headers.get('x-local-test-user');return id?{user:{id,emailVerified:true}}:null}}}",
        }
      }
      return nextResolve(
        specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) ? specifier + '.ts' : specifier,
        context,
      )
    },
  })
  t.after(() => {
    hooks.deregister()
    delete globalThis[name]
  })
  for (const key of [
    'getRouterParam',
    'defineEventHandler',
    'getQuery',
    'setHeader',
    'setResponseStatus',
  ]) {
    globalThis[key] = h3[key]
    t.after(() => delete globalThis[key])
  }
  t.mock.method(console, 'warn', () => {})

  for (const sub of ['usage', 'timeline']) {
    const { default: route } = await import(
      `../server/api/internal/customers/[userId]/${sub}.get.ts`
    )
    const app = h3.createApp()
    app.use(h3.createRouter().get('/customers/:userId/' + sub, route).handler)
    const request = h3.toWebHandler(app)
    for (const [user, status, query] of [
      ['customer', 403],
      ['analyst', 403],
      ['u', 403],
      ['staff', 422, '?bad=1'],
      ['staff', 200],
      ['staff', 200],
    ]) {
      const response = await request(
        new Request('http://local.test/customers/' + target + '/' + sub + (query ?? ''), {
          headers: { 'x-local-test-user': user },
        }),
      )
      assert.equal(response.status, status, sub + ' ' + user)
      if (status === 200) assert.equal(response.headers.get('cache-control'), 'private, no-store')
    }
    assert.equal(
      (
        await sql(
          'SELECT count(*) n FROM audit_event WHERE actor_user_id=? AND subject_id=? AND event_type=?',
          'staff',
          target,
          'staff.customer_' + sub + '_viewed',
        )
      ).rows[0].n,
      2,
    )
  }
})

test('later snapshots do not restart the one-week reminder, and AI recovery is feature-specific', async (t) => {
  const { computer, read, sql, now } = await fixture(t)
  const a = await computer('a')
  await a.state(2)
  await sql('UPDATE ai_reporting_installation SET first_matter_seen_at=?', now - 8 * day)
  await check(/week without/)
  async function check(pattern) {
    assert.match((await read()).attention, pattern)
  }
  async function terminal(feature, outcome, days) {
    await sql(
      "INSERT INTO ai_reporting_event(installation_id,id,kind,hour,received_at,feature,outcome,model_id) VALUES(?,?,'job_terminal',?,?,?,?,'local')",
      a.installationId,
      randomUUID(),
      (now - days * day) / 3600000,
      now,
      feature,
      outcome,
    )
  }
  for (let n = 0; n < 3; n++) await terminal('AI-01', 'failed', 1)
  await terminal('AI-02', 'completed', 0)
  await check(/AI feature/)
  await terminal('AI-01', 'completed', 0)
  await check(/week without/)
})

test('a success in the same hour clears failures, and a crash is an accepted reason', async (t) => {
  const { computer, read } = await fixture(t)
  const a = await computer('a')
  for (let n = 0; n < 3; n++) await a.action('import_failed', 0, { reason: 'password_protected' })
  assert.match((await read()).attention, /Document import failed/)
  await a.action('document_imported', 0)
  assert.equal((await read()).attention, null)
  for (let n = 0; n < 3; n++) await a.action('bundle_failed', 0, { reason: 'crashed' })
  assert.match((await read()).attention, /Bundle building failed/)
  await assert.rejects(a.action('bundle_failed', 0, { reason: 'Synthetic v Example.pdf' }))
})

test('an installer request is never shown as still to come once the app is in use', async (t) => {
  const { computer, read } = await fixture(t)
  const installer = async () =>
    (await read()).journey.find((step) => step.label === 'Asked for the installer').missing
  assert.equal(await installer(), 'Not yet')
  const a = await computer('a')
  await a.action('app_started', 0)
  assert.equal(await installer(), 'Not recorded')
})

test('foreground time displays complete minutes without inflating short sessions', async () => {
  const { foregroundTime } = await import('../app/utils/foreground-time.ts')
  assert.equal(foregroundTime(0), 'Not recorded')
  assert.equal(foregroundTime(59), 'Less than 1 min')
  assert.equal(foregroundTime(60), '1 min')
  assert.equal(foregroundTime(3599), '59 min')
  assert.equal(foregroundTime(3600), '1 hr 0 min')
  assert.equal(foregroundTime(4981), '1 hr 23 min')
})

test('paid users never fill missing milestones and every milestone opens its own cohort', async (t) => {
  const { db, now, sql, computer } = await fixture(t)
  await sql("UPDATE user SET created_at=?,email_verified=1 WHERE id='u'", now - day)
  await sql(
    `INSERT INTO licence_purchase (id,account_id,buyer_id,plan_id,plan_revision,plan_name,unit_price,quantity,status,created_at,expires_at)
    SELECT 'purchase','a','u',id,1,name,100,1,'paid',?,? FROM licence_plan LIMIT 1`,
    now - day,
    now + day,
  )
  const overview = () => overviewUsage(db, now, now - 7 * day)
  assert.deepEqual(
    (await overview()).funnel.filter((step) => step.count).map((step) => step.stage),
    ['Signed up', 'Email confirmed', 'Paid'],
  )
  await sql(
    "INSERT INTO licence_trial(account_id,started_by_user_id,started_at,expires_at) VALUES ('a','u',?,?),('b','u',?,?)",
    now - day,
    now + day,
    now - day,
    now + day,
  )
  const device = await computer('a')
  await device.action('bundle_saved', 0)
  const { funnel } = await overview()
  assert.deepEqual(
    funnel.filter((step) => step.count).map((step) => step.stage),
    ['Signed up', 'Email confirmed', 'Started a trial', 'Saved a bundle', 'Paid'],
  )
  for (const { stage, count } of funnel) {
    const list = await listCustomers(db, '', 1, undefined, now, undefined, { stage, days: '7' })
    assert.equal(list.customers.length, count, stage)
  }
})

test('personal activity isolates viewers and workspaces and counts each IST day once', async (t) => {
  const { db, now, computer } = await fixture(t)
  const a = await computer('a')
  await a.action('matter_created', 30)
  await a.action('matter_created', 29)
  await a.action('document_imported', 0)
  await (await computer('a')).action('bundle_completed', 0)
  await (await computer('b')).action('bundle_completed', 1)
  assert.deepEqual(await personalUsage(db, 'a', 'u', now), {
    activeDays: 2,
    matters: 1,
    documents: 1,
    bundles: 1,
  })
  assert.deepEqual(await personalUsage(db, 'a', 'other', now), {
    activeDays: 0,
    matters: 0,
    documents: 0,
    bundles: 0,
  })
})
