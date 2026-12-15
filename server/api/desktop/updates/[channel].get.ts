import { portalBaseUrl } from '../../../../lib/portal-origins.ts'
import { applicationFailure, applicationRoute } from '../../../utils/application-error'
import { requireDesktopUpdateAccount } from '../../../utils/desktop-update-account'
import { portalRequestOrigin } from '../../../utils/portal-request-origin'
import {
  getDesktopUpdateManifest,
  isDesktopUpdateChannel,
  isDesktopUpdatePlatform,
} from '../../../utils/desktop-update-releases'

export default applicationRoute('/api/desktop/updates/[channel]', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const channel = getRouterParam(event, 'channel')
  if (channel === 'verification') return sendNoContent(event)
  if (!isDesktopUpdateChannel(channel)) applicationFailure(404)
  setHeader(event, 'X-CasePacket-Update-Protocol', '2')
  setHeader(event, 'X-CasePacket-Update-Plain-Version', '1')
  const { platform } = getQuery(event)
  if (channel === 'unsigned' && platform === 'linux-x86_64')
    setHeader(event, 'X-CasePacket-Update-Linux-AppImage', '1')
  if (platform === 'linux-x86_64-deb') setHeader(event, 'X-CasePacket-Update-Linux-Deb', '1')
  await requireDesktopUpdateAccount(event)
  if (platform !== undefined && !isDesktopUpdatePlatform(platform)) applicationFailure(400)
  const origin = portalRequestOrigin(event) ?? new URL(portalBaseUrl()).origin
  const manifest = await getDesktopUpdateManifest(channel, origin, platform)
  return manifest ?? sendNoContent(event)
})
