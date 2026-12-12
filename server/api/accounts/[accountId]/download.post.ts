import {
  isDesktopDownloadPlatform,
  windowsStoreUrl,
} from '../../../../lib/desktop-download-platforms'
import { applicationFailure, applicationRoute } from '../../../utils/application-error'
import { requireAccount } from '../../../utils/customer-account'
import { readSameOriginJson } from '../../../utils/json-request'

export default applicationRoute('/api/accounts/[accountId]/download', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const accountId = getRouterParam(event, 'accountId') || ''
  await requireAccount(event, accountId)
  const { platform, version } = await readSameOriginJson(event)
  if (!isDesktopDownloadPlatform(platform) || typeof version !== 'string') applicationFailure(422)

  return { url: windowsStoreUrl }
})
