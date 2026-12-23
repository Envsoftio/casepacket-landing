import type { Client } from '@libsql/client'
import { indiaDay } from '../../lib/ai-reporting-retention.ts'
const day = 86400000
export const stages = [
  'Signed up',
  'Email confirmed',
  'Opened the app',
  'Created a matter',
  'Built a bundle',
  'Saved a bundle',
  'Paid',
]
// These are independent observations. Never fill a missing activity from payment
// or a later step. The directory uses the same predicates for drill-downs.
export const milestones = [
  ['Signed up', '1'],
  ['Email confirmed', 'email_verified=1'],
  ['Requested installer', 'EXISTS(SELECT 1 FROM desktop_download d WHERE d.user_id=people.id)'],
  ['Opened the app', 'opened IS NOT NULL OR first_app_started IS NOT NULL'],
  ['Started a trial', 'first_trial IS NOT NULL'],
  ['Created a matter', 'first_matter_created IS NOT NULL'],
  ['Imported a document', 'first_document_imported IS NOT NULL'],
  ['Built a bundle', 'first_bundle_completed IS NOT NULL'],
  ['Saved a bundle', 'first_bundle_saved IS NOT NULL'],
  ['Paid', 'paid_at IS NOT NULL'],
] as const
export const activities = ['Active', 'Quiet', 'Stopped', 'Never used']
export const sorts = {
  lastUsed: 'last_used',
  matters: 'matters',
  bundles: 'bundles',
  name: 'name COLLATE NOCASE',
  stage: 'step',
  joined: 'created_at',
  trial: 'next_expiry',
}
export type Options = {
  sort?: keyof typeof sorts
  direction?: 'asc' | 'desc'
  activity?: string
  attention?: string
  stage?: string
  days?: string
  action?: string
}
const actions = [
  'app_started',
  'matter_created',
  'document_imported',
  'bundle_completed',
  'bundle_saved',
  'ocr_completed',
  'matter_restored',
]
// Reports carry only the clock hour. A success in the same hour as a failure counts as recovery, so
// someone who retried and succeeded is not flagged.
export function usageSql(now: number, scope = '1') {
  const ago = (days: number) => now - day * days
  return `WITH computers AS MATERIALIZED (SELECT i.* FROM ai_reporting_installation i WHERE ${scope} AND NOT EXISTS(SELECT 1 FROM staff_access WHERE user_id=i.user_id)),
 devices AS (SELECT i.*,max(t.last_at) last_used,min(t.first_at) first_use,
 ${actions.map((a) => `sum(t.count) filter(where action='${a}') ${a},min(t.first_at) filter(where action='${a}') first_${a},max(t.last_at) filter(where action='${a}') last_${a}`).join(',')}
 FROM computers i LEFT JOIN desktop_activity_total t ON t.installation_id=i.id GROUP BY i.id),
 usage AS (SELECT user_id,max(last_used) last_used,min(first_use) first_use,min(first_reported_at) first_report,min(first_opened_at) opened,
 sum(coalesce(matters,matter_created)) matters,sum(matters_archived) archived,sum(coalesce(matters_ever_created,matter_created)) ever,
 sum(coalesce(documents,document_imported)) documents,sum(pages) pages,sum(max(coalesce(bundle_completed,0),coalesce(bundles,0))) filter(where bundle_completed is not null or bundles is not null) bundles,
 max(matters IS NULL) partial,max(state_sequence) capable,min(first_matter_seen_at) snapshot,
 ${actions.map((a) => `min(first_${a}) first_${a},max(last_${a}) last_${a}`).join(',')}
 FROM devices GROUP BY user_id),
 failures AS (SELECT i.user_id,e.feature,max(e.hour)*3600000 failed_at FROM ai_reporting_event e JOIN computers i ON i.id=e.installation_id
 WHERE e.reason IS NOT NULL AND e.hour>=${Math.ceil(ago(7) / 3600000)} GROUP BY i.user_id,e.feature HAVING count(*)>=3),
 ai_problems AS (
 SELECT i.user_id,e.feature FROM ai_reporting_event e JOIN computers i ON i.id=e.installation_id
 WHERE e.kind='job_terminal' AND e.outcome IN ('failed','completed') AND e.hour>=${Math.ceil(ago(7) / 3600000)}
 GROUP BY i.user_id,e.feature HAVING count(*) filter(where e.outcome='failed')>=3
 AND max(e.hour) filter(where e.outcome='failed')>coalesce(max(e.hour) filter(where e.outcome='completed'),-1)),
 app_problems AS (SELECT f.user_id,min(case feature when 'bundle_failed' then 'Bundle building' when 'ocr_failed' then 'Text recognition' else 'Document import' end) problem
 FROM failures f JOIN usage g USING(user_id) WHERE failed_at>coalesce(case feature when 'bundle_failed' then last_bundle_completed when 'ocr_failed' then last_ocr_completed else last_document_imported end,-1) GROUP BY f.user_id),
 stuck AS (SELECT user_id,coalesce(min(problem),'An AI feature') problem FROM (
 SELECT user_id,problem FROM app_problems UNION ALL SELECT user_id,NULL FROM ai_problems
 ) GROUP BY user_id),
 facts AS (SELECT u.id,u.name,u.email,u.email_verified,u.confirmed_at,u.created_at,u.signup_team_size,u.signup_account_type,u.contact_mobile,g.*,problem,
 (SELECT count(*) FROM account_membership m WHERE m.user_id=u.id) account_count,
 t.*,p.paid_at,coalesce(opened,first_use,first_report,c.registered,u.desktop_sign_in_at) seen,
 case when first_report is null and exists(select 1 from audit_event e where e.actor_user_id=u.id and e.event_type='ai_reporting.deleted') then 1 else 0 end deleted
 FROM user u LEFT JOIN usage g ON g.user_id=u.id LEFT JOIN stuck ON stuck.user_id=u.id
 LEFT JOIN (SELECT user_id,min(registered_at) registered FROM licence_computer GROUP BY user_id)c ON c.user_id=u.id
 LEFT JOIN (SELECT started_by_user_id,min(started_at) first_trial,max(expires_at) last_expiry,min(expires_at) filter(where expires_at>${now}) next_expiry,count(*) filter(where expires_at>${now}) active_count FROM licence_trial GROUP BY started_by_user_id)t ON t.started_by_user_id=u.id
 LEFT JOIN (SELECT buyer_id,min(coalesce(paid_from,created_at)) paid_at FROM licence_purchase WHERE status='paid' GROUP BY buyer_id)p ON p.buyer_id=u.id
 WHERE NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=u.id)),
 steps AS (SELECT *,case when first_bundle_saved is not null then 5 when bundles>0 then 4 when ever>0 or matters>0 or archived>0 or first_matter_restored is not null then 3 when seen is not null then 2 when email_verified=1 then 1 else 0 end step,
 case when last_used>=${ago(7)} then 'Active' when last_used>=${ago(30)} then 'Quiet' when last_used is not null then 'Stopped' else 'Never used' end activity FROM facts),
 people AS (SELECT *,case
 when problem is not null then problem||' failed at least three times this week.'
 when next_expiry<=${ago(-7)} and last_used>=${ago(14)} then 'Trial ends within a week and they recently used the app.'
 when created_at>=${ago(60)} and step=1 and confirmed_at<=${ago(2)} then 'Confirmed their email but haven’t opened the app.'
 when created_at>=${ago(60)} and step=2 and seen<=${ago(3)} and deleted=0 then 'Opened the app '||cast((${now}-seen)/86400000 as integer)||' days ago, no matter reported yet.'
 when created_at>=${ago(60)} and step=3 and capable is not null and bundles=0 and coalesce(first_matter_created,first_matter_restored,snapshot)<=${ago(7)} then 'Has had a matter for a week without building a bundle.'
 when last_used between ${ago(60)} and ${ago(14)} and exists(select distinct d.day from desktop_activity_day d join ai_reporting_installation i on i.id=d.installation_id where i.user_id=steps.id limit 1 offset 2) then 'Used the app on at least three days, then stopped for two weeks.'
 end attention FROM steps)`
}
function number(v: unknown) {
  return v == null ? null : Number(v)
}
export function summary(r: Record<string, unknown>) {
  return {
    stage: stages[Number(r.step)],
    activity: String(r.activity),
    attention: r.attention ? String(r.attention) : null,
    lastUsed: number(r.last_used),
    matters: number(r.matters),
    documents: number(r.documents),
    bundles: number(r.bundles),
    ever: number(r.ever),
    archived: number(r.archived),
    pages: number(r.pages),
    partial: Boolean(r.partial),
    paid: r.paid_at != null,
    deleted: Boolean(r.deleted),
    reported: r.first_report != null,
  }
}
export async function overviewUsage(db: Client, now: number, since: number) {
  const today = indiaDay(now)
  const [people, periods] = await db.batch(
    [
      usageSql(now) +
        ` SELECT id,name,attention,last_used,created_at,${milestones.map(([, predicate], index) => `(${predicate}) AS milestone_${index}`).join(',')} FROM people ORDER BY last_used DESC,id`,
      `WITH periods(n) AS (VALUES(1),(7),(30))
 SELECT n,count(distinct case when d.day>${today}-n then i.user_id end) current,count(distinct case when d.day<=${today}-n then i.user_id end) previous FROM periods LEFT JOIN desktop_activity_day d ON d.day BETWEEN ${today}+1-2*n AND ${today} LEFT JOIN ai_reporting_installation i ON i.id=d.installation_id AND NOT EXISTS(SELECT 1 FROM staff_access WHERE user_id=i.user_id) GROUP BY n ORDER BY n`,
    ],
    'read',
  )
  const cohort = people!.rows.filter(
    (r) => Number(r.created_at) >= since && Number(r.created_at) <= now,
  )
  return {
    attention: people!.rows
      .filter((r) => r.attention)
      .slice(0, 8)
      .map((r) => ({
        id: String(r.id),
        name: String(r.name),
        attention: String(r.attention),
        lastUsed: number(r.last_used),
      })),
    periods: periods!.rows.map((r) => ({
      days: Number(r.n),
      current: Number(r.current),
      previous: Number(r.previous),
    })),
    funnel: milestones.map(([stage], index) => ({
      stage,
      count: cohort.filter((r) => r[`milestone_${index}`] === 1).length,
    })),
  }
}

export async function readUsage(db: Client, id: string, days: number, now = Date.now()) {
  const today = indiaDay(now)
  const source = ' FROM ai_reporting_installation i '
  const query = (sql: string) => db.execute({ sql, args: [id] })
  const [result, computers, activity, ai, accounts, downloads] = await Promise.all([
    query(usageSql(now, 'i.user_id=?1') + ' SELECT * FROM people WHERE id=?1'),
    query(
      `SELECT a.name,i.app_platform,i.app_version,i.first_reported_at,i.last_reported_at,i.first_opened_at ${source} JOIN customer_account a ON a.id=i.account_id WHERE i.user_id=? AND first_reported_at IS NOT NULL ORDER BY last_reported_at DESC`,
    ),
    query(
      `SELECT d.day,d.action,sum(d.count) n ${source} JOIN desktop_activity_day d ON i.id=d.installation_id WHERE i.user_id=? AND d.day BETWEEN ${today - days + 1} AND ${today} GROUP BY d.day,d.action ORDER BY d.day`,
    ),
    query(
      `SELECT d.feature,sum(requested) n,sum(failed) failures,max(d.day) latest ${source} JOIN ai_reporting_daily_usage d ON i.id=d.installation_id WHERE i.user_id=? AND d.day>=${Math.floor(now / day) - Math.min(days, 90) + 1} GROUP BY d.feature`,
    ),
    query(
      "SELECT a.name FROM customer_account a JOIN account_membership m ON m.account_id=a.id WHERE m.user_id=? AND a.account_type='organisation'",
    ),
    query('SELECT min(requested_at) at_time FROM desktop_download WHERE user_id=?'),
  ])
  const r = result.rows[0]
  if (!r) return null
  const daily = Array.from({ length: days }, (_, index) => ({
    date: (today - days + 1 + index) * day,
    counts: {} as Record<string, number>,
  }))
  const features = new Map<
    string,
    { feature: string; n: number; failures: number; latest: number; ai: boolean }
  >()
  for (const a of activity.rows) {
    const action = String(a.action),
      entry = daily[Number(a.day) - today + days - 1]!
    entry.counts[action] = Number(a.n)
    if (['ai_requested', 'ai_failed', 'active_hour', 'foreground_seconds'].includes(action))
      continue
    const feature =
      (
        {
          bundle_failed: 'bundle_completed',
          ocr_failed: 'ocr_completed',
          import_failed: 'document_imported',
        } as Record<string, string>
      )[action] ?? action
    const row = features.get(feature) ?? { feature, n: 0, failures: 0, latest: 0, ai: false }
    row[action === feature ? 'n' : 'failures'] += Number(a.n)
    row.latest = entry.date
    features.set(feature, row)
  }
  const info = summary(r)
  const journey = [
    ['Signed up', r.created_at, true],
    ['Email confirmed', r.confirmed_at, r.email_verified],
    ['Asked for the installer', downloads.rows[0]?.at_time, r.seen != null, 'Not recorded'],
    [
      r.opened == null ? 'First seen' : 'First opened the app',
      r.opened ?? r.first_report,
      r.seen != null,
    ],
    ['Started a trial', r.first_trial, false],
    ['First matter', r.first_matter_created, Number(r.ever) > 0],
    ['First document', r.first_document_imported, Number(r.documents) > 0],
    ['First bundle', r.first_bundle_completed, Number(r.bundles) > 0],
    ['First saved bundle', r.first_bundle_saved, false],
    ['Paid', r.paid_at, false],
  ].map(([label, date, known, undated = 'Date not known']) => ({
    label: String(label),
    date: number(date),
    missing: known ? String(undated) : 'Not yet',
  }))
  return {
    ...info,
    journey,
    daily,
    computers: computers.rows.map((c) => ({
      account: String(c.name),
      platform: c.app_platform ? String(c.app_platform) : null,
      version: c.app_version ? String(c.app_version) : null,
      first: number(c.first_reported_at),
      last: number(c.last_reported_at),
    })),
    firms: accounts.rows.map((a) => String(a.name)),
    features: [
      ...features.values(),
      ...ai.rows.map((a) => ({
        feature: String(a.feature),
        n: Number(a.n),
        failures: Number(a.failures),
        latest: Number(a.latest) * day,
        ai: true,
      })),
    ],
  }
}

export async function timeline(db: Client, id: string, cursor: string) {
  const rows = await db.execute({
    sql: `WITH entries(at,label,key) AS (
 SELECT created_at,'Signed up','joined' FROM user WHERE id=?1
 UNION ALL SELECT confirmed_at,'Email confirmed','confirmed' FROM user WHERE id=?1
 UNION ALL SELECT requested_at,'Asked for the installer','download'||id FROM desktop_download WHERE user_id=?1
 UNION ALL SELECT started_at,'Trial started','trial'||account_id FROM licence_trial WHERE started_by_user_id=?1
 UNION ALL SELECT registered_at,'Computer added','add'||id FROM licence_computer WHERE user_id=?1
 UNION ALL SELECT removed_at,'Computer removed','remove'||id FROM licence_computer WHERE user_id=?1
 UNION ALL SELECT coalesce(paid_from,created_at),'Paid','paid'||id FROM licence_purchase WHERE buyer_id=?1 AND status='paid'
 UNION ALL SELECT created_at,'Sent a support message','message'||id FROM support_message WHERE author_user_id=?1
 UNION ALL SELECT day*86400000-19800000,json_group_object(action,n),'day'||day FROM
 (SELECT d.day,d.action,sum(d.count) n FROM desktop_activity_day d JOIN ai_reporting_installation i ON i.id=d.installation_id WHERE i.user_id=?1 GROUP BY d.day,d.action) GROUP BY day
 ), ordered AS (SELECT *,printf('%016d',at)||key token FROM entries WHERE at IS NOT NULL)
 SELECT * FROM ordered WHERE ?2='' OR token<?2 ORDER BY token DESC LIMIT 26`,
    args: [id, cursor],
  })
  const reasons = await db.execute({
    sql: `SELECT (hour+5)/24 day,feature,reason,count(*) n FROM ai_reporting_event e JOIN ai_reporting_installation i ON e.installation_id=i.id WHERE i.user_id=? AND reason IS NOT NULL AND hour>=? GROUP BY 1,2,3`,
    args: [id, Math.floor(Date.now() / 3600000) - 90 * 24],
  })
  return {
    items: rows.rows.slice(0, 25).map((r) => {
      const app = String(r.key).startsWith('day')
      return {
        at: Number(r.at),
        label: app ? 'App activity' : String(r.label),
        actions: app ? (JSON.parse(String(r.label)) as Record<string, number>) : null,
        reasons: app
          ? reasons.rows
              .filter((a) => a.day === indiaDay(Number(r.at)))
              .map((a) => ({
                action: String(a.feature),
                reason: String(a.reason),
                count: Number(a.n),
              }))
          : [],
      }
    }),
    cursor: rows.rows.length > 25 ? String(rows.rows[24]!.token) : null,
  }
}

export async function personalUsage(
  db: Client,
  accountId: string,
  userId: string,
  now = Date.now(),
) {
  const today = indiaDay(now)
  const { rows } = await db.execute({
    sql: `SELECT count(DISTINCT d.day) active_days,
      sum(d.count) FILTER (WHERE d.action='matter_created') matters,
      sum(d.count) FILTER (WHERE d.action='document_imported') documents,
      sum(d.count) FILTER (WHERE d.action='bundle_completed') bundles
      FROM ai_reporting_installation i JOIN desktop_activity_day d ON d.installation_id=i.id
      WHERE i.account_id=? AND i.user_id=? AND d.day BETWEEN ? AND ? AND d.count>0`,
    args: [accountId, userId, today - 29, today],
  })
  const row = rows[0]!
  return {
    activeDays: Number(row.active_days),
    matters: Number(row.matters),
    documents: Number(row.documents),
    bundles: Number(row.bundles),
  }
}
