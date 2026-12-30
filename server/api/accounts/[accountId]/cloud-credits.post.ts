import { client } from '../../../../lib/db'
import { applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { readSameOriginJson } from '../../../utils/json-request'
import { setCloudMemberCap } from '../../../utils/cloud-credits'

export default applicationRoute('/api/accounts/[accountId]/cloud-credits', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const { account, user } = await requireAccount(event, getRouterParam(event, 'accountId') || '')
  return setCloudMemberCap(client, account.id, user.id, await readSameOriginJson(event))
})
