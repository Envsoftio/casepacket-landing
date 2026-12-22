import { client } from '../../../../lib/db'
import { downloadEmailResetAt, reserveDownloadLinkEmail } from '../../../../lib/download-link-email'
import { sendAccountEmail } from '../../../../lib/mail'
import { applicationFailure, applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { requireSamePortalOrigin } from '../../../utils/portal-request-origin'

export default applicationRoute('/api/accounts/[accountId]/download-link-email', async (event) => {
  const origin = requireSamePortalOrigin(event)
  const { account, user } = await requireAccount(event, getRouterParam(event, 'accountId') || '')
  setHeader(event, 'Cache-Control', 'private, no-store')
  const reserved = await reserveDownloadLinkEmail(client, user.id)
  const resetAt = await downloadEmailResetAt(client, user.id)
  if (resetAt)
    setHeader(event, 'Retry-After', Math.max(1, Math.ceil((resetAt - Date.now()) / 1000)))
  if (!reserved) applicationFailure(429)
  const url = new URL(`/a/${encodeURIComponent(account.id)}/download`, origin)
  try {
    await sendAccountEmail(user.email, url.href, { kind: 'desktop-download-link' })
  } catch {
    applicationFailure(503)
  }
  return { sent: true, resetAt }
})
