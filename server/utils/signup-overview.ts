import type { Client } from '@libsql/client'
import { builtInDesktopClientId } from '../../lib/registered-desktop-client-id.ts'

export async function signupOverview(db: Client, since: number, now: number) {
  const customerCohort = `SELECT u.id, u.signup_source, u.signup_entry, u.signup_cta, u.signup_account_type, u.signup_account_id, u.signup_team_size, u.email_verified, u.created_at
    FROM user u WHERE u.created_at BETWEEN ?1 AND ?2
      AND NOT EXISTS (SELECT 1 FROM staff_access s WHERE s.user_id = u.id)`
  const [funnel, outreach, origins] = await db.batch(
    [
      {
        sql: `WITH cohort AS (${customerCohort})
        SELECT COUNT(*) AS signed_up,
          COUNT(CASE WHEN signup_account_type = 'personal' THEN 1 END) AS personal,
          COUNT(CASE WHEN signup_account_type = 'organisation' THEN 1 END) AS organisation,
          COUNT(CASE WHEN signup_account_type IS NULL THEN 1 END) AS unrecorded,
          COUNT(CASE WHEN email_verified = 1 THEN 1 END) AS verified,
          COUNT(CASE WHEN EXISTS (
            SELECT 1 FROM user WHERE id=cohort.id AND desktop_sign_in_at<=?2 UNION ALL SELECT 1 FROM ai_reporting_installation WHERE user_id=cohort.id AND first_reported_at<=?2 UNION ALL SELECT 1 FROM licence_computer WHERE user_id=cohort.id AND registered_at<=?2 UNION ALL SELECT 1 FROM oauth_refresh_token r
            WHERE r.user_id = cohort.id AND r.client_id = ?3 AND r.created_at <= ?2
            UNION ALL
            SELECT 1 FROM oauth_access_token a
            WHERE a.user_id = cohort.id AND a.client_id = ?3 AND a.created_at <= ?2
          ) THEN 1 END) AS desktop_sign_in,
          COUNT(CASE WHEN EXISTS (
            SELECT 1 FROM licence_trial t WHERE t.started_at <= ?2
              AND (t.started_by_user_id = cohort.id OR t.account_id = cohort.signup_account_id)
          ) THEN 1 END) AS trial_started,
          COUNT(CASE WHEN EXISTS (
            SELECT 1 FROM licence_purchase p WHERE p.status = 'paid' AND p.created_at <= ?2
              AND (p.buyer_id = cohort.id OR p.account_id = cohort.signup_account_id)
          ) THEN 1 END) AS paid
        FROM cohort`,
        args: [since, now, builtInDesktopClientId],
      },
      {
        sql: `WITH cohort AS (${customerCohort})
        SELECT DISTINCT a.id, a.name, a.created_at FROM cohort
        JOIN customer_account a ON a.id = cohort.signup_account_id AND a.account_type = 'organisation'
        WHERE cohort.signup_account_type = 'organisation' AND cohort.signup_team_size = '11+'
          AND NOT EXISTS (
            SELECT 1 FROM licence_term t WHERE t.account_id = a.id AND t.source = 'purchase'
          )
        ORDER BY a.created_at DESC, a.id`,
        args: [since, now],
      },
      {
        // Credit a signup's original workspace once, even if a colleague starts
        // its trial or makes the purchase. Invited members do not own that signup.
        sql: `WITH cohort AS (${customerCohort})
          SELECT coalesce(signup_source,'unknown') AS source,
            coalesce(signup_entry,'unknown') AS entry, coalesce(signup_cta,'unknown') AS cta,
            count(*) AS verified,
            count(t.account_id) AS activated,
            sum(exists(SELECT 1 FROM licence_purchase p WHERE p.account_id=c.signup_account_id
              AND p.status='paid' AND p.created_at<=?2)) AS paid
          FROM cohort c LEFT JOIN licence_trial t ON t.account_id=c.signup_account_id AND t.started_at<=?2
          WHERE c.email_verified=1 AND c.signup_account_type IS NOT NULL
          GROUP BY source,entry,cta ORDER BY verified DESC,source,entry,cta`,
        args: [since, now],
      },
    ],
    'read',
  )
  const summary = funnel?.rows[0]
  return {
    signups: {
      personal: Number(summary?.personal ?? 0),
      organisation: Number(summary?.organisation ?? 0),
      unrecorded: Number(summary?.unrecorded ?? 0),
    },
    funnel: {
      signedUp: Number(summary?.signed_up ?? 0),
      verified: Number(summary?.verified ?? 0),
      desktopSignIn: Number(summary?.desktop_sign_in ?? 0),
      trialStarted: Number(summary?.trial_started ?? 0),
      paid: Number(summary?.paid ?? 0),
    },
    origins: (origins?.rows ?? []).map((row) => ({
      source: String(row.source),
      entry: String(row.entry),
      cta: String(row.cta),
      verified: Number(row.verified),
      activated: Number(row.activated),
      paid: Number(row.paid),
    })),
    firmsToContact: (outreach?.rows ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
  }
}
