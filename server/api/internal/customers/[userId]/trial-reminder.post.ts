import { randomUUID } from 'node:crypto'
import { client } from '../../../../../lib/db'
import { sendTrialReminder } from '../../../../../lib/mail'
import { applicationFailure, applicationRoute } from '../../../../utils/application-error'
import { requireStaff } from '../../../../utils/customer-account'
import { findUpcomingCustomerTrial } from '../../../../utils/customer-directory'
import { readSameOriginJson } from '../../../../utils/json-request'

export default applicationRoute(
  '/api/internal/customers/[userId]/trial-reminder',
  async (event) => {
    setHeader(event, 'Cache-Control', 'private, no-store')
    const actor = await requireStaff(event, 'super_admin')
    const userId = getRouterParam(event, 'userId') || ''
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(userId)) applicationFailure(404)

    const input = await readSameOriginJson(event)
    const subject = typeof input.subject === 'string' ? input.subject.trim() : ''
    const message = typeof input.message === 'string' ? input.message.trim() : ''
    if (
      !subject ||
      subject.length > 160 ||
      /[\r\n]/.test(subject) ||
      !message ||
      message.length > 5000 ||
      typeof input.email !== 'string' ||
      typeof input.expiresAt !== 'number' ||
      !Number.isSafeInteger(input.expiresAt)
    )
      applicationFailure(422)

    const trial = await findUpcomingCustomerTrial(client, userId)
    if (!trial || trial.expiresAt !== input.expiresAt || trial.email !== input.email)
      applicationFailure(409)

    await client.execute({
      sql: `INSERT INTO audit_event
      (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
      VALUES (?, ?, 'staff.trial_reminder_requested', 'user', ?, ?, ?)`,
      args: [
        randomUUID(),
        actor.id,
        userId,
        JSON.stringify({ expiresAt: trial.expiresAt }),
        Date.now(),
      ],
    })
    try {
      await sendTrialReminder(trial.email, subject, message)
    } catch {
      applicationFailure(503)
    }
    return { sent: true }
  },
)
