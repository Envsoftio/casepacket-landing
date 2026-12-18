import { randomUUID } from 'node:crypto'
import type { Client } from '@libsql/client'
import { applicationFailure } from './application-error.ts'

export async function auditStaffAccountRead(
  db: Client,
  accountId: string,
  actorId: string,
  event: 'staff.computers_viewed' | 'staff.licence_terms_viewed',
) {
  const result = await db.execute({
    sql: `INSERT INTO audit_event
        (id, account_id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
      SELECT ?, id, ?, ?, 'account', id, '{}', ? FROM customer_account WHERE id=?`,
    args: [randomUUID(), actorId, event, Date.now(), accountId],
  })
  if (!result.rowsAffected) applicationFailure(404)
}
