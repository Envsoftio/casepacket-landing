import { appActions, features } from '../../utils/ai-reporting'
import { milestones, stages, activities, sorts, type Options } from '../../utils/customer-usage'
import { reportPage } from '../../utils/report-query'
import { randomUUID } from 'node:crypto'
import { applicationRoute, applicationFailure } from '../../utils/application-error'
import { client } from '../../../lib/db'
import { requireStaff } from '../../utils/customer-account'
import { listCustomers } from '../../utils/customer-directory'

export default applicationRoute('/api/internal/customers', async (event) => {
  const actor = await requireStaff(event, 'super_admin')
  setHeader(event, 'Cache-Control', 'private, no-store')
  const query = getQuery(event)
  const allowed: Record<string, string[]> = {
    activity: activities,
    stage: query.days && !query.action ? milestones.map(([label]) => label) : stages,
    attention: ['1'],
    sort: Object.keys(sorts),
    direction: ['asc', 'desc'],
    days: ['7', '30', '90'],
    action: [
      ...features,
      ...Array.from(features, (f) => 'model-' + f),
      ...appActions,
      'active_hour',
      'ai_executed',
      'background_facts',
    ],
  }
  for (const [key, value] of Object.entries(query)) {
    if (
      typeof value !== 'string' ||
      (!['page', 'search', 'signup', 'trial'].includes(key) &&
        (!Object.hasOwn(allowed, key) || !allowed[key]?.includes(value)))
    )
      applicationFailure(422)
  }
  if (
    (query.search !== undefined && typeof query.search !== 'string') ||
    (query.page !== undefined && typeof query.page !== 'string') ||
    (query.signup !== undefined &&
      query.signup !== 'personal' &&
      query.signup !== 'organisation' &&
      query.signup !== 'unrecorded') ||
    (query.trial !== undefined &&
      query.trial !== 'used' &&
      query.trial !== 'active' &&
      query.trial !== 'ending-soon')
  )
    applicationFailure(422)
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  const page = reportPage(query.page)
  if (search.length > 100) applicationFailure(422)

  const result = await listCustomers(
    client,
    search,
    page,
    query.trial,
    Date.now(),
    query.signup,
    query as Options,
  )
  await client.execute({
    sql: `INSERT INTO audit_event
      (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
      VALUES (?, ?, 'staff.customers_viewed', 'customer_directory', 'all', 'Viewed customer directory', ?)`,
    args: [randomUUID(), actor.id, Date.now()],
  })
  return result
})
