import {
  isDesktopDownloadPlatform,
  isLinuxDownloadFormat,
  windowsStoreUrl,
} from '~~/lib/desktop-download-platforms'
import { applicationFailure, applicationRoute } from '~~/server/utils/application-error'
import { requireAccount } from '~~/server/utils/customer-account'
import { getDesktopInstaller } from '~~/server/utils/desktop-installers'
import { sendReleaseAsset } from '~~/server/utils/desktop-release-response'

export default applicationRoute('/api/accounts/[accountId]/download/[platform]', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  await requireAccount(event, getRouterParam(event, 'accountId') || '')
  const platform = getRouterParam(event, 'platform')
  if (!isDesktopDownloadPlatform(platform)) applicationFailure(422)
  if (platform === 'windows-x64') return sendRedirect(event, windowsStoreUrl, 302)

  const requestSite = getHeader(event, 'sec-fetch-site')
  if (requestSite && requestSite !== 'same-origin') applicationFailure(403)
  const { releaseTag, format } = getQuery(event)
  if (typeof releaseTag !== 'string') applicationFailure(422)
  if (format !== undefined && (platform !== 'linux-x64' || !isLinuxDownloadFormat(format)))
    applicationFailure(422)

  const installer = await getDesktopInstaller(platform, format)
  if (releaseTag !== installer.releaseTag) applicationFailure(409)
  return sendReleaseAsset(event, installer.asset)
})
