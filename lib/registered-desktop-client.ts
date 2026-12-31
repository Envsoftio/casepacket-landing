import { client } from './db'

import { builtInDesktopClientId } from './registered-desktop-client-id'
export { builtInDesktopClientId } from './registered-desktop-client-id'
const loopbackRedirectUri = 'http://127.0.0.1:3018/oauth/callback'

function localTrialCallbackEnabled() {
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.CASEPACKET_LOCAL_TRIAL_BROWSER_CALLBACK === '1' &&
    process.env.BETTER_AUTH_URL === 'http://localhost:31944' &&
    process.env.TURSO_DATABASE_URL?.startsWith('file:')
  )
}

export const desktopRedirectUri = 'legal.casepacket.studio:/oauth/callback'

export async function isRegisteredDesktopClient(clientId: string, requestedRedirectUri?: string) {
  const required = localTrialCallbackEnabled()
    ? [desktopRedirectUri, loopbackRedirectUri]
    : [desktopRedirectUri]
  if (
    clientId !== builtInDesktopClientId ||
    (requestedRedirectUri !== undefined && !required.includes(requestedRedirectUri))
  )
    return false
  const { rows } = await client.execute({
    sql: `SELECT redirect_uris FROM oauth_client c
      WHERE c.id = c.client_id AND c.client_id = ? AND c.name = 'CasePacket Desktop'
        AND c.disabled = 0
        AND c.application_type = 'native' AND c.token_endpoint_auth_method = 'none'
        AND c.require_pkce = 1
        AND EXISTS (SELECT 1 FROM audit_event a WHERE a.event_type = 'oauth_client.register'
          AND a.subject_type = 'oauth_client' AND a.subject_id = c.client_id)`,
    args: [clientId],
  })
  const raw = rows[0]?.redirect_uris
  if (typeof raw !== 'string') return false
  try {
    const parsed = JSON.parse(raw)
    const redirects = typeof parsed === 'string' ? JSON.parse(parsed) : parsed
    return (
      Array.isArray(redirects) &&
      redirects.length === required.length &&
      required.every((uri) => redirects.includes(uri))
    )
  } catch {
    return false
  }
}
