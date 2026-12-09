import type { Client } from '@libsql/client'

export async function reserveDownloadLinkEmail(db: Client, userId: string, now = Date.now()) {
  const dayMs = 86_400_000
  const windowStart = Math.floor(now / dayMs) * dayMs
  const { rowsAffected } = await db.execute({
    sql: `INSERT INTO request_limit (scope, subject_id, user_id, window_start, request_count)
      VALUES ('download_link_email', ?1, ?1, ?2, 1)
      ON CONFLICT(scope, subject_id, window_key) DO UPDATE SET window_start = excluded.window_start,
        request_count = CASE WHEN excluded.window_start > request_limit.window_start
          THEN 1 ELSE request_limit.request_count + 1 END
      WHERE excluded.window_start > request_limit.window_start OR
        (excluded.window_start = request_limit.window_start AND request_limit.request_count < 3)`,
    args: [userId, windowStart],
  })
  return rowsAffected > 0
}
