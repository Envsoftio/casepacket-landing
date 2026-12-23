import assert from 'node:assert/strict'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { signupOverview } from '../server/utils/signup-overview.ts'

test('signup overview counts distinct customers by period, records funnel progress, and finds large unpaid firms', async (t) => {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  await db.batch(
    [
      `INSERT INTO user (id,name,email,email_verified,created_at,signup_account_type,signup_account_id,signup_team_size) VALUES
      ('solo','Solo','solo@example.test',1,100,'personal','solo-account',NULL),
      ('unpaid','Unpaid','unpaid@example.test',1,105,'organisation','unpaid-account','11+'),
      ('paid','Paid','paid@example.test',1,110,'organisation','paid-account','11+'),
      ('member','Member','member@example.test',1,120,NULL,NULL,NULL),
      ('pending','Pending','pending@example.test',0,130,NULL,NULL,NULL),
      ('old','Outside window','old@example.test',1,49,'organisation','old-account','11+'),
      ('future','Future','future@example.test',1,201,'personal',NULL,NULL),
      ('staff','Staff','staff@example.test',1,125,'personal',NULL,NULL)`,
      "INSERT INTO staff_access (user_id, role, created_at) VALUES ('staff','super_admin',125)",
      `INSERT INTO customer_account (id,account_type,name,created_at) VALUES
      ('solo-account','personal','Solo Workspace',100),
      ('unpaid-account','organisation','Unpaid Chambers',105),
      ('paid-account','organisation','Paid Chambers',110),
      ('old-account','organisation','Older Chambers',49)`,
      `INSERT INTO oauth_refresh_token (id,token,client_id,user_id,scopes,created_at,expires_at) VALUES
      ('r1','token1','casepacket-desktop','solo','["profile"]',110,300),
      ('r2','token2','casepacket-desktop','solo','["profile"]',115,300)`,
      `INSERT INTO oauth_access_token (id,token,client_id,user_id,scopes,created_at,expires_at) VALUES
      ('a1','access1','casepacket-desktop','unpaid','["profile"]',115,300)`,
      `INSERT INTO licence_trial (account_id,started_by_user_id,started_at,expires_at) VALUES
      ('solo-account','solo',120,250), ('unpaid-account','member',130,260)`,
      `INSERT INTO licence_purchase (id,account_id,buyer_id,plan_id,plan_revision,plan_name,unit_price,quantity,status,created_at,expires_at)
      SELECT 'purchase','paid-account','paid',id,1,name,100,1,'paid',145,200 FROM licence_plan LIMIT 1`,
      `INSERT INTO licence_term (id,account_id,seat_quantity,starts_at,ends_at,source,reference,reason,created_by_user_id,created_at)
      VALUES ('term','paid-account',1,150,250,'purchase','receipt','fixture','paid',145)`,
    ],
    'write',
  )
  await db.execute(
    "UPDATE user SET signup_source='cp_1_linkedin', signup_entry='guide', signup_cta='hero' WHERE id IN ('unpaid','paid','staff','pending','future','old')",
  )
  const overview = await signupOverview(db, 50, 200)
  assert.deepEqual(overview.origins, [
    { source: 'cp_1_linkedin', entry: 'guide', cta: 'hero', verified: 2, activated: 1, paid: 1 },
    { source: 'unknown', entry: 'unknown', cta: 'unknown', verified: 1, activated: 1, paid: 0 },
  ])
  assert.deepEqual(overview.signups, { personal: 1, organisation: 2, unrecorded: 2 })
  assert.deepEqual(overview.funnel, {
    signedUp: 5,
    verified: 4,
    desktopSignIn: 2,
    trialStarted: 2,
    paid: 1,
  })
  assert.deepEqual(overview.firmsToContact, [{ id: 'unpaid-account', name: 'Unpaid Chambers' }])
  assert.deepEqual((await signupOverview(db, 0, 200)).firmsToContact, [
    { id: 'unpaid-account', name: 'Unpaid Chambers' },
    { id: 'old-account', name: 'Older Chambers' },
  ])
  assert.deepEqual((await signupOverview(db, 160, 200)).funnel, {
    signedUp: 0,
    verified: 0,
    desktopSignIn: 0,
    trialStarted: 0,
    paid: 0,
  })
})
