import {
  usageSql,
  summary as usageSummary,
  stages,
  milestones,
  activities,
  sorts,
  type Options,
} from './customer-usage.ts'
import type { Client } from '@libsql/client'

export const customerPageSize = 25

export type CustomerTrialFilter = 'used' | 'active' | 'ending-soon'
export type CustomerSignupFilter = 'personal' | 'organisation' | 'unrecorded'

export function customerSignupDetails(row: Record<string, unknown>) {
  return {
    signupType:
      row.signup_account_type === 'personal' || row.signup_account_type === 'organisation'
        ? row.signup_account_type
        : ('unrecorded' as const),
    teamSize: typeof row.signup_team_size === 'string' ? row.signup_team_size : null,
    mobile: typeof row.contact_mobile === 'string' ? row.contact_mobile : null,
  }
}
const trialOutreachWindow = 7 * 24 * 60 * 60 * 1000

export async function listCustomers(
  db: Client,
  search: string,
  page: number,
  filter?: CustomerTrialFilter,
  now = Date.now(),
  signup?: CustomerSignupFilter,
  options: Options = {},
) {
  const term = search.toLowerCase()
  const cutoff = now + trialOutreachWindow
  const prioritizeExpiry = filter === 'active' || filter === 'ending-soon'
  const order = sorts[options.sort ?? 'lastUsed']
  const direction = options.direction === 'asc' ? 'ASC' : 'DESC'
  const milestone =
    options.days && !options.action && milestones.find(([label]) => label === options.stage)
  const base =
    usageSql(now) +
    `, selected AS MATERIALIZED (SELECT * FROM people WHERE
 (?1='' OR instr(lower(name),?1)>0 OR instr(lower(email),?1)>0)
 AND (?2!='used' OR last_expiry IS NOT NULL) AND (?2!='active' OR next_expiry IS NOT NULL)
 AND (?2!='ending-soon' OR next_expiry<=?3)
 AND (?4='' OR coalesce(signup_account_type,'unrecorded')=?4)
 AND ${milestone ? `(${milestone[1]})` : '(?5<0 OR (?5=6 AND paid_at IS NOT NULL) OR step=?5)'}
 AND (?6=0 OR created_at BETWEEN ?6 AND ${now})
 AND (?7='' OR id IN (
  SELECT i.user_id FROM ai_reporting_event e JOIN ai_reporting_installation i ON i.id=e.installation_id
  WHERE e.hour BETWEEN ?8 AND ${Math.floor(now / 3600000)} AND i.enabled=1 AND
    ((e.kind='app_foreground' AND ?7='active_hour') OR (i.feature_activity=1 AND
     ((e.kind='app_feature' AND e.feature=?7) OR (e.kind='job_terminal' AND e.executed=1 AND ?7='ai_executed'))))
  UNION ALL
  SELECT i.user_id FROM ai_reporting_daily_usage d JOIN ai_reporting_installation i ON i.id=d.installation_id
  WHERE i.enabled=1 AND i.feature_activity=1 AND d.day>=?8/24 AND
   ((d.feature=?7 AND (d.requested>0 OR d.terminal>0)) OR (d.feature=substr(?7,7) AND ?7 LIKE 'model-%' AND d.executed>0))
  )))`
  const args = [
    term,
    filter ?? '',
    cutoff,
    signup ?? '',
    stages.indexOf(options.stage ?? ''),
    milestone ? now - Number(options.days) * 86400000 : 0,
    options.action ?? '',
    (Math.floor(now / 86400000) - Number(options.days ?? 30) + 1) * 24,
  ]
  const [result, countsByActivity, summary] = await Promise.all([
    db.execute({
      sql:
        base +
        ` SELECT * FROM selected WHERE (?9='' OR activity=?9) AND (?10=0 OR attention IS NOT NULL)
 ORDER BY ${prioritizeExpiry && !options.sort ? 'next_expiry,' : ''}${order} ${direction} NULLS LAST,created_at DESC,id DESC LIMIT ?11 OFFSET ?12`,
      args: [
        ...args,
        options.activity ?? '',
        Number(options.attention === '1'),
        customerPageSize + 1,
        (page - 1) * customerPageSize,
      ],
    }),
    db.execute({
      sql:
        base + ' SELECT activity,count(*) n,count(attention) needs FROM selected GROUP BY activity',
      args,
    }),
    db.execute({
      sql: `SELECT COUNT(*) AS total,
          COUNT(CASE WHEN t.expires_at > ?1 THEN 1 END) AS active,
          COUNT(CASE WHEN t.expires_at > ?1 AND t.expires_at <= ?2 THEN 1 END) AS ending_soon
        FROM licence_trial t JOIN user u ON u.id = t.started_by_user_id
        WHERE NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id = u.id)`,
      args: [now, cutoff],
    }),
  ])
  const counts = summary.rows[0]
  return {
    counts: Object.fromEntries([
      ['All', countsByActivity.rows.reduce((n, r) => n + Number(r.n), 0)],
      ['Needs attention', countsByActivity.rows.reduce((n, r) => n + Number(r.needs), 0)],
      ...activities.map((a) => [
        a,
        Number(countsByActivity.rows.find((r) => r.activity === a)?.n ?? 0),
      ]),
    ]),
    customers: result.rows.slice(0, customerPageSize).map((row) => ({
      id: String(row.id),
      ...customerSignupDetails(row),
      ...usageSummary(row),
      name: String(row.name),
      email: String(row.email),
      emailVerified: Boolean(row.email_verified),
      createdAt: Number(row.created_at),
      accountCount: Number(row.account_count),
      activeTrialCount: Number(row.active_count),
      trialEndingSoon: row.next_expiry != null && Number(row.next_expiry) <= cutoff,
      trialExpiresAt: row.last_expiry == null ? null : Number(row.next_expiry ?? row.last_expiry),
      trialStatus: row.last_expiry == null ? 'unused' : trialStatus(Number(row.last_expiry), now),
    })),
    trialSummary: {
      total: Number(counts?.total ?? 0),
      active: Number(counts?.active ?? 0),
      endingSoon: Number(counts?.ending_soon ?? 0),
    },
    page,
    hasMore: page < 1000 && result.rows.length > customerPageSize,
  }
}

function trialStatus(expiresAt: number, now: number) {
  return expiresAt > now ? 'active' : 'expired'
}

export async function listCustomerTrials(db: Client, userId: string, now = Date.now()) {
  const { rows } = await db.execute({
    sql: `SELECT a.id, a.name, t.started_at, t.expires_at
      FROM licence_trial t JOIN customer_account a ON a.id = t.account_id
      WHERE t.started_by_user_id = ?
      ORDER BY t.started_at DESC, t.account_id`,
    args: [userId],
  })
  return rows.map((row) => ({
    accountId: String(row.id),
    accountName: String(row.name),
    startedAt: Number(row.started_at),
    expiresAt: Number(row.expires_at),
    status: trialStatus(Number(row.expires_at), now),
  }))
}

export async function findUpcomingCustomerTrial(db: Client, userId: string, now = Date.now()) {
  const { rows } = await db.execute({
    sql: `SELECT u.email, t.expires_at
      FROM user u JOIN licence_trial t ON t.started_by_user_id = u.id
      WHERE u.id = ? AND t.expires_at > ? AND t.expires_at <= ?
        AND NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id = u.id)
      ORDER BY t.expires_at, t.account_id LIMIT 1`,
    args: [userId, now, now + trialOutreachWindow],
  })
  const row = rows[0]
  return row ? { email: String(row.email), expiresAt: Number(row.expires_at) } : null
}
