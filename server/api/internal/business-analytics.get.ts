import { client } from '../../../lib/db'
import { applicationRoute } from '../../utils/application-error'
import { businessAnalytics, businessFilters } from '../../utils/business-analytics'
import { requireStaff } from '../../utils/customer-account'
import { auditActivityRead } from '../../utils/customer-activity'

export default applicationRoute('/api/internal/business-analytics', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const filters = businessFilters(getQuery(event))
  await auditActivityRead(client, actor.id)
  return businessAnalytics(client, filters)
})
