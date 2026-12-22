import assert from 'node:assert/strict'
import { createHmac, generateKeyPairSync, sign, verify } from 'node:crypto'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { classifyFailure } from '../server/utils/application-error.ts'
import { handlePaymentWebhook, reservePurchase } from '../server/utils/licence-purchases.ts'
import {
  listDesktopTrialWorkspaces,
  listFirmTrialParticipants,
} from '../server/utils/licence-trials.ts'
import { listLicencePlans, staffPlan } from '../server/utils/licence-plans.ts'
import { issueDesktopLicence } from '../server/utils/desktop-licence.ts'
import { workspaceDesktopAccess } from '../server/utils/workspace-access.ts'
import {
  createComputerChallenge,
  listComputers,
  removeComputer,
  approveComputerReplacement,
} from '../server/utils/licence-computers.ts'
import {
  changeLicenceTerm,
  changeOrganisationSeat,
  currentLicenceTerm,
  endLicenceSeat,
} from '../server/utils/licence-terms.ts'
import { fileDatabase } from './file-database.mjs'

const oneDay = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 11, 5)
const term = {
  action: 'grant',
  seatQuantity: 1,
  startsAt: now,
  endsAt: now + 20 * oneDay,
  reference: 'pilot',
  reason: 'Synthetic term',
}

async function fixture(t, file = false) {
  const key = generateKeyPairSync('ed25519')
  const env = {
    CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY_ID: 'test-licensing',
    CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY: key.privateKey.export({ format: 'pem', type: 'pkcs8' }),
    CASEPACKET_LICENCE_OFFLINE_DAYS: '14',
    CASEPACKET_LICENCE_TRIALS_ENABLED: 'true',
  }
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key]
    process.env[key] = value
    t.after(() =>
      previous === undefined ? delete process.env[key] : (process.env[key] = previous),
    )
  }
  const open = file
    ? fileDatabase(t, 'licence-').open
    : () => {
        const client = createClient({ url: 'file::memory:' })
        t.after(() => client.close())
        return client
      }
  const db = open()
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      `INSERT INTO user (id,email,name) VALUES ('staff','staff@example.test','Staff'),('owner','owner@example.test','Owner'),
      ('a','a@example.test','A'),('b','b@example.test','B'),('billing','billing@example.test','Billing')`,
      `INSERT INTO customer_account (id,name,account_type,created_at) VALUES ('personal','Personal','personal',1),
      ('firm','Firm','organisation',1),('extra','Extra','organisation',1)`,
      `INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES ('personal','owner','owner',1),
      ('firm','owner','owner',1),('firm','a','member',1),('firm','b','member',1),('firm','billing','billing_manager',1),('extra','owner','owner',1)`,
    ],
    'write',
  )
  const claims = (grant) => {
    const [header, payload, signature] = grant.split('.')
    assert.equal(JSON.parse(Buffer.from(header, 'base64url')).typ, 'casepacket-licence+jwt')
    assert.ok(
      verify(
        null,
        Buffer.from(`${header}.${payload}`),
        key.publicKey,
        Buffer.from(signature, 'base64url'),
      ),
    )
    return JSON.parse(Buffer.from(payload, 'base64url'))
  }
  const machine = generateKeyPairSync('ed25519')
  async function proof(accountId, userId, at, computer = machine, database = db) {
    const { x } = computer.publicKey.export({ format: 'jwk' })
    const challenge = await createComputerChallenge(
      database,
      accountId,
      userId,
      { publicKey: x, platform: 'macos-arm64' },
      at,
    )
    return {
      challengeId: challenge.challengeId,
      signature: sign(null, Buffer.from(challenge.payload), computer.privateKey).toString(
        'base64url',
      ),
    }
  }
  const issue = async (accountId, userId, action, at, computer = machine, database = db) =>
    issueDesktopLicence(
      database,
      accountId,
      userId,
      action,
      await proof(accountId, userId, at, computer, database),
      at,
    )
  return { db, open, claims, issue, proof }
}

test('dashboard activation follows workspace trial eligibility across roles and accounts', async (t) => {
  const { db, issue } = await fixture(t)
  const access = (id, userId, role) =>
    workspaceDesktopAccess(db, { id, accountType: 'organisation', role }, userId, now + 1)
  assert.equal((await access('firm', 'owner', 'owner')).canActivateDesktop, true)
  assert.equal((await issue('firm', 'a', 'activate', now)).status, 'active')
  const participant = await access('firm', 'a', 'member')
  assert.equal(participant.canActivateDesktop, true)
  assert.equal(participant.canActivateDesktopTrial, false)
  const guest = await access('firm', 'b', 'member')
  assert.equal(guest.trialAccess.canJoin, true)
  assert.equal(guest.canActivateDesktop, true)
  for (const blocked of [
    await access('firm', 'billing', 'billing_manager'),
    await access('extra', 'owner', 'owner'),
  ]) {
    assert.equal(blocked.canActivateDesktop, false)
    assert.equal(blocked.canActivateDesktopTrial, false)
    assert.equal(blocked.trial, null)
    assert.equal(blocked.firmTrial, null)
  }
})

test('disabled trials do not offer activation or interrupt an existing participant', async (t) => {
  const { db, issue } = await fixture(t)
  const account = { id: 'personal', accountType: 'personal', role: 'owner' }
  assert.equal((await issue('firm', 'a', 'activate', now)).status, 'active')
  process.env.CASEPACKET_LICENCE_TRIALS_ENABLED = 'false'
  const unavailable = await workspaceDesktopAccess(db, account, 'owner', now)
  assert.equal(unavailable.canActivateDesktop, false)
  assert.equal(unavailable.trial, null)
  const member = { id: 'firm', accountType: 'organisation', role: 'member' }
  const active = await workspaceDesktopAccess(db, member, 'a', now + 1)
  assert.equal(active.canActivateDesktop, true)
  assert.equal(active.trial.status, 'active')
})

test('workspace shows the purchased term over trial history only while the term is current', async (t) => {
  const { db } = await fixture(t)
  const account = { id: 'personal', accountType: 'personal', role: 'owner' }
  const overview = (at) => workspaceDesktopAccess(db, account, 'owner', at)
  await db.execute({
    sql: "INSERT INTO licence_trial (account_id,started_by_user_id,started_at,expires_at) VALUES ('personal','owner',?,?)",
    args: [now - 6 * oneDay, now + oneDay],
  })
  await db.execute({
    sql: `INSERT INTO licence_term (id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at)
      VALUES ('purchase','personal',1,?,?,'purchase','receipt','Test purchase','owner',?)`,
    args: [now, term.endsAt, now - 1],
  })
  assert.equal((await overview(now - 1)).trial.status, 'active')
  for (const at of [now, now + 2 * oneDay]) {
    const result = await overview(at)
    assert.deepEqual(result.licenceTerm, { endsAt: term.endsAt, hasSeat: true })
    assert.equal(result.canActivateDesktop, true)
    assert.equal(result.trial, null)
    assert.equal(result.canActivateDesktopTrial, false)
    assert.equal(result.licenceEnded, false)
  }
  const expired = await overview(term.endsAt)
  assert.equal(expired.licenceTerm, null)
  assert.equal(expired.licenceEnded, true)
  assert.equal(expired.canActivateDesktop, false)
  assert.equal(expired.trial, null)
})

test('workspace distinguishes a current firm licence from an individual seat', async (t) => {
  const { db } = await fixture(t)
  const account = { id: 'firm', accountType: 'organisation', role: 'member' }
  assert.equal((await workspaceDesktopAccess(db, account, 'a', now)).trialAccess.canStart, true)
  await changeLicenceTerm(db, 'firm', 'staff', term, now)
  await changeOrganisationSeat(db, 'firm', 'owner', { action: 'assign', userId: 'a' }, now)
  for (const user of ['a', 'b']) {
    const result = await workspaceDesktopAccess(db, account, user, now)
    assert.equal(result.licenceTerm.hasSeat, user === 'a')
    assert.equal(result.canActivateDesktop, user === 'a')
    assert.equal(result.firmTrial, null)
    assert.equal(result.canActivateDesktopTrial, false)
  }
})

test('staff-granted personal licence has an automatic seat and a bounded signed deadline', async (t) => {
  const { db, claims, issue } = await fixture(t)
  const { id } = await changeLicenceTerm(db, 'personal', 'staff', term, now)
  const result = await issue('personal', 'owner', 'refresh', now)
  assert.equal(result.status, 'active')
  assert.equal(result.expiresAt, now + 14 * oneDay)
  const signed = claims(result.grant)
  assert.equal(signed.kind, 'licence')
  assert.equal(signed.version, 4)
  assert.equal(signed.assignmentGeneration, 1)
  assert.equal(signed.exp * 1000, result.expiresAt)
  assert.equal(signed.termEndsAt, term.endsAt)
  const shorter = await changeLicenceTerm(
    db,
    'personal',
    'staff',
    { ...term, action: 'revise', previousId: id, endsAt: now + oneDay },
    now,
  )
  const revised = await issue('personal', 'owner', 'refresh', now)
  assert.equal(revised.expiresAt, now + oneDay)
  assert.equal(claims(revised.grant).termEndsAt, now + oneDay)
  assert.equal(await currentLicenceTerm(db, 'personal', now + oneDay), null)
  await changeLicenceTerm(
    db,
    'personal',
    'staff',
    { action: 'revoke', previousId: shorter.id, reason: 'Synthetic revocation' },
    now,
  )
  assert.equal((await issue('personal', 'owner', 'refresh', now)).status, 'term_ended')
  assert.equal(
    (await db.execute("SELECT COUNT(*) AS n FROM licence_term WHERE account_id='personal'")).rows[0]
      .n,
    3,
  )
})

test('only one member can take the last seat, and reassignment and removal end refresh', async (t) => {
  const { db, open, claims, issue, proof } = await fixture(t, true)
  const other = open()
  await changeLicenceTerm(db, 'firm', 'staff', term, now)
  assert.equal((await issue('firm', 'a', 'refresh', now)).status, 'no_seat')
  await assert.rejects(
    changeOrganisationSeat(db, 'firm', 'billing', { action: 'assign', userId: 'a' }, now),
    { code: 'ACCESS_DENIED' },
  )
  const outcomes = await Promise.allSettled([
    changeOrganisationSeat(db, 'firm', 'owner', { action: 'assign', userId: 'a' }, now),
    changeOrganisationSeat(other, 'firm', 'owner', { action: 'assign', userId: 'b' }, now),
  ])
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1)
  const holder = outcomes[0].status === 'fulfilled' ? 'a' : 'b'
  const next = holder === 'a' ? 'b' : 'a'
  assert.equal(claims((await issue('firm', holder, 'refresh', now)).grant).assignmentGeneration, 1)
  await changeOrganisationSeat(
    db,
    'firm',
    'owner',
    { action: 'reassign', userId: next, previousUserId: holder },
    now + 1,
  )
  assert.equal((await issue('firm', holder, 'refresh', now + 1)).status, 'assignment_removed')
  await changeOrganisationSeat(
    db,
    'firm',
    'owner',
    { action: 'reassign', userId: holder, previousUserId: next },
    now + 2,
  )
  assert.equal(
    claims((await issue('firm', holder, 'refresh', now + 3)).grant).assignmentGeneration,
    3,
  )
  const pendingProof = await proof('firm', holder, now + 4)
  const tx = await db.transaction('write')
  try {
    await endLicenceSeat(tx, 'firm', holder, now + 4)
    await tx.execute({
      sql: "DELETE FROM account_membership WHERE account_id='firm' AND user_id=?",
      args: [holder],
    })
    await tx.commit()
  } finally {
    tx.close()
  }
  await assert.rejects(issueDesktopLicence(db, 'firm', holder, 'refresh', pendingProof, now + 5), {
    code: 'ACCESS_DENIED',
  })
})

test('first desktop activation starts a seven-day trial by default and retries preserve it', async (t) => {
  const { db, claims, issue } = await fixture(t)
  assert.equal((await issue('personal', 'owner', 'refresh', now)).status, 'no_seat')
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM licence_trial')).rows[0].n, 0)
  process.env.CASEPACKET_LICENCE_TRIALS_ENABLED = 'false'
  assert.equal((await issue('personal', 'owner', 'activate', now)).status, 'trial_ended')
  delete process.env.CASEPACKET_LICENCE_TRIALS_ENABLED
  const first = await issue('personal', 'owner', 'activate', now)
  assert.equal(claims(first.grant).kind, 'trial')
  assert.equal(first.expiresAt, now + 7 * oneDay)
  assert.equal(
    (await issue('personal', 'owner', 'refresh', now + oneDay)).expiresAt,
    first.expiresAt,
  )
  assert.equal(
    (await issue('personal', 'owner', 'activate', now + oneDay)).expiresAt,
    first.expiresAt,
  )
  await db.execute("UPDATE customer_account SET account_type = 'personal' WHERE id = 'extra'")
  assert.equal((await issue('extra', 'owner', 'activate', now + 1000)).status, 'trial_ended')
  const {
    rows: [record],
  } = await db.execute('SELECT * FROM licence_trial')
  assert.deepEqual(
    { ...record },
    {
      account_id: 'personal',
      started_by_user_id: 'owner',
      started_at: now,
      expires_at: first.expiresAt,
    },
  )
  assert.equal(
    (
      await db.execute(
        "SELECT COUNT(*) AS n FROM audit_event WHERE event_type='licence_trial.start'",
      )
    ).rows[0].n,
    1,
  )
})

test('a computer challenge rejects a forged signature, a replay, and expiry', async (t) => {
  const { db, proof } = await fixture(t)
  await changeLicenceTerm(db, 'personal', 'staff', term, now)
  const challenge = await proof('personal', 'owner', now)
  const bad = { ...challenge, signature: Buffer.alloc(64).toString('base64url') }
  await assert.rejects(issueDesktopLicence(db, 'personal', 'owner', 'refresh', bad, now), {
    code: 'ACCESS_DENIED',
  })
  assert.equal(
    (await issueDesktopLicence(db, 'personal', 'owner', 'refresh', challenge, now)).status,
    'active',
  )
  await assert.rejects(issueDesktopLicence(db, 'personal', 'owner', 'refresh', challenge, now), {
    code: 'ACCESS_DENIED',
  })
  const expired = await proof('personal', 'owner', now)
  await assert.rejects(
    issueDesktopLicence(db, 'personal', 'owner', 'refresh', expired, now + 5 * 60_000),
    { code: 'ACCESS_DENIED' },
  )
})

test('a paid holder can register two computers and only one can take the last slot', async (t) => {
  const { db, open, issue, proof, claims } = await fixture(t, true)
  const other = open()
  await changeLicenceTerm(db, 'personal', 'staff', term, now)
  const devices = Array.from({ length: 3 }, () => generateKeyPairSync('ed25519'))
  const first = await issue('personal', 'owner', 'refresh', now, devices[0])
  assert.equal(claims(first.grant).installationKey.length, 43)
  const second = await proof('personal', 'owner', now, devices[1])
  const third = await proof('personal', 'owner', now, devices[2])
  const results = await Promise.allSettled([
    issueDesktopLicence(db, 'personal', 'owner', 'refresh', second, now),
    issueDesktopLicence(other, 'personal', 'owner', 'refresh', third, now),
  ])
  assert.equal(
    results.filter((result) => result.status === 'fulfilled' && result.value.status === 'active')
      .length,
    1,
  )
  assert.equal((await listComputers(db, 'personal', 'owner', false)).length, 2)
  const loser = results[0].status === 'fulfilled' && results[0].value.status === 'active' ? 2 : 1
  assert.equal(
    (await issue('personal', 'owner', 'refresh', now, devices[loser])).status,
    'computer_limit',
  )
})

test('trial computer removal blocks refresh and a replacement allowance can be reviewed by staff', async (t) => {
  const { db, issue } = await fixture(t)
  const prior = process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS
  process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS = '1'
  t.after(() =>
    prior === undefined
      ? delete process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS
      : (process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS = prior),
  )
  const devices = Array.from({ length: 3 }, () => generateKeyPairSync('ed25519'))
  assert.equal((await issue('personal', 'owner', 'activate', now, devices[0])).status, 'active')
  assert.equal(
    (await issue('personal', 'owner', 'refresh', now, devices[1])).status,
    'computer_limit',
  )
  const [first] = await listComputers(db, 'personal', 'owner', false)
  await assert.rejects(removeComputer(db, 'personal', 'owner', first.id, {}, now + 1), {
    code: 'ACCESS_DENIED',
  })
  await removeComputer(db, 'personal', 'owner', first.id, { recentlySignedIn: true }, now + 1)
  assert.equal(
    (await issue('personal', 'owner', 'refresh', now + 2, devices[0])).status,
    'computer_limit',
  )
  assert.equal((await issue('personal', 'owner', 'refresh', now + 2, devices[1])).status, 'active')
  const [second] = await listComputers(db, 'personal', 'owner', false)
  await removeComputer(db, 'personal', 'owner', second.id, { recentlySignedIn: true }, now + 3)
  assert.equal(
    (await issue('personal', 'owner', 'refresh', now + 4, devices[2])).status,
    'computer_limit',
  )
  await approveComputerReplacement(db, 'personal', 'staff', 'owner', 'Synthetic review', now + 5)
  assert.equal((await issue('personal', 'owner', 'refresh', now + 6, devices[2])).status, 'active')
})

test('a trial owner who signs in on a new computer moves the trial there within the replacement budget', async (t) => {
  const { db, issue } = await fixture(t)
  const prior = process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS
  process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS = '1'
  t.after(() =>
    prior === undefined
      ? delete process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS
      : (process.env.CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS = prior),
  )
  const devices = Array.from({ length: 3 }, () => generateKeyPairSync('ed25519'))
  const first = await issue('personal', 'owner', 'activate', now, devices[0])
  assert.equal(first.status, 'active')
  // A background refresh never moves the trial.
  assert.equal(
    (await issue('personal', 'owner', 'refresh', now + 1, devices[1])).status,
    'computer_limit',
  )
  const moved = await issue('personal', 'owner', 'activate', now + 2, devices[1])
  assert.equal(moved.status, 'active')
  assert.equal(moved.expiresAt, first.expiresAt)
  const computers = await listComputers(db, 'personal', 'owner', false)
  assert.equal(computers.length, 1)
  const {
    rows: [retired],
  } = await db.execute(
    "SELECT removal_reason FROM licence_computer WHERE removed_at IS NOT NULL AND grant_kind='trial'",
  )
  assert.match(String(retired.removal_reason), /another computer/)
  // The replaced computer cannot refresh or take the trial back with its old key.
  for (const action of ['refresh', 'activate'])
    assert.equal(
      (await issue('personal', 'owner', action, now + 3, devices[0])).status,
      'computer_limit',
    )
  // The replacement budget still applies.
  assert.equal(
    (await issue('personal', 'owner', 'activate', now + 4, devices[2])).status,
    'computer_limit',
  )
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM licence_trial')).rows[0].n, 1)
})

async function signedCheckout(t) {
  const context = await fixture(t)
  const { db } = context
  const env = {
    RAZORPAY_KEY_ID: 'rzp_test_fixture',
    RAZORPAY_KEY_SECRET: 'key-fixture',
    RAZORPAY_WEBHOOK_SECRET: 'webhook-fixture',
  }
  for (const [name, value] of Object.entries(env)) {
    const previous = process.env[name]
    t.after(() =>
      previous === undefined ? delete process.env[name] : (process.env[name] = previous),
    )
    process.env[name] = value
  }

  const links = new Map()
  const provider = t.mock.method(globalThis, 'fetch', async (url) => {
    const link = links.get(url)
    assert.ok(link, 'Only synthetic payment links are fetched')
    return Response.json(link)
  })
  const terms = async (accountId) =>
    (
      await db.execute({
        sql: 'SELECT * FROM licence_term WHERE account_id=? ORDER BY starts_at, created_at, id',
        args: [accountId],
      })
    ).rows
  async function reserve(accountId, quantity = accountId === 'personal' ? 2 : 3) {
    const plan = (
      await listLicencePlans(db, accountId === 'personal' ? 'personal' : 'organisation')
    ).map(staffPlan)[0]
    const purchase = await reservePurchase(db, accountId, 'owner', {
      planId: plan.id,
      revision: plan.revision,
      quantity,
    })
    const paidAt = Math.ceil(purchase.created_at / 1000) * 1000 + 1000
    const key = links.size + 1
    const link = { id: 'plink_fixture' + key, reference_id: purchase.id }
    links.set('https://api.razorpay.com/v1/payment_links/' + link.id, {
      ...link,
      amount: purchase.total_amount,
      currency: 'INR',
      status: 'paid',
      amount_paid: purchase.total_amount,
      payments: [
        {
          status: 'captured',
          amount: purchase.total_amount,
          payment_id: 'pay_fixture' + key,
          created_at: paidAt / 1000,
        },
      ],
    })
    const bytes = Buffer.from(
      JSON.stringify({
        event: 'payment_link.paid',
        payload: { payment_link: { entity: link } },
      }),
    )
    const signature = createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(bytes).digest('hex')
    return {
      paidAt,
      webhook: (signed = signature) => handlePaymentWebhook(db, bytes, signed),
      purchased: async () =>
        (await terms(accountId)).find((row) => row.purchase_id === purchase.id),
    }
  }
  return { ...context, provider, terms, reserve }
}

test('signed payment starts immediately, ends the current staff grant and revokes overlapping scheduled staff access', async (t) => {
  const { db, claims, issue, provider, terms, reserve } = await signedCheckout(t)
  const before = Math.floor(Date.now() / 1000) * 1000
  const grant = (startsAt, endsAt) =>
    changeLicenceTerm(db, 'personal', 'staff', { ...term, startsAt, endsAt }, before)
  const running = await grant(before - oneDay, before + 5 * oneDay)
  const scheduled = await grant(before + 6 * oneDay, before + 10 * oneDay)
  const later = await grant(before + 60 * oneDay, before + 90 * oneDay)
  assert.equal(
    (await issue('personal', 'owner', 'activate', before)).expiresAt,
    before + 5 * oneDay,
  )
  const payment = await reserve('personal')
  await assert.rejects(
    payment.webhook('0'.repeat(64)),
    (error) => classifyFailure(error) === 'ACCESS_DENIED',
  )
  assert.equal(provider.mock.callCount(), 0)
  assert.equal(await payment.purchased(), undefined)
  assert.deepEqual(await payment.webhook(), { received: true })
  const bought = await payment.purchased()
  const all = await terms('personal')
  assert.equal(bought.source, 'purchase')
  assert.equal(bought.starts_at, payment.paidAt)
  assert.equal((await currentLicenceTerm(db, 'personal', payment.paidAt)).id, bought.id)
  assert.equal(all.find(({ id }) => id === running.id).ends_at, before + 5 * oneDay)
  const ended = all.find((row) => row.supersedes_id === running.id)
  assert.equal(ended.ends_at, payment.paidAt)
  assert.equal(ended.revoked_at, null)
  assert.equal(ended.created_by_user_id, 'owner')
  const revoked = all.find((row) => row.supersedes_id === scheduled.id)
  assert.ok(revoked.revoked_at > 0)
  assert.equal(revoked.created_by_user_id, 'owner')
  assert.ok(!all.some((row) => row.supersedes_id === later.id))

  const result = await issue('personal', 'owner', 'refresh', payment.paidAt)
  assert.equal(result.status, 'active')
  const grantClaims = claims(result.grant)
  assert.equal(grantClaims.kind, 'licence')
  assert.equal(grantClaims.version, 4)
  assert.ok(result.expiresAt > before + 5 * oneDay)

  const audit = async () =>
    (
      await db.execute({
        sql: "SELECT event_type,actor_user_id FROM audit_event WHERE actor_user_id='owner' AND event_type IN ('licence_term.revise','licence_term.revoke','licence_purchase.paid') ORDER BY event_type",
      })
    ).rows.map((row) => [row.event_type, row.actor_user_id])
  const events = await audit()
  assert.deepEqual(events, [
    ['licence_purchase.paid', 'owner'],
    ['licence_term.revise', 'owner'],
    ['licence_term.revoke', 'owner'],
  ])
  assert.deepEqual(await payment.webhook(), { received: true })
  assert.equal(provider.mock.callCount(), 1)
  assert.deepEqual(await terms('personal'), all)
  assert.deepEqual(await audit(), events)
})

test('early renewal preserves paid days and ignores a staff term beyond the renewal window', async (t) => {
  const { db, terms, reserve } = await signedCheckout(t)
  const first = await reserve('personal')
  await first.webhook()
  const existing = await first.purchased()
  const far = await changeLicenceTerm(db, 'personal', 'staff', {
    ...term,
    startsAt: existing.ends_at + 45 * oneDay,
    endsAt: existing.ends_at + 60 * oneDay,
  })
  const renewal = await reserve('personal')
  await renewal.webhook()
  const bought = await renewal.purchased()
  assert.equal(bought.starts_at, existing.ends_at)
  assert.ok(bought.ends_at < existing.ends_at + 45 * oneDay)
  assert.ok(!(await terms('personal')).some((row) => row.supersedes_id === far.id))
})

test('a purchase with fewer seats than assigned waits for the staff grant and records why', async (t) => {
  const { db, terms, reserve } = await signedCheckout(t)
  const at = Date.now()
  const { id } = await changeLicenceTerm(
    db,
    'firm',
    'staff',
    {
      ...term,
      seatQuantity: 4,
      startsAt: at - oneDay,
      endsAt: at + 5 * oneDay,
    },
    at,
  )
  for (const userId of ['owner', 'a', 'b', 'billing']) {
    await changeOrganisationSeat(db, 'firm', 'owner', { action: 'assign', userId }, at)
  }
  const payment = await reserve('firm')
  await payment.webhook()
  assert.equal((await payment.purchased()).starts_at, at + 5 * oneDay)
  assert.equal((await currentLicenceTerm(db, 'firm', payment.paidAt)).id, id)
  assert.ok(!(await terms('firm')).some((row) => row.supersedes_id === id))
  const {
    rows: [event],
  } = await db.execute(
    "SELECT actor_user_id,event_detail FROM audit_event WHERE event_type='licence_purchase.deferred_for_assigned_seats'",
  )
  assert.equal(event.actor_user_id, 'owner')
  assert.deepEqual(JSON.parse(event.event_detail), {
    assigned: 4,
    quantity: 3,
    startsAt: at + 5 * oneDay,
  })
})

test('seats beyond the paid quantity lose desktop access, most recent assignment first', async (t) => {
  const { db, issue } = await fixture(t)
  await changeLicenceTerm(
    db,
    'firm',
    'staff',
    { ...term, seatQuantity: 3, endsAt: now + 5 * oneDay },
    now,
  )
  for (const [offset, userId] of ['owner', 'a', 'b'].entries()) {
    await changeOrganisationSeat(db, 'firm', 'owner', { action: 'assign', userId }, now + offset)
  }
  // A renewal for fewer seats than are assigned takes effect when the first term ends.
  await db.execute({
    sql: `INSERT INTO licence_term (id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at)
      VALUES ('smaller','firm',2,?,?,'staff_grant','renewal','Synthetic smaller renewal','staff',?)`,
    args: [now + 5 * oneDay, now + 30 * oneDay, now],
  })
  const computers = Object.fromEntries(
    ['owner', 'a', 'b'].map((userId) => [userId, generateKeyPairSync('ed25519')]),
  )
  const at = now + 6 * oneDay
  for (const userId of ['owner', 'a', 'b']) {
    assert.equal(
      (await issue('firm', userId, 'refresh', now + 10, computers[userId])).status,
      'active',
    )
  }
  assert.equal((await issue('firm', 'owner', 'refresh', at, computers.owner)).status, 'active')
  assert.equal((await issue('firm', 'a', 'refresh', at, computers.a)).status, 'active')
  assert.equal((await issue('firm', 'b', 'refresh', at, computers.b)).status, 'no_seat')
  const account = { id: 'firm', accountType: 'organisation', role: 'member' }
  assert.equal((await workspaceDesktopAccess(db, account, 'b', at)).licenceTerm.hasSeat, false)
  await changeOrganisationSeat(db, 'firm', 'owner', { action: 'revoke', userId: 'a' }, at)
  assert.equal((await workspaceDesktopAccess(db, account, 'b', at + 1)).licenceTerm.hasSeat, true)
  assert.equal((await issue('firm', 'b', 'refresh', at + 1, computers.b)).status, 'active')
  assert.equal(
    (await issue('firm', 'a', 'refresh', at + 1, computers.a)).status,
    'assignment_removed',
  )
})

test('firm trials start with a member, reserve one owner place and admit two others atomically', async (t) => {
  const { db, open, issue, proof } = await fixture(t, true)
  const second = open()
  await db.batch(
    [
      "UPDATE user SET canonical_email = 'owner@gmail.com' WHERE id = 'owner'",
      "INSERT INTO user (id, name, email, canonical_email) VALUES ('c','C','c@example.test','c@example.test'), ('alias','Alias','owner+2@gmail.com','owner@gmail.com')",
      "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES ('firm','c','admin',1)",
      "UPDATE account_membership SET user_id='alias' WHERE account_id='extra' AND role='owner'",
      "INSERT INTO licence_trial (account_id,started_by_user_id,started_at,expires_at) VALUES ('personal','a',1,2)",
    ],
    'write',
  )
  assert.equal((await issue('firm', 'billing', 'activate', now)).status, 'no_seat')
  const firstMachine = generateKeyPairSync('ed25519')
  const first = await issue('firm', 'a', 'activate', now, firstMachine)
  assert.equal(first.status, 'active')
  assert.equal(first.expiresAt, now + 7 * oneDay)
  assert.equal((await issue('extra', 'alias', 'activate', now + 1)).status, 'trial_ended')

  const guests = ['b', 'c']
  const machines = guests.map(() => generateKeyPairSync('ed25519'))
  const challenges = [
    await proof('firm', guests[0], now + 1000, machines[0], db),
    await proof('firm', guests[1], now + 1000, machines[1], second),
  ]
  const attempts = await Promise.all(
    challenges.map((challenge, index) =>
      issueDesktopLicence(
        index ? second : db,
        'firm',
        guests[index],
        'activate',
        challenge,
        now + 1000,
      ),
    ),
  )
  assert.deepEqual(attempts.map((result) => result.status).sort(), ['active', 'trial_full'])
  const fullGuest = guests[attempts.findIndex((result) => result.status === 'trial_full')]
  const blocked = await workspaceDesktopAccess(
    db,
    { id: 'firm', accountType: 'organisation', role: fullGuest === 'c' ? 'admin' : 'member' },
    fullGuest,
    now + 1500,
  )
  assert.equal(blocked.trialAccess.full, true)
  assert.equal(blocked.canActivateDesktop, false)
  const owner = await issue('firm', 'owner', 'activate', now + 2000)
  assert.equal(owner.status, 'active')
  assert.equal(owner.expiresAt, first.expiresAt)
  const participants = await listFirmTrialParticipants(db, 'firm')
  assert.equal(participants.length, 3)
  assert.ok(participants.some(({ id }) => id === 'owner'))
  const activeComputers = () =>
    db.execute(
      "SELECT user_id,scope_id FROM licence_computer WHERE account_id='firm' AND removed_at IS NULL ORDER BY user_id",
    )
  assert.equal((await activeComputers()).rows.length, 3)
  assert.equal(new Set((await activeComputers()).rows.map((row) => row.scope_id)).size, 3)

  const replacement = generateKeyPairSync('ed25519')
  assert.equal((await issue('firm', 'a', 'activate', now + 3000, replacement)).status, 'active')
  assert.equal(
    (await issue('firm', 'a', 'refresh', now + 4000, firstMachine)).status,
    'computer_limit',
  )
  assert.equal((await activeComputers()).rows.length, 3)

  const claims = await listDesktopTrialWorkspaces(db, fullGuest, now + 4000)
  assert.equal(claims.workspaces.firm.expiresAt, first.expiresAt)
  assert.equal(claims.workspaces.firm.participant, false)
  assert.equal(claims.workspaces.firm.full, true)
  const removedProof = await proof('firm', 'a', now + 5000, replacement)
  await db.execute("DELETE FROM account_membership WHERE account_id='firm' AND user_id='a'")
  await assert.rejects(issueDesktopLicence(db, 'firm', 'a', 'refresh', removedProof, now + 5000))
  assert.equal((await listDesktopTrialWorkspaces(db, 'a', now + 5000)).workspaces.firm, undefined)
  assert.equal(
    (await issue('firm', fullGuest, 'activate', now + 6000, machines[guests.indexOf(fullGuest)]))
      .status,
    'active',
  )
})
