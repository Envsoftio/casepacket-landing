import { client } from '../../../../lib/db'
import { applicationFailure, applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { readSameOriginJson } from '../../../utils/json-request'
import { canManageBilling } from '../../../utils/licence-access'
import { quoteAdjustment } from '../../../utils/licence-adjustments'
import { checkoutPurchase, quoteCouponPurchase } from '../../../utils/licence-purchases'
import { portalRequestOrigin } from '../../../utils/portal-request-origin'

export default applicationRoute('/api/accounts/[accountId]/checkout', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const { account, user } = await requireAccount(event, getRouterParam(event, 'accountId') || '')
  if (!canManageBilling(account.role)) applicationFailure(403)
  const input = await readSameOriginJson(event)
  if (input.action === 'quote-change') {
    return {
      change: await quoteAdjustment(client, account.id, input),
      quote: null,
      checkoutUrl: null,
    }
  }
  if (input.action === 'quote-coupon') {
    return {
      quote: await quoteCouponPurchase(client, account.id, user.id, input),
      checkoutUrl: null,
    }
  }
  const origin = portalRequestOrigin(event) ?? undefined
  return { ...(await checkoutPurchase(client, account.id, user.id, input, origin)), quote: null }
})
