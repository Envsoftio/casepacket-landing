import type { Client } from '@libsql/client'

export async function reserveDownloadLinkEmail(db: Client, userId: string, now = Date.now()) {
  const day = Math.floor(now / 86_400_000)
  const { rowsAffected } = await db.execute({
    sql: `INSERT INTO download_link_email_limit (user_id, calendar_day, request_count) VALUES (?, ?, 1)
      ON CONFLICT(user_id) DO UPDATE SET calendar_day = excluded.calendar_day,
        request_count = CASE WHEN excluded.calendar_day > download_link_email_limit.calendar_day
          THEN 1 ELSE download_link_email_limit.request_count + 1 END
      WHERE excluded.calendar_day > download_link_email_limit.calendar_day OR
        (excluded.calendar_day = download_link_email_limit.calendar_day AND download_link_email_limit.request_count < 3)`,
    args: [userId, day],
  })
  return rowsAffected > 0
}
