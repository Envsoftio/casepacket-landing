import { client } from '../../../lib/db'
import { applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import { readSameOriginJson } from '../../utils/json-request'
import { adjustCloudCredits } from '../../utils/cloud-credits'

export default applicationRoute('/api/internal/cloud-ai', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const staff = await requireStaff(event, 'super_admin')
  return adjustCloudCredits(client, staff.id, await readSameOriginJson(event))
})
