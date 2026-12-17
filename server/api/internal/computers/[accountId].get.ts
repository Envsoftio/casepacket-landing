import { auditStaffAccountRead } from '../../../utils/staff-account-read'
import { client } from '../../../../lib/db'
import { applicationRoute } from '../../../utils/application-error'
import { requireStaff } from '../../../utils/customer-account'
import { listComputers } from '../../../utils/licence-computers'

export default applicationRoute('/api/internal/computers/[accountId]', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const accountId = getRouterParam(event, 'accountId') || ''
  const [computers, members] = await Promise.all([
    listComputers(client, accountId, actor.id, true),
    client.execute({
      sql: 'SELECT u.id,u.name,u.email FROM account_membership m JOIN user u ON u.id=m.user_id WHERE m.account_id=? ORDER BY u.name,u.email,u.id',
      args: [accountId],
    }),
  ])
  await auditStaffAccountRead(client, accountId, actor.id, 'staff.computers_viewed')
  return {
    viewerId: actor.id,
    computers,
    members: members.rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
    })),
  }
})
