import { listAiModels } from '../../utils/ai-model-registry'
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
  const [usage, registry] = await Promise.all([
    readAiReportUsage(client, reportDays(days)),
    listAiModels(client),
  ])
  const names = new Map(registry.map((m) => [m.id, m.displayName]))
  const reported = new Set(
    [...usage.models, ...usage.attempts, ...usage.releases, ...usage.tokenUsage].map(
      (row) => row.model,
    ),
  )
  const modelNames: Record<string, string> = {}
  for (const id of reported) modelNames[id] = names.get(id) ?? 'Unknown model'
  return { ...usage, modelNames, canViewCustomers: staff.role === 'super_admin' }
})
