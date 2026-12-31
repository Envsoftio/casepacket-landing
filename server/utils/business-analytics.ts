import type { Client } from '@libsql/client'
import { checkoutMode } from './razorpay-payment-links.ts'
import { indiaDay } from '../../lib/ai-reporting-retention.ts'
import { usageSql } from './customer-usage.ts'
import { reportDays } from './report-query.ts'
import { applicationFailure } from './application-error.ts'

const day = 86_400_000
const offset = 19_800_000
export function businessFilters(query: Record<string, unknown>) {
  if (Object.keys(query).some((k) => !['days', 'kind'].includes(k))) applicationFailure(422)
  const kind = query.kind ?? 'all'
  if (kind !== 'all' && kind !== 'personal' && kind !== 'organisation') applicationFailure(422)
  return { days: reportDays(query.days), kind }
}

// Term creation records capture time, even when a renewal starts in the future.
// Keep a separate count of older payments whose only date is the order date.
const purchases = `payments AS (
  SELECT p.id,p.account_id,p.buyer_id,p.plan_name,
    coalesce(p.total_amount,p.quantity*p.unit_price) amount,
    coalesce(l.created_at,p.created_at) captured, l.id IS NULL estimated
  FROM licence_purchase p LEFT JOIN licence_term l ON l.purchase_id=p.id
  WHERE p.status='paid' AND NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=p.buyer_id)
)`
const installations = `devices AS (
  SELECT id,account_id,first_opened_at,app_version,app_platform FROM ai_reporting_installation i
  WHERE NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=i.user_id)
)`

export async function businessAnalytics(
  db: Client,
  filters: ReturnType<typeof businessFilters>,
  now = Date.now(),
) {
  const { days, kind } = filters
  const today = indiaDay(now)
  const first = today - days + 1
  const since = first * day - offset
  const args = [since, now, kind]
  const [registrations, payments, activity, retention, health, attention, versions] =
    await db.batch(
      [
        {
          // One record per direct signup. Collapse device and purchase histories
          // before joining them so extra seats cannot multiply a conversion.
          sql: `WITH ${purchases}, ${installations},
      work AS (
        SELECT i.account_id, max(i.first_opened_at IS NOT NULL OR d.action='app_started') opened,
          max(d.action='matter_created') matter, max(d.action='document_imported') imported,
          max(d.action='bundle_completed') built, max(d.action='bundle_saved') saved
        FROM devices i LEFT JOIN desktop_activity_total d ON i.id=d.installation_id
        GROUP BY i.account_id
      ), qualified AS (
        SELECT DISTINCT t.account_id FROM licence_trial t JOIN devices i ON i.account_id=t.account_id
        JOIN ai_reporting_event e ON e.installation_id=i.id
        WHERE t.started_at>=?1 AND e.kind='app_feature' AND e.feature='bundle_saved'
          AND e.hour BETWEEN t.started_at/3600000 AND (min(?2,t.expires_at-1))/3600000
      ), buyers AS (SELECT account_id,min(captured) paid FROM payments WHERE captured<=?2 GROUP BY account_id)
      SELECT (u.created_at+${offset})/${day} date, coalesce(u.signup_source,'unknown') origin,
        coalesce(u.signup_entry,'unknown') entry, coalesce(u.signup_cta,'unknown') cta,
        count(*) registrations,sum(u.email_verified) verified,
        sum(exists(SELECT 1 FROM desktop_download d WHERE d.user_id=u.id AND d.requested_at BETWEEN u.created_at AND ?2
          AND (d.account_id=u.signup_account_id OR d.account_id IS NULL))) downloads,
        sum(w.opened) opened,count(t.account_id) trials, sum(w.matter) matters,sum(w.imported) imports,
        sum(w.built) built,sum(w.saved) saved,count(q.account_id) qualified,
        count(b.account_id) buyers,count(*) filter(where b.paid>=t.started_at) converted,
        count(*) filter(where t.expires_at<=?2) matured,
        count(*) filter(where t.expires_at<=?2 AND b.paid>=t.started_at) matured_paid
      FROM user u LEFT JOIN licence_trial t ON t.account_id=u.signup_account_id AND t.started_at<=?2 AND NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=t.started_by_user_id)
        LEFT JOIN work w ON w.account_id=u.signup_account_id
        LEFT JOIN qualified q ON q.account_id=t.account_id
        LEFT JOIN buyers b ON b.account_id=u.signup_account_id
      WHERE u.created_at BETWEEN ?1 AND ?2 AND u.signup_account_type IS NOT NULL
        AND (?3='all' OR u.signup_account_type=?3)
        AND NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=u.id)
      GROUP BY date,origin,entry,cta ORDER BY date`,
          args,
        },
        {
          sql: `WITH ${purchases}, ranked AS (
        SELECT p.*,row_number() OVER(PARTITION BY p.account_id ORDER BY p.captured,p.id) sequence
        FROM payments p JOIN customer_account a ON a.id=p.account_id
        WHERE (?3='all' OR a.account_type=?3) AND p.captured<=?2
      )
      SELECT (captured+${offset})/${day} date,plan_name,count(*) orders,sum(amount) amount,
        sum(estimated) estimated, sum(sequence=1) initial,
        sum(case when sequence=1 then amount else 0 end) initial_amount,
        (SELECT count(distinct account_id) FROM ranked WHERE captured>=?1) paying
      FROM ranked WHERE captured>=?1 GROUP BY date,plan_name ORDER BY date`,
          args,
        },
        {
          sql: `WITH ${installations}
        SELECT d.day,count(distinct i.account_id) active FROM desktop_activity_day d
        JOIN devices i ON i.id=d.installation_id JOIN customer_account a ON a.id=i.account_id
        WHERE d.day BETWEEN ?1 AND ?2 AND (?3='all' OR a.account_type=?3)
          AND d.action IN ('app_started','foreground_seconds','active_hour')
        GROUP BY d.day`,
          args: [first, today, kind],
        },
        {
          // The target day must have finished, otherwise the denominator is biased.
          sql: `WITH ${installations}, trial AS (
        SELECT t.account_id,(t.started_at+${offset})/${day} started FROM licence_trial t
          JOIN customer_account a ON a.id=t.account_id
        WHERE t.started_at BETWEEN ?1 AND ?2 AND (?3='all' OR a.account_type=?3)
          AND NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=t.started_by_user_id)
      ), intervals(n) AS (VALUES(1),(7),(30))
      SELECT n,count(distinct t.account_id) eligible,
        count(distinct case when d.count>0 then t.account_id end) returned
      FROM intervals LEFT JOIN trial t ON t.started+n<${today}
        LEFT JOIN devices i ON i.account_id=t.account_id
        LEFT JOIN desktop_activity_day d ON d.installation_id=i.id AND d.day=t.started+n
          AND d.action IN ('app_started','foreground_seconds','active_hour')
      GROUP BY n ORDER BY n`,
          args,
        },
        {
          sql: `WITH ${installations}, ${purchases},
      last_use AS (
        SELECT i.account_id,max(d.last_at) last_used FROM devices i JOIN desktop_activity_total d ON d.installation_id=i.id
        WHERE d.action IN ('app_started','foreground_seconds','active_hour') GROUP BY i.account_id
      ), paid AS (
        SELECT account_id,max(ends_at) until_at FROM licence_term
        WHERE source='purchase' AND revoked_at IS NULL GROUP BY account_id
      ), unpaid AS (
        SELECT t.* FROM licence_trial t WHERE NOT EXISTS (SELECT 1 FROM payments p WHERE p.account_id=t.account_id)
          AND NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=t.started_by_user_id)
      ), risks AS (
        SELECT a.id,a.name,a.account_type,a.personal_owner_user_id,
        t.started_by_user_id starter,t.started_at,t.expires_at, p.until_at, u.last_used
        FROM customer_account a LEFT JOIN unpaid t ON t.account_id=a.id
          LEFT JOIN paid p ON p.account_id=a.id LEFT JOIN last_use u ON u.account_id=a.id
        WHERE (?3='all' OR a.account_type=?3)
          AND NOT EXISTS(SELECT 1 FROM staff_access s WHERE s.user_id=a.personal_owner_user_id)
      ), queue AS (
        SELECT *, 'Trial ends soon' reason,expires_at deadline FROM risks WHERE expires_at>?2 AND expires_at<=?2+2*${day}
        UNION ALL SELECT *, 'No recent trial activity',expires_at FROM risks WHERE expires_at>?2 AND
          (last_used IS NULL OR last_used<?2-3*${day}) AND expires_at>?2+2*${day}
          AND started_at<=?2-2*${day}
        UNION ALL SELECT *, 'Paid access ends soon',until_at FROM risks WHERE until_at>?2 AND until_at<=?2+7*${day}
        UNION ALL SELECT *, 'Paid access ended',until_at FROM risks WHERE until_at BETWEEN ?1 AND ?2
        UNION ALL SELECT *, 'Trial ended unpaid',expires_at FROM risks WHERE expires_at BETWEEN ?1 AND ?2
      ), numbered AS (
        SELECT *, row_number() OVER (PARTITION BY reason ORDER BY abs(deadline-?2),id) pos,
          count(*) OVER (PARTITION BY reason) total FROM queue
      ) SELECT * FROM numbered WHERE pos<=25 ORDER BY deadline DESC,id`,
          args,
        },
        {
          sql:
            usageSql(now) +
            ` SELECT id,name,attention,last_used,count(*) OVER() total FROM people
      WHERE attention IS NOT NULL AND (?1='all' OR signup_account_type=?1)
      ORDER BY problem IS NULL,last_used DESC,id LIMIT 25`,
          args: [kind],
        },
        {
          sql: `WITH ${installations}
        SELECT coalesce(i.app_platform,'unknown') platform, coalesce(i.app_version,'unknown') version,
          count(distinct i.id) devices, count(distinct i.account_id) workspaces
        FROM devices i JOIN desktop_activity_day d ON i.id=d.installation_id
        JOIN customer_account a ON a.id=i.account_id
        WHERE d.day BETWEEN ?1 AND ?2 AND (?3='all' OR a.account_type=?3)
         AND d.action IN ('app_started','foreground_seconds','active_hour')
        GROUP BY i.app_platform,i.app_version ORDER BY devices DESC,platform,version`,
          args: [first, today, kind],
        },
      ],
      'read',
    )
  const calendar = Array.from({ length: days }, (_, index) => ({
    date: (first + index) * day,
    active: 0,
    orders: 0,
    amount: 0,
  }))
  for (const row of activity!.rows) calendar[Number(row.day) - first]!.active = Number(row.active)
  const plans = new Map<
    string,
    { name: string; orders: number; amount: number; initial: number; initialAmount: number }
  >()
  let estimated = 0
  for (const row of payments!.rows) {
    const name = String(row.plan_name)
    const plan = plans.get(name) ?? { name, orders: 0, amount: 0, initial: 0, initialAmount: 0 }
    const item = calendar[Number(row.date) - first]!
    item.amount += Number(row.amount)
    item.orders += Number(row.orders)
    plan.orders += Number(row.orders)
    plan.amount += Number(row.amount)
    plan.initial += Number(row.initial)
    plan.initialAmount += Number(row.initial_amount)
    estimated += Number(row.estimated)
    plans.set(name, plan)
  }
  return {
    checkoutMode: checkoutMode(),
    days,
    kind,
    now,
    calendar,
    cohorts: registrations!.rows.map((r) => ({
      date: Number(r.date) * day,
      source: String(r.origin),
      entry: String(r.entry),
      cta: String(r.cta),
      registrations: Number(r.registrations),
      verified: Number(r.verified),
      downloads: Number(r.downloads),
      opened: Number(r.opened),
      trials: Number(r.trials),
      matters: Number(r.matters),
      imports: Number(r.imports),
      built: Number(r.built),
      saved: Number(r.saved),
      qualified: Number(r.qualified),
      buyers: Number(r.buyers),
      converted: Number(r.converted),
      matured: Number(r.matured),
      maturedPaid: Number(r.matured_paid),
    })),
    versions: versions!.rows.map((r) => ({
      platform: String(r.platform),
      version: String(r.version),
      devices: Number(r.devices),
      workspaces: Number(r.workspaces),
    })),
    paying: Number(payments!.rows[0]?.paying ?? 0),
    estimated,
    plans: [...plans.values()].sort((a, b) => b.amount - a.amount),
    retention: retention!.rows.map((r) => ({
      day: Number(r.n),
      eligible: Number(r.eligible),
      returned: Number(r.returned),
    })),
    health: health!.rows.map((r) => ({
      name: String(r.name),
      reason: String(r.reason),
      total: Number(r.total),
      deadline: Number(r.deadline),
      path:
        r.account_type === 'organisation'
          ? '/internal/organisations/' + encodeURIComponent(String(r.id))
          : '/internal/customers/' +
            encodeURIComponent(String(r.personal_owner_user_id ?? r.starter)),
    })),
    attentionCount: Number(attention!.rows[0]?.total ?? 0),
    attention: attention!.rows.map((r) => ({
      name: String(r.name),
      reason: String(r.attention),
      id: String(r.id),
    })),
  }
}
