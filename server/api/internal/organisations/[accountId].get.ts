import { usageSql, summary } from '../../../utils/customer-usage'
import { randomUUID } from 'node:crypto'
import { applicationRoute, applicationFailure } from '../../../utils/application-error'
import { client } from '../../../../lib/db'
import { requireStaff } from '../../../utils/customer-account'
import { getFirmTrialSummary } from '../../../utils/licence-trials'
import { getOrganisationDetails } from '../../../utils/organisation-directory'

export default applicationRoute('/api/internal/organisations/[accountId]', async (event) => {
  const actor = await requireStaff(event, 'super_admin')
  setHeader(event, 'Cache-Control', 'private, no-store')
  if (Object.keys(getQuery(event)).length) applicationFailure(422)
  const accountId = getRouterParam(event, 'accountId') || ''
  if (!/^[0-9a-f-]{36}$/.test(accountId)) applicationFailure(404)

  const details = await getOrganisationDetails(client, accountId)
  if (!details) applicationFailure(404)
  await client.execute({
    sql: `INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
      VALUES (?, ?, 'staff.organisation_viewed', 'account', ?, 'Viewed organisation', ?)`,
    args: [randomUUID(), actor.id, accountId, Date.now()],
  })
  const usage = await client.execute({
    sql: usageSql(Date.now(), 'i.account_id=?') + ' SELECT * FROM usage',
    args: [accountId],
  })
  const members = details.members.map((m) => {
    const { lastUsed, matters, bundles, partial } = summary(
      usage.rows.find((r) => r.user_id === m.userId) ?? {},
    )
    return { ...m, lastUsed, matters, bundles, partial }
  })
  return { ...details, members, firmTrial: await getFirmTrialSummary(client, accountId) }
})
