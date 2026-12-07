import type { Client } from '@libsql/client'

const resendCooldown = 60_000

export async function reserveVerificationEmail(database: Client, email: string, now = Date.now()) {
  const { rowsAffected } = await database.execute({
    sql: `UPDATE user SET verification_email_sent_at = ? WHERE email = ? AND email_verified = 0
      AND (verification_email_sent_at IS NULL OR verification_email_sent_at <= ?)`,
    args: [now, email, now - resendCooldown],
  })
  return rowsAffected > 0
}
