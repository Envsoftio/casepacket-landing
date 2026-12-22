import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import { reportDays } from '../../utils/report-query'
import { websiteTraffic } from '../../utils/website-traffic'

export default applicationRoute('/api/internal/website-traffic', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  await requireStaff(event, 'super_admin')
  const query = getQuery(event)
  if (Object.keys(query).some((key) => key !== 'days')) applicationFailure(422)
  return websiteTraffic(reportDays(query.days))
})
