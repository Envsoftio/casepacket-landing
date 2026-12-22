import { randomUUID } from 'node:crypto'
import { applicationRoute, applicationFailure } from '../../../../utils/application-error'
import { client } from '../../../../../lib/db'
import { requireStaff } from '../../../../utils/customer-account'
import { timeline } from '../../../../utils/customer-usage'
export default applicationRoute('/api/internal/customers/[userId]/timeline', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const id = getRouterParam(event, 'userId') ?? ''
  const q = getQuery(event)
  const cursor = q.cursor ?? ''
  if (
    Object.keys(q).some((k) => k !== 'cursor') ||
    typeof cursor !== 'string' ||
    (cursor &&
      !/^\d{16}(?:joined|confirmed|download|trial|add|remove|paid|message|day)[a-zA-Z0-9_-]{0,128}$/.test(
        cursor,
      ))
  )
    applicationFailure(422)
  if (
    !/^[A-Za-z0-9_-]{16,128}$/.test(id) ||
    !(
      await client.execute({
        sql: 'SELECT 1 FROM user WHERE id=? AND NOT EXISTS(SELECT 1 FROM staff_access WHERE user_id=user.id)',
        args: [id],
      })
    ).rows.length
  )
    applicationFailure(404)
  await client.execute({
    sql: "INSERT INTO audit_event(id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at) VALUES(?,?,'staff.customer_timeline_viewed','user',?,'{}',?)",
    args: [randomUUID(), actor.id, id, Date.now()],
  })
  return timeline(client, id, cursor)
})
