import { randomUUID } from 'node:crypto'
import { client } from '../../../lib/db'
import { emailDomain } from '../../../lib/email-address'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import { readSameOriginJson } from '../../utils/json-request'

export default applicationRoute('/api/internal/email-domains', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const input = await readSameOriginJson(event)
  const domain = typeof input.domain === 'string' ? emailDomain(input.domain) : null
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  const action = input.action
  if (
    !domain ||
    !reason ||
    reason.length > 300 ||
    (action !== 'allow' && action !== 'block' && action !== 'remove')
  ) {
    applicationFailure(422)
  }
  const now = Date.now()
  const tx = await client.transaction('write')
  try {
    if (action === 'remove') {
      const removed = await tx.execute({
        sql: 'DELETE FROM email_domain_rule WHERE domain = ?',
        args: [domain],
      })
      if (!removed.rowsAffected) applicationFailure(404)
    } else {
      await tx.execute({
        sql: `INSERT INTO email_domain_rule (domain, rule, reason, created_by_user_id, created_at)
          VALUES (?, ?, ?, ?, ?) ON CONFLICT(domain) DO UPDATE SET rule = excluded.rule,
          reason = excluded.reason, created_by_user_id = excluded.created_by_user_id, created_at = excluded.created_at`,
        args: [domain, action, reason, actor.id, now],
      })
    }
    await tx.execute({
      sql: `INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
        VALUES (?, ?, ?, 'email_domain', ?, ?, ?)`,
      args: [randomUUID(), actor.id, 'email_domain.' + action, domain, reason, now],
    })
    await tx.commit()
  } catch (error) {
    await tx.rollback()
    throw error
  }
  return { saved: true }
})
