import { reportDays } from '../../utils/report-query'
import { client } from '../../../lib/db'
import { getStaffAccess } from '../../../lib/staff-access'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { readAiReportUsage } from '../../utils/ai-reporting'
import { requireUser } from '../../utils/customer-account'

export default applicationRoute('/api/internal/ai-analytics', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const { user } = await requireUser(event)
  const staff = await getStaffAccess(user.id)
  if (!staff?.active || !['product_analyst', 'super_admin'].includes(staff.role))
    applicationFailure(403)
  const days = getQuery(event).days
  return readAiReportUsage(client, reportDays(days))
})
