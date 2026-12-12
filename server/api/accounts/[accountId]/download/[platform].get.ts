import {
  isDesktopDownloadPlatform,
  windowsStoreUrl,
} from '../../../../../lib/desktop-download-platforms'
import { applicationFailure, applicationRoute } from '../../../../utils/application-error'
import { requireAccount } from '../../../../utils/customer-account'

export default applicationRoute('/api/accounts/[accountId]/download/[platform]', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  await requireAccount(event, getRouterParam(event, 'accountId') || '')
  if (!isDesktopDownloadPlatform(getRouterParam(event, 'platform'))) applicationFailure(422)
  return sendRedirect(event, windowsStoreUrl, 302)
})
