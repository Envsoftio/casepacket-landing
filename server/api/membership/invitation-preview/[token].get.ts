import { client } from '../../../../lib/db'
import { invitationPreview } from '../../../../lib/invitation-preview'
import { applicationFailure, applicationRoute } from '../../../utils/application-error'

export default applicationRoute('/api/membership/invitation-preview/[token]', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const preview = await invitationPreview(client, getRouterParam(event, 'token'))
  if (!preview) applicationFailure(404)
  return preview
})
