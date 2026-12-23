import { applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { workspaceDesktopAccess } from '../../../utils/workspace-access'
import { listLicencePlans, publicPlan } from '../../../utils/licence-plans'
import { canManageBilling } from '../../../utils/licence-access'
import { canUseOrganisationAsPersonal } from '../../../../lib/customer-accounts'
import { client } from '../../../../lib/db'
import { downloadEmailResetAt } from '../../../../lib/download-link-email'

export default applicationRoute('/api/accounts/[accountId]/overview', async (event) => {
  const accountId = getRouterParam(event, 'accountId') || ''
  const { account, user } = await requireAccount(event, accountId)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const canBill = canManageBilling(account.role)
  const isFirm = account.accountType === 'organisation'
  const ownsFirm = isFirm && account.role === 'owner'
  const now = Date.now()
  const [members, plans, setup, canSwitchToPersonal, access, emailResetAt] = await Promise.all([
    account.accountType === 'organisation'
      ? client.execute({
          sql: 'SELECT COUNT(*) AS count FROM account_membership WHERE account_id = ?',
          args: [accountId],
        })
      : null,
    canBill ? listLicencePlans(client, account.accountType) : [],
    ownsFirm
      ? client.execute({
          sql: `SELECT
            EXISTS (SELECT 1 FROM licence_term WHERE account_id = a.id AND source = 'purchase') AS purchased,
            EXISTS (SELECT 1 FROM desktop_download WHERE account_id = a.id AND user_id = ?) AS installer_requested,
            EXISTS (SELECT 1 FROM organisation_invitation WHERE account_id = a.id
              AND invitation_type = 'member' AND invitation_status = 'pending' AND expires_at > ?) AS invited
            FROM customer_account a WHERE a.id = ?`,
          args: [user.id, now, accountId],
        })
      : null,
    ownsFirm ? canUseOrganisationAsPersonal(client, accountId, user.id) : false,
    workspaceDesktopAccess(client, account, user.id, now),
    downloadEmailResetAt(client, user.id, now),
  ])
  const memberCount = members ? Number(members.rows[0]?.count || 0) : null
  const progress = setup?.rows[0]
  return {
    account,
    memberCount,
    canBill,
    emailResetAt,
    firmSetup:
      progress &&
      !progress.purchased &&
      !access.licenceTerm &&
      !access.licenceEnded &&
      access.trial?.status !== 'ended'
        ? {
            installerRequested: Boolean(progress.installer_requested),
            teamInvited: (memberCount ?? 0) > 1 || Boolean(progress.invited),
          }
        : null,
    canSwitchToPersonal,
    ...access,
    plans: plans
      .slice(0, 3)
      .map(publicPlan)
      .map(({ id, name, monthlyPrice }) => ({ id, name, monthlyPrice })),
  }
})
