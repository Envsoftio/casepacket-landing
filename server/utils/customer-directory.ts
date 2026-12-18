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
) {
  const term = search.toLowerCase()
  const cutoff = now + trialOutreachWindow
  const prioritizeExpiry = filter === 'active' || filter === 'ending-soon'
  const [result, summary] = await Promise.all([
    db.execute({
      sql: `SELECT u.id, u.name, u.email, u.email_verified, u.created_at,
        u.signup_account_type, u.signup_team_size, u.contact_mobile,
        COUNT(m.account_id) AS account_count,
        trial.last_expiry,
        trial.next_expiry,
        COALESCE(trial.active_count, 0) AS active_count
        FROM user u LEFT JOIN account_membership m ON m.user_id = u.id
        LEFT JOIN (
          SELECT started_by_user_id, MAX(expires_at) AS last_expiry,
            MIN(CASE WHEN expires_at > ?1 THEN expires_at END) AS next_expiry,
            COUNT(CASE WHEN expires_at > ?1 THEN 1 END) AS active_count
          FROM licence_trial GROUP BY started_by_user_id
        ) trial ON trial.started_by_user_id = u.id
        WHERE NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id = u.id)
          AND (?2 = '' OR instr(lower(u.name), ?2) > 0 OR instr(lower(u.email), ?2) > 0)
          AND (?3 != 'used' OR trial.last_expiry IS NOT NULL)
          AND (?3 != 'active' OR trial.next_expiry IS NOT NULL)
          AND (?3 != 'ending-soon' OR trial.next_expiry <= ?4)
          AND (?8 = '' OR COALESCE(u.signup_account_type, 'unrecorded') = ?8)
        GROUP BY u.id
        ORDER BY CASE WHEN ?5 = 1 THEN trial.next_expiry END, u.created_at DESC, u.id DESC
        LIMIT ?6 OFFSET ?7`,
      args: [
        now,
        term,
        filter ?? '',
        cutoff,
        Number(prioritizeExpiry),
        customerPageSize + 1,
        (page - 1) * customerPageSize,
        signup ?? '',
      ],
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
    customers: result.rows.slice(0, customerPageSize).map((row) => ({
      id: String(row.id),
      ...customerSignupDetails(row),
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
