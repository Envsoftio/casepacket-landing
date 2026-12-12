import { isDesktopDownloadPlatform, windowsStoreUrl } from '~~/lib/desktop-download-platforms'
import { applicationFailure, applicationRoute } from '~~/server/utils/application-error'
import { requireAccount } from '~~/server/utils/customer-account'
import { getDesktopInstaller } from '~~/server/utils/desktop-installers'
import { readSameOriginJson } from '~~/server/utils/json-request'

export default applicationRoute('/api/accounts/[accountId]/download', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const accountId = getRouterParam(event, 'accountId') || ''
  await requireAccount(event, accountId)
  const { platform, version, releaseTag } = await readSameOriginJson(event)
  if (!isDesktopDownloadPlatform(platform) || typeof version !== 'string') applicationFailure(422)

  if (!platform.startsWith('macos-')) return { url: windowsStoreUrl }
  const installer = await getDesktopInstaller(platform)
  if (version !== installer.version || releaseTag !== installer.releaseTag) applicationFailure(409)

  const query = new URLSearchParams({ releaseTag: installer.releaseTag })
  return { url: `/api/accounts/${encodeURIComponent(accountId)}/download/${platform}?${query}` }
})
