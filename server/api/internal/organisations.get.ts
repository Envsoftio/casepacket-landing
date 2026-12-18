import { reportPage } from '../../utils/report-query'
import { randomUUID } from 'node:crypto'
import { applicationRoute, applicationFailure } from '../../utils/application-error'
import { client } from '../../../lib/db'
import { requireStaff } from '../../utils/customer-account'
import { listOrganisations } from '../../utils/organisation-directory'

export default applicationRoute('/api/internal/organisations', async (event) => {
  const actor = await requireStaff(event, 'super_admin')
  const query = getQuery(event)
  if (
    (query.search !== undefined && typeof query.search !== 'string') ||
    (query.page !== undefined && typeof query.page !== 'string')
  )
    applicationFailure(422)
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  const page = reportPage(query.page)
  if (search.length > 100) applicationFailure(422)

  const result = await listOrganisations(client, search, page)
  await client.execute({
    sql: `INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
      VALUES (?, ?, 'staff.organisations_viewed', 'organisation_directory', 'all', 'Viewed organisation directory', ?)`,
    args: [randomUUID(), actor.id, Date.now()],
  })
  return result
})
