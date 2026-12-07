import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { allowAuthRequest } from '../lib/account-auth-limits.ts'
import { canonicalEmail, normaliseEmail } from '../lib/email-address.ts'
import {
  checkMailDns,
  isTemporaryDomain,
  refusesTemporarySignIn,
} from '../server/utils/email-domain-policy.ts'
import { personalTrialAlreadyUsed } from '../server/utils/licence-trials.ts'
import { emailTypo } from '../app/utils/email-typo.ts'

test('email normalisation preserves the login but canonicalises trial aliases', () => {
  assert.equal(normaliseEmail(' User+tag@Bücher.DE ').email, 'user+tag@xn--bcher-kva.de')
  assert.equal(normaliseEmail('user@example.com/path'), null)
  assert.equal(canonicalEmail(' A.B+one@GOOGLEMAIL.COM '), 'ab@gmail.com')
  assert.equal(canonicalEmail('a.b+two@example.net'), 'a.b@example.net')
  assert.equal(emailTypo('me@gmial.com'), 'me@gmail.com')
  assert.equal(emailTypo('me@gmail.com'), null)
})

test('mail DNS accepts MX or address fallback, rejects null MX and NXDOMAIN, and allows transient errors', async () => {
  const error = (code) => async () => {
    throw Object.assign(new Error(code), { code })
  }
  const resolver = {
    resolveMx: async () => [],
    resolve4: async () => [],
    resolve6: async () => [],
  }
  assert.equal(
    await checkMailDns('mx.example', {
      ...resolver,
      resolveMx: async () => [{ exchange: 'mx.example', priority: 1 }],
    }),
    true,
  )
  assert.equal(
    await checkMailDns('a.example', {
      ...resolver,
      resolveMx: error('ENODATA'),
      resolve4: async () => ['192.0.2.42'],
    }),
    true,
  )
  assert.equal(
    await checkMailDns('null.example', {
      ...resolver,
      resolveMx: async () => [{ exchange: '.', priority: 0 }],
    }),
    false,
  )
  assert.equal(
    await checkMailDns('absent.example', { ...resolver, resolveMx: error('ENOTFOUND') }),
    false,
  )
  assert.equal(
    await checkMailDns('timeout.example', { ...resolver, resolveMx: error('ETIMEOUT') }),
    true,
  )
})

test('rule precedence, paid exception, domain-only records, and trial aliases on a migrated database', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'casepacket-email-policy-'))
  const url = `file:${join(directory, 'portal.db')}`
  const db = createClient({ url })
  const second = createClient({ url })
  t.after(() => {
    second.close()
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      `INSERT INTO user (id, name, email, canonical_email) VALUES
      ('staff', 'Staff', 'staff@example.net', 'staff@example.net'),
      ('payer', 'Payer', 'payer@temporary.example', 'payer@temporary.example'),
      ('starter', 'Starter', 'a.b+1@gmail.com', 'ab@gmail.com'),
      ('alias', 'Alias', 'ab+2@googlemail.com', 'ab@gmail.com')`,
      "INSERT INTO customer_account (id, name, account_type, created_at) VALUES ('trial', 'Trial', 'personal', 0), ('firm', 'Firm', 'organisation', 0)",
      "INSERT INTO account_membership (account_id, user_id, role, created_at) VALUES ('firm','payer','member',0)",
      "INSERT INTO licence_trial (account_id, started_by_user_id, started_at, expires_at) VALUES ('trial','starter',0,1)",
      `INSERT INTO email_domain_rule (domain, rule, reason, created_by_user_id, created_at)
      VALUES ('allowed.temporary.example','allow','False positive','staff',0),
      ('xn--bcher-kva.de','block','Disposable service','staff',0)`,
    ],
    'write',
  )
  const domains = new Set(['temporary.example'])
  assert.equal(await isTemporaryDomain(db, 'temporary.example', domains), true)
  assert.equal(await isTemporaryDomain(second, 'x.temporary.example', domains), true)
  assert.equal(await isTemporaryDomain(db, 'allowed.temporary.example', domains), false)
  assert.equal(await isTemporaryDomain(db, 'xn--bcher-kva.de', domains), true)
  assert.equal(await refusesTemporarySignIn(db, 'payer@temporary.example', domains), true)
  const refusal = (await db.execute('SELECT domain, reason FROM email_domain_refusal')).rows[0]
  assert.deepEqual(refusal, { domain: 'temporary.example', reason: 'temporary' })
  await db.execute(`INSERT INTO licence_term (id, account_id, seat_quantity, starts_at, ends_at, source,
    reference, reason, created_by_user_id, created_at) VALUES
    ('term','firm',2,0,9999999999999,'purchase','test','test','staff',0)`)
  assert.equal(await refusesTemporarySignIn(db, 'payer@temporary.example', domains), false)
  assert.equal(await refusesTemporarySignIn(db, 'new@allowed.temporary.example', domains), false)
  assert.equal(await personalTrialAlreadyUsed(db, 'alias'), true)
  const before = {
    NODE_ENV: process.env.NODE_ENV,
    CASEPACKET_TRIAL_PER_INBOX: process.env.CASEPACKET_TRIAL_PER_INBOX,
  }
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  process.env.CASEPACKET_TRIAL_PER_INBOX = 'false'
  process.env.NODE_ENV = 'development'
  assert.equal(await personalTrialAlreadyUsed(db, 'alias'), false)
  assert.equal(await personalTrialAlreadyUsed(db, 'starter'), true)
  process.env.NODE_ENV = 'production'
  assert.equal(await personalTrialAlreadyUsed(db, 'alias'), true)

  for (const [action, limit, duration] of [
    ['signup', 5, 3600000],
    ['verification', 5, 3600000],
    ['signin', 10, 900000],
  ]) {
    for (let index = 0; index < limit; index++) {
      assert.ok(
        await allowAuthRequest(
          index % 2 ? second : db,
          action,
          '192.0.2.1',
          'example@gmail.com',
          'secret',
          0,
        ),
      )
    }
    assert.equal(
      await allowAuthRequest(second, action, '192.0.2.1', 'example@gmail.com', 'secret', 0),
      false,
    )
    assert.ok(
      await allowAuthRequest(db, action, '192.0.2.1', 'example@gmail.com', 'secret', duration),
    )
  }

  // Without a client address, development applies only the email limit; production shares one bucket.
  const signups = async (environment, prefix, count) => {
    process.env.NODE_ENV = environment
    const results = []
    for (let index = 0; index < count; index++) {
      results.push(
        await allowAuthRequest(db, 'signup', 'unknown', `${prefix}${index}@gmail.com`, 'secret', 0),
      )
    }
    return results
  }
  assert.deepEqual(await signups('development', 'local', 7), Array(7).fill(true))
  for (let index = 0; index < 5; index++) {
    assert.ok(await allowAuthRequest(db, 'signup', 'unknown', 'same@gmail.com', 'secret', 0))
  }
  assert.equal(
    await allowAuthRequest(db, 'signup', 'unknown', 'same@gmail.com', 'secret', 0),
    false,
  )
  assert.equal((await signups('production', 'hosted', 6)).filter(Boolean).length, 5)
})
