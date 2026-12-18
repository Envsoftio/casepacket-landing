import { auth } from '../../../lib/auth'
import { portalOrigins } from '../../../lib/portal-origins'
import { applicationFailure, applicationRoute } from '../../utils/application-error'

export default applicationRoute('/api/auth/[...all]', async (event) => {
  const request = toWebRequest(event)
  const path = new URL(request.url).pathname
  if (
    request.method === 'POST' &&
    path.includes('/auth/email-otp/') &&
    !portalOrigins().includes(request.headers.get('origin') || '')
  ) {
    return Response.json({ code: 'INVALID_ORIGIN' }, { status: 403 })
  }
  const response = await auth.handler(request).catch(() => applicationFailure(503))
  if (path.endsWith('/email-otp/verify-email') && [400, 403].includes(response.status)) {
    const { code } = await response
      .clone()
      .json()
      .catch(() => ({}))
    if (['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS', 'USER_NOT_FOUND'].includes(code)) {
      return Response.json(
        { code: 'INVALID_OTP', message: 'The confirmation code could not be used.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  }
  return response
})
