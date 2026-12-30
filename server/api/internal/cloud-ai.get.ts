import { randomUUID } from 'node:crypto'
import { client } from '../../../lib/db'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import { cloudAiExchange, cloudAiReport } from '../../utils/cloud-ai'

export default applicationRoute('/api/internal/cloud-ai', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const { id, page = '1' } = getQuery(event)
  if (
    id !== undefined &&
    (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
  )
    applicationFailure(400)
  if (typeof page !== 'string' || !/^[1-9]\d{0,10}$/.test(page)) applicationFailure(400)
  await client.execute({
    sql: `INSERT INTO audit_event (id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
          VALUES (?,?,'cloud_ai.read','cloud_ai',?,'{}',?)`,
    args: [randomUUID(), actor.id, id ?? 'overview', Date.now()],
  })
  if (id) return { report: null, exchange: await cloudAiExchange(client, id) }
  return { report: await cloudAiReport(client, Number(page)), exchange: null }
})
