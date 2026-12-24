import { applicationRoute, applicationFailure } from '../../utils/application-error'
import { readSignedOAuthRequest } from '../../utils/signed-oauth-request'
import { isRegisteredDesktopClient } from '../../../lib/registered-desktop-client'
import { requireCustomer } from '../../utils/customer-account'

export default applicationRoute('/api/portal/oauth-request', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const { user } = await requireCustomer(event)
  const { params: verified } = await readSignedOAuthRequest(new URL(getRequestURL(event)))
  const clientId = verified.get('client_id')
  const redirect = verified.get('redirect_uri')
  if (!clientId || !redirect) applicationFailure(400)
  if (!(await isRegisteredDesktopClient(clientId, redirect))) applicationFailure(403)
  const callback = new URL(redirect)
  return {
    clientName: 'CasePacket Desktop',
    accountEmail: user.email,
    redirectHost: callback.host || callback.protocol.slice(0, -1),
    scope: verified.get('scope') || '',
  }
})
