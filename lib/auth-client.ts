import { createAuthClient } from 'better-auth/vue'
import { emailOTPClient, inferAdditionalFields } from 'better-auth/client/plugins'
import type { auth } from './auth'
import { oauthProviderClient } from '@better-auth/oauth-provider/client'

export const emailVerificationStorageKey = 'casepacket-email-verification'

export const authClient = createAuthClient({
  plugins: [oauthProviderClient(), inferAdditionalFields<typeof auth>()],
})

// The combined desktop form completes the signed continuation before opening the app.
export const desktopSignInClient = createAuthClient({
  disableDefaultFetchPlugins: true,
  plugins: [oauthProviderClient(), emailOTPClient()],
})

export const emailVerificationClient = createAuthClient({
  plugins: [emailOTPClient()],
})
