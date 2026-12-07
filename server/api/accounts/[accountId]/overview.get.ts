import { applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import {
  getFirmTrialSummary,
  getLicenceTrial,
  licenceTrialsEnabled,
  workspaceTrialAccess,
} from '../../../utils/licence-trials'
import { listLicencePlans, publicPlan } from '../../../utils/licence-plans'
import { canManageBilling } from '../../../utils/licence-access'
import { canUseOrganisationAsPersonal } from '../../../../lib/customer-accounts'
import { client } from '../../../../lib/db'

export default applicationRoute('/api/accounts/[accountId]/overview', async (event) => {
  const accountId = getRouterParam(event, 'accountId') || ''
  const { account, user } = await requireAccount(event, accountId)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const canBill = canManageBilling(account.role)
  const isFirm = account.accountType === 'organisation'
  const ownsFirm = isFirm && account.role === 'owner'
  const now = Date.now()
  const [members, personalTrial, plans, paid, canSwitchToPersonal, firmTrial, access] =
    await Promise.all([
      account.accountType === 'organisation'
        ? client.execute({
            sql: 'SELECT COUNT(*) AS count FROM account_membership WHERE account_id = ?',
            args: [accountId],
          })
        : null,
      !isFirm && canBill ? getLicenceTrial(client, accountId, now) : null,
      canBill ? listLicencePlans(client, account.accountType) : [],
      ownsFirm
        ? client.execute({
            sql: "SELECT 1 FROM licence_term WHERE account_id = ? AND source = 'purchase' LIMIT 1",
            args: [accountId],
          })
        : null,
      ownsFirm ? canUseOrganisationAsPersonal(client, accountId, user.id) : false,
      isFirm ? getFirmTrialSummary(client, accountId, now) : null,
      workspaceTrialAccess(client, accountId, user.id, now),
    ])
  const trialsEnabled = licenceTrialsEnabled()
  const trial = firmTrial?.trial ?? personalTrial
  return {
    account,
    memberCount: members ? Number(members.rows[0]?.count || 0) : null,
    canBill,
    showFirmSetup: ownsFirm && Number(members?.rows[0]?.count) === 1 && !paid?.rows.length,
    canSwitchToPersonal,
    trial: trial && (trialsEnabled || trial.status !== 'available') ? trial : null,
    firmTrial,
    trialAccess: access,
    canActivateDesktopTrial: access.canStart || access.canJoin,
    plans: plans
      .slice(0, 3)
      .map(publicPlan)
      .map(({ id, name, monthlyPrice }) => ({ id, name, monthlyPrice })),
  }
})
