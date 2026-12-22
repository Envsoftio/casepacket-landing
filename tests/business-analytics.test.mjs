import assert from 'node:assert/strict'
import test from 'node:test'
import { generateKeyPairSync } from 'node:crypto'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { indiaDay } from '../lib/ai-reporting-retention.ts'
import { businessAnalytics, businessFilters } from '../server/utils/business-analytics.ts'
import { websiteTraffic } from '../server/utils/website-traffic.ts'
import { acquisitionChannel } from '../shared/acquisition.ts'
import { businessRate } from '../app/utils/business-rate.ts'

const day = 86400000
const now = Date.UTC(2026, 11, 23, 12)
async function setup(t) {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  const sql = (sql, ...args) => db.execute({ sql, args })
  const report = (days = 30, kind = 'all') => businessAnalytics(db, { days, kind }, now)
  return { sql, report }
}

test('business filters reject unsupported keys, arrays and scope changes', () => {
  assert.deepEqual(businessFilters({}), { days: 30, kind: 'all' })
  for (const q of [{ days: '31' }, { days: ['30'] }, { kind: 'company' }, { email: 'test' }])
    assert.throws(() => businessFilters(q))
  assert.equal(acquisitionChannel('cp_12_linkedin_h2'), 'linkedin')
  assert.equal(acquisitionChannel('li_doc_a'), 'linkedin')
  assert.equal(acquisitionChannel('search'), 'search')
  assert.equal(businessRate(0, 0), '—')
  assert.equal(businessRate(1, 3), '33.3%')
})

test('workspace funnel counts trials and activity once across members and multiple devices', async (t) => {
  const { sql, report } = await setup(t)
  const start = now - 9 * day
  await sql(
    `INSERT INTO user(id,name,email,email_verified,signup_account_type,signup_account_id,signup_source,created_at)
  VALUES ('owner','Owner','owner@example.test',1,'organisation','firm','cp_42_youtube',?),
    ('member','Member','member@example.test',1,NULL,NULL,NULL,?),
    ('staff','Staff','staff@example.test',1,'personal',NULL,NULL,?),
    ('solo','Solo','solo@example.test',0,'personal',NULL,NULL,?)`,
    start,
    start,
    start,
    now,
  )
  await sql(
    "INSERT INTO staff_access(user_id,role,active,created_at) VALUES ('staff','super_admin',1,1)",
  )
  await sql(
    "INSERT INTO customer_account(id,name,account_type,created_at) VALUES('firm','Example','organisation',?)",
    start,
  )
  await sql("INSERT INTO licence_trial VALUES ('firm','member',?,?)", start, start + 7 * day)
  for (const id of ['one', 'two']) {
    await sql(
      "INSERT INTO desktop_download(id,account_id,user_id,platform,version,requested_at) VALUES (?,'firm','owner','macos-arm64','1.2.3',?)",
      id,
      start,
    )
    await sql(
      "INSERT INTO ai_reporting_installation(id,account_id,user_id,enabled,consent_version,updated_at,app_platform,app_version) VALUES (?,'firm','member',1,1,?,'macos-arm64','1.2.3')",
      id,
      start,
    )
    await sql(
      "INSERT INTO desktop_activity_total VALUES (?,'bundle_saved',1,?,?)",
      id,
      start + day,
      start + day,
    )
    await sql(
      "INSERT INTO ai_reporting_event(installation_id,id,model_id,kind,feature,hour,received_at) VALUES (?,'event','none','app_feature','bundle_saved',?,?)",
      id,
      (start + day) / 3600000,
      start + day,
    )
    await sql(
      "INSERT INTO desktop_activity_day VALUES (?,'app_started',1,?)",
      id,
      indiaDay(start) + 1,
    )
  }
  const result = await report()
  assert.equal(result.cohorts.length, 2)
  const row = result.cohorts[0]
  assert.equal(row.source, 'cp_42_youtube')
  assert.equal(row.trials, 1)
  assert.equal(row.downloads, 1)
  assert.equal(row.saved, 1)
  assert.equal(row.built, 0)
  assert.equal(row.qualified, 1)
  assert.equal(result.calendar.at(-9).active, 1)
  assert.deepEqual(result.versions, [
    { platform: 'macos-arm64', version: '1.2.3', devices: 2, workspaces: 1 },
  ])
  assert.deepEqual(result.retention, [
    { day: 1, eligible: 1, returned: 1 },
    { day: 7, eligible: 1, returned: 0 },
    { day: 30, eligible: 0, returned: 0 },
  ])
  assert.equal(result.health[0].reason, 'Trial ended unpaid')
  assert.equal((await report(30, 'personal')).cohorts.length, 1)
  assert.equal((await report(7, 'organisation')).cohorts.length, 0)
  await sql('UPDATE ai_reporting_event SET hour=?', now / 3600000)
  assert.equal((await report()).cohorts[0].qualified, 0)
  await sql('UPDATE licence_trial SET started_at=?,expires_at=?', now - day, now + 6 * day)
  assert.equal((await report()).retention[0].eligible, 0)
  await sql('UPDATE licence_trial SET expires_at=?', now + day)
  assert.equal((await report()).health[0].reason, 'Trial ends soon')
})

test('revenue uses capture time, final discounted totals and lifetime order rank', async (t) => {
  const { sql, report } = await setup(t)
  await sql(
    "INSERT INTO user(id,name,email,email_verified,signup_account_type,signup_account_id,created_at) VALUES('u','U','u@example.test',1,'personal','a',?)",
    now - 20 * day,
  )
  await sql(
    "INSERT INTO customer_account(id,name,account_type,personal_owner_user_id,created_at) VALUES('a','A','personal','u',?)",
    now - 20 * day,
  )
  await sql("INSERT INTO licence_trial VALUES('a','u',?,?)", now - 19 * day, now - 12 * day)
  for (const [id, status, age, total] of [
    ['old', 'paid', 13, null],
    ['new', 'paid', 10, 12000],
    ['pending', 'pending', 1, 40000],
    ['expired', 'expired', 2, 50000],
  ]) {
    await sql(
      `INSERT INTO licence_purchase(id,account_id,buyer_id,plan_id,plan_revision,plan_name,unit_price,quantity,status,created_at,expires_at,total_amount)
    SELECT ?,'a','u',id,1,'Solo',10000,2,?,?,?,? FROM licence_plan LIMIT 1`,
      id,
      status,
      now - age * day,
      now + day,
      total,
    )
  }
  await sql(
    `INSERT INTO licence_term(id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at,purchase_id)
    VALUES('p','a',1,?,?,'purchase','new','test','u',?,'new')`,
    now + day,
    now + 6 * day,
    now - day,
  )
  const recent = await report(7)
  assert.deepEqual(recent.plans, [
    { name: 'Solo', amount: 12000, orders: 1, initial: 0, initialAmount: 0 },
  ])
  assert.equal(recent.calendar.at(-2).amount, 12000)
  assert.equal(recent.health[0].reason, 'Paid access ends soon')
  const month = await report()
  assert.equal(month.plans[0].amount, 32000)
  assert.equal(month.plans[0].initial, 1)
  assert.equal(month.paying, 1)
  assert.equal(month.estimated, 1)
  assert.equal(month.cohorts[0].maturedPaid, 1)
  assert.equal(month.cohorts[0].buyers, 1)
  assert.equal((await report(30, 'organisation')).plans.length, 0)
})

test('GA4 requests use read-only scope and only return public aggregates', async () => {
  assert.deepEqual(await websiteTraffic(7, {}), { status: 'unconfigured' })
  const env = {
    CASEPACKET_GA4_PROPERTY_ID: '123',
    CASEPACKET_GA4_CLIENT_EMAIL: 'reader@example.test',
    CASEPACKET_GA4_PRIVATE_KEY: generateKeyPairSync('rsa', {
      modulusLength: 2048,
    }).privateKey.export({ format: 'pem', type: 'pkcs8' }),
  }
  const requests = []
  const report = (label, n) => ({
    rows: [{ dimensionValues: [{ value: label }], metricValues: [{ value: String(n) }] }],
  })
  const data = await websiteTraffic(7, env, async (url, init) => {
    requests.push([url, init])
    return requests.length === 1
      ? Response.json({ access_token: 'secret' })
      : Response.json({
          reports: [
            report('Organic Search', 15),
            report('Organic Search', 3),
            report('Organic Search', 2),
            report('/internal/private-id', 2),
            report('personal@example.test', 1),
          ],
        })
  })
  assert.equal(data.status, 'ready')
  assert.equal(
    JSON.parse(Buffer.from(requests[0][1].body.get('assertion').split('.')[1], 'base64url')).scope,
    'https://www.googleapis.com/auth/analytics.readonly',
  )
  assert.equal(
    requests[1][0],
    'https://analyticsdata.googleapis.com/v1beta/properties/123:batchRunReports',
  )
  assert.equal(JSON.parse(requests[1][1].body).requests[0].dateRanges[0].startDate, '6daysAgo')
  assert.deepEqual(data.channels, [{ label: 'Organic Search', count: 15, demos: 3, clicks: 2 }])
  assert.doesNotMatch(JSON.stringify(data), /private-id|example.test|secret/)
  assert.deepEqual(
    await websiteTraffic(30, env, async () => {
      throw Error('secret')
    }),
    { status: 'unavailable' },
  )
})
