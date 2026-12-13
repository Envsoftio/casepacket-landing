import { client } from '../../../lib/db'
import { applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import { readAiGpuChecks } from '../../utils/ai-gpu-checks'

export default applicationRoute('/api/internal/ai-gpu-checks', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  return readAiGpuChecks(client, actor.id, getQuery(event))
})
