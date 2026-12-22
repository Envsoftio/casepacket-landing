import { randomUUID } from 'node:crypto'
import { client } from '~~/lib/db'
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
  const { user } = await requireAccount(event, accountId)
  const { platform, version, releaseTag, format } = await readSameOriginJson(event)
  if (!isDesktopDownloadPlatform(platform) || typeof version !== 'string') applicationFailure(422)

  const record = async (release: string) =>
    client.execute({
      sql: 'INSERT INTO desktop_download(id,account_id,user_id,platform,version,requested_at) VALUES (?,?,?,?,?,?)',
      args: [randomUUID(), accountId, user.id, platform, release, Date.now()],
    })
  if (platform === 'windows-x64' && format === undefined) {
    await record('store')
    return { url: windowsStoreUrl }
  }
  if (format !== undefined && !isDesktopDownloadFormat(platform, format)) applicationFailure(422)
  const installer = await getDesktopInstaller(platform, format)
  if (version !== installer.version || releaseTag !== installer.releaseTag) applicationFailure(409)

  const query = new URLSearchParams({ releaseTag: installer.releaseTag })
  if (platform === 'windows-x64' || platform === 'linux-x64')
    query.set('format', installer.extension)
  await record(installer.version)
  return { url: `/api/accounts/${encodeURIComponent(accountId)}/download/${platform}?${query}` }
})
