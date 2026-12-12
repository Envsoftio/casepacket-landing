import { windowsStoreUrl } from '~~/lib/desktop-download-platforms'
import { ApplicationError, applicationRoute } from '~~/server/utils/application-error'
import { requireAccount } from '~~/server/utils/customer-account'
import {
  enabledInstallerPlatforms,
  listDesktopInstallers,
} from '~~/server/utils/desktop-installers'

export default applicationRoute('/api/accounts/[accountId]/download', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  await requireAccount(event, getRouterParam(event, 'accountId') || '')
  if (!enabledInstallerPlatforms().some((platform) => platform.startsWith('macos-')))
    return { installers: [], windowsStoreUrl }

  const installers = await listDesktopInstallers().catch((error: unknown) => {
    if (error instanceof ApplicationError && error.code === 'DEPENDENCY_UNAVAILABLE') return []
    throw error
  })
  return {
    installers: installers.filter(({ platform }) => platform.startsWith('macos-')),
    windowsStoreUrl,
  }
})
