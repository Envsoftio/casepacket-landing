import {
  isDesktopDownloadFormat,
  isDesktopDownloadPlatform,
  windowsStoreUrl,
} from '~~/lib/desktop-download-platforms'
import { applicationFailure, applicationRoute } from '~~/server/utils/application-error'
import { requireAccount } from '~~/server/utils/customer-account'
import { getDesktopInstaller } from '~~/server/utils/desktop-installers'
import { readSameOriginJson } from '~~/server/utils/json-request'

export default applicationRoute('/api/accounts/[accountId]/download', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const accountId = getRouterParam(event, 'accountId') || ''
  await requireAccount(event, accountId)
  const { platform, version, releaseTag, format } = await readSameOriginJson(event)
  if (!isDesktopDownloadPlatform(platform) || typeof version !== 'string') applicationFailure(422)

  if (platform === 'windows-x64' && format === undefined) return { url: windowsStoreUrl }
  if (format !== undefined && !isDesktopDownloadFormat(platform, format)) applicationFailure(422)
  const installer = await getDesktopInstaller(platform, format)
  if (version !== installer.version || releaseTag !== installer.releaseTag) applicationFailure(409)

  const query = new URLSearchParams({ releaseTag: installer.releaseTag })
  if (platform === 'windows-x64' || platform === 'linux-x64')
    query.set('format', installer.extension)
  return { url: `/api/accounts/${encodeURIComponent(accountId)}/download/${platform}?${query}` }
})
