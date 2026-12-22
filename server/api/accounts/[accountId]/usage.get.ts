import { client } from '../../../../lib/db'
import { applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { personalUsage } from '../../../utils/customer-usage'

export default applicationRoute('/api/accounts/[accountId]/usage', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const accountId = getRouterParam(event, 'accountId') || ''
  const { user } = await requireAccount(event, accountId)
  return { viewerId: user.id, ...(await personalUsage(client, accountId, user.id)) }
})
