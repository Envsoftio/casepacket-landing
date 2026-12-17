import { createHash } from 'node:crypto'
import type { Client } from '@libsql/client'

export function invitationTokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

type InvitationPreview = {
  status: string
  firmName?: string
  inviterName?: string
  email?: string
  type?: 'member' | 'transfer'
}

export async function invitationPreview(
  db: Client,
  token: unknown,
  now = Date.now(),
): Promise<InvitationPreview | null> {
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null
  const {
    rows: [row],
  } = await db.execute({
    sql: `SELECT a.name AS firm_name, u.name AS inviter_name, i.invitee_email,
        i.invitation_type, i.invitation_status, i.expires_at
      FROM organisation_invitation i
      JOIN customer_account a ON a.id = i.account_id
      JOIN user u ON u.id = i.invited_by_user_id
      WHERE i.token_hash = ? LIMIT 1`,
    args: [invitationTokenHash(token)],
  })
  if (!row) return null
  const status =
    row.invitation_status === 'pending' && Number(row.expires_at) <= now
      ? 'expired'
      : String(row.invitation_status)
  if (status !== 'pending') return { status }
  return {
    firmName: String(row.firm_name),
    inviterName: String(row.inviter_name),
    email: String(row.invitee_email),
    type: row.invitation_type === 'transfer' ? 'transfer' : 'member',
    status,
  }
}
