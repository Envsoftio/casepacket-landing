import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import type { Client } from '@libsql/client'

const minute = 60_000
const hour = 60 * minute
const limits = {
  signup: { duration: hour, ip: 5, email: 5 },
  verification: { duration: hour, ip: 25, email: 5 },
  signin: { duration: 15 * minute, ip: 10, email: 10 },
}

export function authRequestIp(headers?: Headers | null) {
  const ip = headers?.get('x-nf-client-connection-ip')?.trim()
  return ip && isIP(ip) ? ip : 'unknown'
}

export async function allowAuthRequest(
  db: Client,
  action: keyof typeof limits,
  ip: string,
  email: string,
  secret: string,
  now = Date.now(),
) {
  const { duration, ip: ipLimit, email: emailLimit } = limits[action]
  const windowStart = Math.floor(now / duration) * duration
  const buckets = [
    ['ip:' + ip, ipLimit],
    ['email:' + email, emailLimit],
  ] as const
  const [ipResult, emailResult] = await db.batch(
    [
      ...buckets.map(([subject, limit]) => ({
        sql: `INSERT INTO account_auth_request_limit (action, subject_hash, window_start, request_count)
          VALUES (?, ?, ?, 1) ON CONFLICT(action, subject_hash, window_start)
          DO UPDATE SET request_count = request_count + 1 WHERE request_count < ?`,
        args: [
          action,
          createHmac('sha256', secret).update(subject).digest('hex'),
          windowStart,
          limit,
        ],
      })),
      { sql: 'DELETE FROM account_auth_request_limit WHERE window_start < ?', args: [now - hour] },
    ],
    'write',
  )
  return Boolean(ipResult?.rowsAffected && emailResult?.rowsAffected)
}
