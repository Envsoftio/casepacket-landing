import { reportDays, reportPage } from '../../utils/report-query'
import { client } from '../../../lib/db'
import { applicationRoute, applicationFailure } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'
import {
  aiReportingFilters,
  readAiInstallation,
  readAiReports,
  readAiReportUsage,
} from '../../utils/ai-reporting'

export default applicationRoute('/api/internal/ai-reporting', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const query = getQuery(event)
  const days = reportDays(query.days)
  const page = reportPage(query.page, 10000)
  if (
    (query.scope !== undefined && query.scope !== 'installations') ||
    (query.installation !== undefined && typeof query.installation !== 'string')
  )
    applicationFailure(422)
  const installations = await readAiReports(client, actor.id, page, days, aiReportingFilters(query))
  const usage = query.scope === 'installations' ? null : await readAiReportUsage(client, days)
  const detail =
    typeof query.installation === 'string'
      ? await readAiInstallation(client, actor.id, query.installation, days)
      : null
  return { installations, usage, detail, page }
})
