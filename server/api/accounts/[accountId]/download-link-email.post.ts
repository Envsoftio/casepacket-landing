import { client } from '../../../../lib/db'
import { reserveDownloadLinkEmail } from '../../../../lib/download-link-email'
import { sendAccountEmail } from '../../../../lib/mail'
import { applicationFailure, applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { requireSamePortalOrigin } from '../../../utils/portal-request-origin'

export default applicationRoute('/api/accounts/[accountId]/download-link-email', async (event) => {
  const origin = requireSamePortalOrigin(event)
  const { account, user } = await requireAccount(event, getRouterParam(event, 'accountId') || '')
  setHeader(event, 'Cache-Control', 'private, no-store')
  if (!(await reserveDownloadLinkEmail(client, user.id))) applicationFailure(429)
  const url = new URL(`/a/${encodeURIComponent(account.id)}/download`, origin)
  try {
    await sendAccountEmail(user.email, url.href, { kind: 'desktop-download-link' })
  } catch {
    applicationFailure(503)
  }
  return { sent: true }
})
