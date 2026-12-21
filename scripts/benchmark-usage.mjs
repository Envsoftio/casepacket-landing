// Run from the portal root. All synthetic rows live in an isolated memory database.
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { listCustomers } from '../server/utils/customer-directory.ts'
import { overviewUsage, readUsage, timeline, usageSql } from '../server/utils/customer-usage.ts'
import { indiaDay } from '../lib/ai-reporting-retention.ts'
const db = createClient({ url: 'file::memory:' })
await migrate(drizzle(db), { migrationsFolder: './drizzle' })
const now = Date.now()
await db.executeMultiple(`
WITH RECURSIVE seq(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM seq WHERE x<5000)
INSERT INTO user(id,name,email,email_verified,created_at) SELECT 'p'||x,'Test '||x,x||'@example.test',1,${now}-86400000 FROM seq;
INSERT INTO customer_account(id,name,account_type,created_at) VALUES('firm','Synthetic firm','organisation',1);
INSERT INTO account_membership(account_id,user_id,role,created_at) SELECT 'firm',id,'member',1 FROM user;
INSERT INTO ai_reporting_installation(id,account_id,user_id,enabled,diagnostics,feature_activity,consent_version,updated_at,first_reported_at)
SELECT id,'firm',id,1,1,1,1,${now},${now} FROM user;
WITH RECURSIVE seq(x) AS (VALUES(0) UNION ALL SELECT x+1 FROM seq WHERE x<89)
INSERT INTO desktop_activity_day SELECT id,'active_hour',2,${indiaDay(now)}-x FROM user CROSS JOIN seq;
INSERT INTO desktop_activity_total SELECT id,'active_hour',180,${now}-89*86400000,${now} FROM user;
ANALYZE;`)
console.log(
  (
    await db.execute(
      'EXPLAIN QUERY PLAN ' +
        usageSql(now) +
        ' SELECT * FROM people ORDER BY last_used DESC LIMIT 25',
    )
  ).rows
    .map((r) => r.detail)
    .join('\n'),
)
for (const [name, run] of Object.entries({
  directory: () => listCustomers(db, '', 1),
  attention: () => listCustomers(db, '', 1, undefined, now, undefined, { attention: '1' }),
  overview: () => overviewUsage(db, now, 0),
  customer: () => readUsage(db, 'p1', 90),
  timeline: () => timeline(db, 'p1', ''),
})) {
  const times = []
  for (let i = 0; i < 4; i++) {
    const start = performance.now()
    await run()
    times.push(Math.round(performance.now() - start))
  }
  console.log(name, times)
}
db.close()
