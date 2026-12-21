import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@libsql/client'
import {
  findUpcomingCustomerTrial,
  listCustomers,
  listCustomerTrials,
} from '../server/utils/customer-directory.ts'

test('customer directory filters safely, counts memberships, and pages without repeats', async () => {
  const db = createClient({ url: 'file::memory:' })
  try {
    await db.executeMultiple(`CREATE TABLE audit_event(actor_user_id,event_type);
 CREATE TABLE licence_computer(user_id,registered_at);
 CREATE TABLE licence_purchase(buyer_id,status,created_at,paid_from);
 CREATE TABLE ai_reporting_daily_usage(installation_id,day,feature,requested,terminal,executed);
 CREATE TABLE ai_reporting_installation(id,enabled,feature_activity,user_id,account_id,first_reported_at,first_opened_at,first_matter_seen_at,state_received_at,state_sequence,matters,matters_archived,matters_ever_created,pages,bundles,documents);
 CREATE TABLE desktop_activity_total(installation_id,action,count,first_at,last_at);
 CREATE TABLE desktop_activity_day(installation_id,day);
 CREATE TABLE ai_reporting_event(installation_id,reason,hour,feature,kind,outcome,executed);`)

    await db.execute(
      'CREATE TABLE user (id TEXT PRIMARY KEY, name TEXT, email TEXT, email_verified INTEGER, created_at INTEGER, signup_account_type TEXT, signup_team_size TEXT, contact_mobile TEXT,confirmed_at INTEGER,desktop_sign_in_at INTEGER)',
    )
    await db.execute('CREATE TABLE account_membership (account_id TEXT, user_id TEXT)')
    await db.execute('CREATE TABLE staff_access (user_id TEXT PRIMARY KEY, active INTEGER)')
    await db.execute('CREATE TABLE customer_account (id TEXT PRIMARY KEY, name TEXT)')
    await db.execute(
      'CREATE TABLE licence_trial (account_id TEXT PRIMARY KEY, started_by_user_id TEXT, started_at INTEGER, expires_at INTEGER)',
    )
    for (let index = 0; index < 27; index++) {
      const id = `user_${String(index).padStart(2, '0')}`
      await db.execute({
        sql: 'INSERT INTO user (id, name, email, email_verified, created_at) VALUES (?, ?, ?, ?, ?)',
        args: [id, `Customer ${index}`, `customer${index}@example.test`, index % 2, index],
      })
    }
    await db.execute("INSERT INTO account_membership VALUES ('a', 'user_26'), ('b', 'user_26')")
    await db.execute(
      "INSERT INTO user (id, name, email, email_verified, created_at) VALUES ('staff', 'Staff', 'staff@example.test', 1, 28)",
    )
    await db.execute("INSERT INTO staff_access VALUES ('staff', 1)")

    await db.execute("INSERT INTO customer_account VALUES ('a', 'Solo'), ('old', 'Former firm')")
    await db.execute(
      "INSERT INTO licence_trial VALUES ('a', 'user_26', 100, 200), ('old', 'user_01', 10, 100), ('staff-account', 'staff', 100, 200)",
    )

    await db.execute(
      "UPDATE user SET signup_account_type='organisation', signup_team_size='11+', contact_mobile='+919876543210' WHERE id='user_26'",
    )
    await db.execute("UPDATE user SET signup_account_type='personal' WHERE id='user_01'")
    const firms = await listCustomers(db, '', 1, 'used', 100, 'organisation')
    assert.equal(firms.customers.length, 1)
    assert.equal(firms.customers[0].signupType, 'organisation')
    assert.equal(firms.customers[0].teamSize, '11+')
    assert.equal(firms.customers[0].mobile, '+919876543210')
    assert.deepEqual(
      (await listCustomers(db, '', 1, undefined, 100, 'personal')).customers.map(({ id }) => id),
      ['user_01'],
    )
    assert.deepEqual(
      (await listCustomers(db, 'Customer 0', 1, undefined, 100, 'unrecorded')).customers.map(
        ({ id }) => id,
      ),
      ['user_00'],
    )

    const first = await listCustomers(db, '', 1)
    const second = await listCustomers(db, '', 2)
    assert.equal(first.customers.length, 25)
    assert.equal(first.hasMore, true)
    assert.equal(first.customers[0].id, 'user_26')
    assert.equal(first.customers[0].accountCount, 2)
    assert.deepEqual(
      second.customers.map((customer) => customer.id),
      ['user_01', 'user_00'],
    )
    assert.equal(second.hasMore, false)
    assert.equal(
      new Set([...first.customers, ...second.customers].map((customer) => customer.id)).size,
      27,
    )

    const filtered = await listCustomers(db, 'CUSTOMER26@EXAMPLE.TEST', 1)
    assert.deepEqual(
      filtered.customers.map((customer) => customer.id),
      ['user_26'],
    )
    const trialUsers = await listCustomers(db, '', 1, 'used', 100)
    assert.deepEqual(
      trialUsers.customers.map(({ id, trialStatus }) => ({ id, trialStatus })),
      [
        { id: 'user_26', trialStatus: 'active' },
        { id: 'user_01', trialStatus: 'expired' },
      ],
    )
    assert.equal(second.customers[1].trialStatus, 'unused')
    assert.deepEqual((await listCustomers(db, 'customer0@example.test', 1, 'used')).customers, [])
    assert.deepEqual(await listCustomerTrials(db, 'user_01', 100), [
      {
        accountId: 'old',
        accountName: 'Former firm',
        startedAt: 10,
        expiresAt: 100,
        status: 'expired',
      },
    ])
    assert.deepEqual(await listCustomerTrials(db, 'user_00'), [])
    assert.deepEqual((await listCustomers(db, "' OR 1=1 --", 1)).customers, [])

    const cutoff = 100 + 7 * 24 * 60 * 60 * 1000
    await db.execute({
      sql: `INSERT INTO licence_trial VALUES
        ('another', 'user_26', 10, ?), ('boundary', 'user_04', 10, ?),
        ('after-boundary', 'user_05', 10, ?), ('sooner', 'user_02', 10, 150)`,
      args: [cutoff + 1, cutoff, cutoff + 1],
    })

    const upcoming = await listCustomers(db, '', 1, 'ending-soon', 100)
    assert.deepEqual(upcoming.trialSummary, { total: 6, active: 5, endingSoon: 3 })
    assert.ok(upcoming.customers.every(({ trialEndingSoon }) => trialEndingSoon))
    assert.deepEqual(
      upcoming.customers.map(({ id, trialExpiresAt, activeTrialCount }) => ({
        id,
        trialExpiresAt,
        activeTrialCount,
      })),
      [
        { id: 'user_02', trialExpiresAt: 150, activeTrialCount: 1 },
        { id: 'user_26', trialExpiresAt: 200, activeTrialCount: 2 },
        { id: 'user_04', trialExpiresAt: cutoff, activeTrialCount: 1 },
      ],
    )
    const active = await listCustomers(db, '', 1, 'active', 100)
    assert.deepEqual(
      active.customers.map(({ id }) => id),
      ['user_02', 'user_26', 'user_04', 'user_05'],
    )
    assert.equal(active.customers.find(({ id }) => id === 'user_05')?.trialEndingSoon, false)
    const expired = await listCustomers(db, 'Customer 1', 1, 'used', 100)
    assert.equal(expired.customers.find(({ id }) => id === 'user_01')?.trialEndingSoon, false)
    const upcomingSearch = await listCustomers(db, 'Customer 5', 1, 'ending-soon', 100)
    assert.deepEqual(upcomingSearch.customers, [])
    assert.deepEqual(upcomingSearch.trialSummary, upcoming.trialSummary)
    assert.deepEqual(await findUpcomingCustomerTrial(db, 'user_26', 100), {
      email: 'customer26@example.test',
      expiresAt: 200,
    })
    assert.deepEqual(await findUpcomingCustomerTrial(db, 'user_04', 100), {
      email: 'customer4@example.test',
      expiresAt: cutoff,
    })
    for (const id of ['user_00', 'user_01', 'user_05', 'staff']) {
      assert.equal(await findUpcomingCustomerTrial(db, id, 100), null)
    }
  } finally {
    db.close()
  }
})
