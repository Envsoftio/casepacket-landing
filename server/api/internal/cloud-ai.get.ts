import { randomUUID } from 'node:crypto'
import { client } from '../../../lib/db'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import { cloudAiExchange, cloudAiReport, findCloudMembers } from '../../utils/cloud-ai'

export default applicationRoute('/api/internal/cloud-ai', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const staff = await requireStaff(event, 'super_admin')
  const { id, page = '1', q, account, actor, days = '0', status, model } = getQuery(event)
  if (
    id !== undefined &&
    (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
  )
    applicationFailure(400)
  if (typeof page !== 'string' || !/^[1-9]\d{0,10}$/.test(page)) applicationFailure(400)
  if (
    (q !== undefined && (typeof q !== 'string' || !q.trim() || q.length > 160)) ||
    (account !== undefined &&
      (typeof account !== 'string' || !account.trim() || account.length > 160)) ||
    (actor !== undefined &&
      (!account || typeof actor !== 'string' || !actor.trim() || actor.length > 160)) ||
    typeof days !== 'string' ||
    !['0', '7', '30', '90'].includes(days) ||
    (status !== undefined &&
      (typeof status !== 'string' || !['complete', 'reserved', 'failed'].includes(status))) ||
    (model !== undefined &&
      (typeof model !== 'string' || !['glm5.3-flash', 'deepseekv4.1-flash-1017'].includes(model)))
  )
    applicationFailure(400)
  await client.execute({
    sql: `INSERT INTO audit_event (id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
          VALUES (?,?,'cloud_ai.read','cloud_ai',?,'{}',?)`,
    args: [
      randomUUID(),
      staff.id,
      id ?? (q ? 'member-search' : (account ?? 'overview')),
      Date.now(),
    ],
  })
  if (id) return { report: null, exchange: await cloudAiExchange(client, id), members: null }
  if (q) return { report: null, exchange: null, members: await findCloudMembers(client, q.trim()) }
  return {
    report: await cloudAiReport(client, Number(page), {
      account,
      actor,
      days: Number(days),
      status,
      model,
    }),
    exchange: null,
    members: null,
  }
})
