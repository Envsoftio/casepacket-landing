import { applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { getLicenceTrial, licenceTrialsEnabled } from '../../../utils/licence-trials'
import { listLicencePlans, publicPlan } from '../../../utils/licence-plans'
import { canManageBilling } from '../../../utils/licence-access'
import { canUseOrganisationAsPersonal } from '../../../../lib/customer-accounts'
import { client } from '../../../../lib/db'

export default applicationRoute('/api/accounts/[accountId]/overview', async (event) => {
  const accountId = getRouterParam(event, 'accountId') || ''
  const { account, user } = await requireAccount(event, accountId)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const canBill = canManageBilling(account.role)
  const ownsFirm = account.accountType === 'organisation' && account.role === 'owner'
  const [members, trial, plans, paid, canSwitchToPersonal] = await Promise.all([
    account.accountType === 'organisation'
      ? client.execute({
          sql: 'SELECT COUNT(*) AS count FROM account_membership WHERE account_id = ?',
          args: [accountId],
        })
      : null,
    canBill ? getLicenceTrial(client, accountId) : null,
    canBill ? listLicencePlans(client, account.accountType) : [],
    ownsFirm
      ? client.execute({
          sql: "SELECT 1 FROM licence_term WHERE account_id = ? AND source = 'purchase' LIMIT 1",
          args: [accountId],
        })
      : null,
    ownsFirm ? canUseOrganisationAsPersonal(client, accountId, user.id) : false,
  ])
  const trialsEnabled = licenceTrialsEnabled()
  return {
    account,
    memberCount: members ? Number(members.rows[0]?.count || 0) : null,
    canBill,
    showFirmSetup: ownsFirm && Number(members?.rows[0]?.count) === 1 && !paid?.rows.length,
    canSwitchToPersonal,
    trial: trial && (trialsEnabled || trial.status !== 'available') ? trial : null,
    canActivateDesktopTrial:
      trialsEnabled && account.role === 'owner' && trial?.status === 'available',
    plans: plans
      .slice(0, 3)
      .map(publicPlan)
      .map(({ id, name, monthlyPrice }) => ({ id, name, monthlyPrice })),
  }
})
