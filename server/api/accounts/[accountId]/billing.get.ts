import { client } from '../../../../lib/db'
import { applicationFailure, applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { canManageBilling } from '../../../utils/licence-access'
import { changeOptions } from '../../../utils/licence-adjustments'
import {
  cloudBalance,
  cloudCreditPacks,
  cloudPassEnd,
  topUpLifetime,
} from '../../../utils/cloud-credits'
import { listLicencePlans, publicPlan } from '../../../utils/licence-plans'
import { getLicenceTrial, workspaceTrialAccess } from '../../../utils/licence-trials'
import { accountPurchases, maxDeviceQuantity } from '../../../utils/licence-purchases'
import {
  checkoutEnabled,
  checkoutMode,
  minimumLinkWindow,
} from '../../../utils/razorpay-payment-links'
import { listPrepaidDiscounts, publicDiscount } from '../../../utils/prepaid-discounts'
import {
  assignedLicenceSeats,
  currentLicenceTerm,
  staffTermEndedForPurchase,
} from '../../../utils/licence-terms'

export default applicationRoute('/api/accounts/[accountId]/billing', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const { account, user } = await requireAccount(event, getRouterParam(event, 'accountId') || '')
  if (!canManageBilling(account.role)) applicationFailure(403)
  const now = Date.now()
  const [plans, trial, purchases, discounts, term, assignedSeats] = await Promise.all([
    listLicencePlans(client, account.accountType),
    getLicenceTrial(client, account.id, now),
    accountPurchases(client, account.id),
    listPrepaidDiscounts(client),
    currentLicenceTerm(client, account.id, now),
    assignedLicenceSeats(client, account.id),
  ])
  const showTrial =
    !term &&
    (trial.status !== 'available' ||
      (await workspaceTrialAccess(client, account.id, user.id, now)).canStart)
  const mode = checkoutMode()
  const canCheckout = checkoutEnabled()
  const passEnd =
    canCheckout && term?.source === 'purchase' ? await cloudPassEnd(client, account.id, now) : null
  const staffTermEnded =
    term?.source === 'purchase' &&
    (await staffTermEndedForPurchase(client, account.id, term.startsAt))
  return {
    ...purchases,
    changeOptions: passEnd ? await changeOptions(client, account.id, now) : null,
    topUpPacks: passEnd && passEnd > now + minimumLinkWindow ? cloudCreditPacks : [],
    topUpExpiryIfPaidNow: now + topUpLifetime,
    pooledCredits: account.accountType === 'organisation',
    cloudCredits:
      term?.source === 'purchase' ? await cloudBalance(client, account.id, user.id, now) : null,
    licenceTerm: term
      ? {
          startsAt: term.startsAt,
          endsAt: term.endsAt,
          seatQuantity: term.seatQuantity,
          source: term.source,
        }
      : null,
    staffTermEnded,
    assignedSeats,
    canPurchase: canCheckout,
    checkoutEnabled: mode !== null,
    checkoutMode: mode,
    maxDeviceQuantity,
    plans: plans.map(publicPlan),
    discounts: discounts.map(publicDiscount),
    trial: showTrial ? trial : null,
  }
})
