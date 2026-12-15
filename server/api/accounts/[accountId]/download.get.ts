import { windowsStoreUrl } from '~~/lib/desktop-download-platforms'
import { ApplicationError, applicationRoute } from '~~/server/utils/application-error'
import { requireAccount } from '~~/server/utils/customer-account'
import { listDesktopInstallers } from '~~/server/utils/desktop-installers'

export default applicationRoute('/api/accounts/[accountId]/download', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  await requireAccount(event, getRouterParam(event, 'accountId') || '')
  const installers = await listDesktopInstallers().catch((error: unknown) => {
    if (error instanceof ApplicationError && error.code === 'DEPENDENCY_UNAVAILABLE') return []
    throw error
  })
  return {
    installers: installers.filter(({ platform }) => platform !== 'windows-x64'),
    windowsStoreUrl,
  }
})
