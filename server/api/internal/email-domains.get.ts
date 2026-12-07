import { client } from '../../../lib/db'
import { applicationRoute } from '../../utils/application-error'
import { requireStaff } from '../../utils/customer-account'

export default applicationRoute('/api/internal/email-domains', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  await requireStaff(event, 'super_admin')
  const [rules, refusals] = await client.batch(
    [
      'SELECT domain, rule, reason, created_at FROM email_domain_rule ORDER BY domain',
      {
        sql: `SELECT domain, reason, COUNT(*) AS count FROM email_domain_refusal
        WHERE created_at >= ? GROUP BY domain, reason ORDER BY count DESC, domain, reason`,
        args: [Date.now() - 30 * 24 * 60 * 60_000],
      },
    ],
    'read',
  )
  return { rules: rules!.rows, refusals: refusals!.rows }
})
