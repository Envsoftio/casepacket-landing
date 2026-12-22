import type { Client } from '@libsql/client'

const dayMs = 86_400_000
const limit = 3

export async function downloadEmailResetAt(db: Client, userId: string, now = Date.now()) {
  const { rows } = await db.execute({
    sql: `SELECT window_start FROM request_limit WHERE scope='download_link_email'
      AND subject_id=? AND window_key=0 AND request_count>=? AND window_start>?`,
    args: [userId, limit, now - dayMs],
  })
  return rows[0] ? Number(rows[0].window_start) + dayMs : null
}

export async function reserveDownloadLinkEmail(db: Client, userId: string, now = Date.now()) {
  const windowStart = Math.floor(now / dayMs) * dayMs
  const { rowsAffected } = await db.execute({
    sql: `INSERT INTO request_limit (scope, subject_id, user_id, window_start, request_count)
      VALUES ('download_link_email', ?1, ?1, ?2, 1)
      ON CONFLICT(scope, subject_id, window_key) DO UPDATE SET window_start = excluded.window_start,
        request_count = CASE WHEN excluded.window_start > request_limit.window_start
          THEN 1 ELSE request_limit.request_count + 1 END
      WHERE excluded.window_start > request_limit.window_start OR
        (excluded.window_start = request_limit.window_start AND request_limit.request_count < ?3)`,
    args: [userId, windowStart, limit],
  })
  return rowsAffected > 0
}
