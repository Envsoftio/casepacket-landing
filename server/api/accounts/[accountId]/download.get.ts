import { windowsStoreUrl } from '~~/lib/desktop-download-platforms'
import { applicationRoute } from '~~/server/utils/application-error'
import { requireAccount } from '~~/server/utils/customer-account'
import { listDesktopInstallers } from '~~/server/utils/desktop-installers'

export default applicationRoute('/api/accounts/[accountId]/download', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  await requireAccount(event, getRouterParam(event, 'accountId') || '')
  return {
    installers: await listDesktopInstallers(),
    windowsStoreUrl,
  }
})
