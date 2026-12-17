import { auditStaffAccountRead } from '../../../utils/staff-account-read'
import { client } from '../../../../lib/db'
import { applicationRoute } from '../../../utils/application-error'
import { requireStaff } from '../../../utils/customer-account'
import { listLicenceTerms } from '../../../utils/licence-terms'

export default applicationRoute('/api/internal/licence-terms/[accountId]', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const accountId = getRouterParam(event, 'accountId') || ''
  const terms = await listLicenceTerms(client, accountId)
  await auditStaffAccountRead(client, accountId, actor.id, 'staff.licence_terms_viewed')
  return { terms }
})
