import { overviewUsage } from '../../utils/customer-usage'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { client } from '../../../lib/db'
import { requireStaff } from '../../utils/customer-account'
import {
  auditActivityRead,
  businessOperations,
  customerIssues,
} from '../../utils/customer-activity'
import { signupOverview } from '../../utils/signup-overview'
import { recentServiceFailures } from '../../utils/service-failure'

export default applicationRoute('/api/internal/overview', async (event) => {
  const actor = await requireStaff(event, 'super_admin')
  if (Object.keys(getQuery(event)).some((k) => k !== 'days')) applicationFailure(422)
  const days = getQuery(event).days ?? '7'
  if (days !== '7' && days !== '30') applicationFailure(422)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const now = Date.now()
  const since = now - Number(days) * 86_400_000
  const [counts, issues, failures, signups, usage] = await Promise.all([
    businessOperations(client, since),
    customerIssues(client),
    recentServiceFailures(client, now),
    signupOverview(client, since, now),
    overviewUsage(client, now, since),
  ])
  await auditActivityRead(client, actor.id)
  return { usage, counts, issues, failures, signupOverview: signups, checkedAt: now }
})
