import { randomUUID } from 'node:crypto'
import { client } from '../../../../../lib/db'
import { sendTrialReminder } from '../../../../../lib/mail'
import {
  ApplicationError,
  applicationFailure,
  applicationRoute,
} from '../../../../utils/application-error'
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

    if (!process.env.ZEPTOMAIL_SMTP_PASSWORD?.trim() || !process.env.ZEPTOMAIL_FROM?.trim())
      applicationFailure(503)
    // Claim this recipient and expiry before contacting SMTP. A timeout can
    // follow acceptance, so an uncertain delivery must not be retried blindly.
    const requestId = randomUUID()
    const claim = await client.execute({
      sql: `INSERT INTO audit_event
        (id, account_id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
        SELECT ?1,t.account_id,?2,'staff.trial_reminder_requested','user',u.id,?3,?4
        FROM licence_trial t JOIN user u ON u.id=t.started_by_user_id
        JOIN account_membership m ON m.account_id=t.account_id AND m.user_id=u.id
        WHERE u.id=?5 AND u.email=?6 AND u.email_verified=1 AND t.expires_at=?7 AND t.expires_at>?4
          AND NOT EXISTS (SELECT 1 FROM staff_access WHERE user_id=u.id)
          AND NOT EXISTS (SELECT 1 FROM audit_event e WHERE e.event_type='staff.trial_reminder_requested'
            AND e.subject_type='user' AND e.subject_id=u.id AND e.event_detail=?3 AND e.account_id IS NOT NULL)
        ORDER BY t.account_id LIMIT 1`,
      args: [
        requestId,
        actor.id,
        JSON.stringify({ expiresAt: trial.expiresAt }),
        Date.now(),
        userId,
        trial.email,
        trial.expiresAt,
      ],
    })
    if (!claim.rowsAffected) throw new ApplicationError('TRIAL_REMINDER_UNAVAILABLE')
    const record = async (outcome: 'accepted' | 'unconfirmed') => {
      await client.execute({
        sql: `INSERT INTO audit_event (id, account_id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
          SELECT ?,account_id,actor_user_id,?,'user',subject_id,?,? FROM audit_event WHERE id=?`,
        args: [
          randomUUID(),
          `staff.trial_reminder_${outcome}`,
          JSON.stringify({ requestId }),
          Date.now(),
          requestId,
        ],
      })
    }
    try {
      await sendTrialReminder(trial.email, subject, message)
    } catch {
      await record('unconfirmed')
      throw new ApplicationError('TRIAL_REMINDER_UNCONFIRMED')
    }
    await record('accepted')
    return { sent: true }
  },
)
