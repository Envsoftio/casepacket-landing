import { desktopSignInClient } from '~~/lib/auth-client'

export interface DesktopRequest {
  clientId: string
  state: string
  redirectUri: string
  signed: string
  freshLogin: boolean
}

export async function openDesktop(start: DesktopRequest, continuation: string) {
  const next = new URL(continuation, window.location.origin)
  if (next.origin !== window.location.origin || next.pathname !== '/consent')
    throw new Error('Invalid desktop sign-in continuation')
  const { desktop: continued } = await $fetch<{ desktop: DesktopRequest | null }>(
    '/api/portal/desktop-sign-in' + next.search,
  )
  if (
    !continued ||
    (['clientId', 'state', 'redirectUri'] as const).some((key) => continued[key] !== start[key])
  )
    throw new Error('Desktop sign-in request changed')
  const approval = await desktopSignInClient.oauth2.consent({
    accept: true,
    oauth_query: continued.signed,
  })
  if (approval.error || !approval.data?.url) throw new Error('Unable to complete desktop sign-in')
  const callback = new URL(approval.data.url)
  const destination = new URL(callback)
  destination.search = ''
  if (
    destination.href !== start.redirectUri ||
    callback.hash ||
    callback.searchParams.getAll('state').length !== 1 ||
    callback.searchParams.get('state') !== start.state ||
    callback.searchParams.getAll('code').length !== 1 ||
    !callback.searchParams.get('code')
  )
    throw new Error('Invalid desktop callback')
  window.location.assign(callback.href)
}
