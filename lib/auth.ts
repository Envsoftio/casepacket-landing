import { signupAttribution } from '../shared/acquisition'
import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { emailOTP, jwt } from 'better-auth/plugins'
import { oauthProvider } from '@better-auth/oauth-provider'
import { client, db } from './db'
import { listDesktopTrialWorkspaces } from '../server/utils/licence-trials'
import { ensureInitialAccount, listCustomerAccounts } from './customer-accounts'
import * as schema from './auth-schema'
import { sendAccountEmail } from './mail'
import { signupDetails } from './signup-details'
import { invitationPreview } from './invitation-preview'
import { reserveVerificationEmail } from './verification-email'
import { canonicalEmail, normaliseEmail } from './email-address'
import { allowAuthRequest, authRequestIp } from './account-auth-limits'
import { checkEmailAddress, refusesTemporarySignIn } from '../server/utils/email-domain-policy'
import { casePacketEnv } from './casepacket-env.mjs'
import { getStaffAccess } from './staff-access'
import { isRegisteredDesktopClient } from './registered-desktop-client'
import { portalBaseUrl, portalOrigins } from './portal-origins'

const retiredDesktopClientId = 'matterdraft-studio-desktop'
const baseURL = portalBaseUrl()
if (process.env.NODE_ENV === 'production' && !process.env.BETTER_AUTH_SECRET) {
  throw new Error('BETTER_AUTH_SECRET is required in production')
}

async function sendWelcomeEmail(user: {
  id: string
  email: string
  signupOrganisationName?: string | null
}) {
  try {
    // Concurrent verification requests can both reach this hook. Only one claims delivery.
    const { rowsAffected } = await client.execute({
      sql: 'UPDATE user SET welcome_email_attempted_at = ? WHERE id = ? AND welcome_email_attempted_at IS NULL',
      args: [Date.now(), user.id],
    })
    if (!rowsAffected) return

    await sendAccountEmail(user.email, new URL('/portal', baseURL).href, {
      kind: 'welcome',
      organisationName: user.signupOrganisationName ?? undefined,
    })
    await client.execute({
      sql: 'UPDATE user SET welcome_email_sent_at = ? WHERE id = ?',
      args: [Date.now(), user.id],
    })
  } catch {
    // Verification has already succeeded. Keep the claim if SMTP acceptance is uncertain.
    console.error('Could not complete CasePacket welcome email delivery', { userId: user.id })
  }
}

function temporarySignInError() {
  const support = normaliseEmail(casePacketEnv('SUPPORT_EMAIL') || '')?.email
  const contact = support ? ` (${support})` : ''
  return new APIError('FORBIDDEN', {
    code: 'TEMPORARY_EMAIL',
    message: `Temporary email addresses can't be used with CasePacket. Contact support${contact} to move your account to another email.`,
  })
}

async function requireDesktopCustomer(
  user?: { id: string; email: string; emailVerified: boolean } | null,
) {
  if (!user?.emailVerified || (await getStaffAccess(user.id))) {
    const message = 'Use a verified customer account to connect the desktop app.'
    throw new APIError('FORBIDDEN', {
      error: 'access_denied',
      error_description: message,
      message,
    })
  }
  if (await refusesTemporarySignIn(client, user.email)) throw temporarySignInError()
}

export const auth = betterAuth({
  appName: 'CasePacket',
  // Propagate unexpected errors to the sanitized route handler. The default
  // router logs the entire database error, including session parameters.
  onAPIError: { throw: true },
  logger: {
    level: 'warn',
    log(level) {
      if (level === 'error') console.error('Authentication service error')
      else if (level === 'warn') console.warn('Authentication service warning')
    },
  },
  baseURL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: portalOrigins(baseURL),
  database: drizzleAdapter(db, { provider: 'sqlite', schema, transaction: true }),
  user: {
    additionalFields: {
      signupSource: { type: 'string', required: false, returned: false },
      signupEntry: { type: 'string', required: false, returned: false },
      signupCta: { type: 'string', required: false, returned: false },
      signupAccountType: { type: 'string', required: false },
      signupOrganisationName: { type: 'string', required: false },
      signupTeamSize: { type: 'string', required: false },
      contactMobile: { type: 'string', required: false },
      signupAccountId: { type: 'string', required: false, input: false },
      canonicalEmail: { type: 'string', required: false, input: false, returned: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({ data: { ...user, canonicalEmail: canonicalEmail(user.email) } }),
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) =>
      sendAccountEmail(user.email, url, { kind: 'password-reset' }),
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    afterEmailVerification: async (user) => {
      try {
        await ensureInitialAccount(user)
      } catch {
        console.error('Could not create initial CasePacket workspace', { userId: user.id })
      }
      await sendWelcomeEmail(user)
    },
  },
  disabledPaths: [
    '/token',
    '/verify-email',
    '/send-verification-email',
    '/sign-in/email-otp',
    '/email-otp/check-verification-otp',
    '/email-otp/request-password-reset',
    '/email-otp/reset-password',
    '/forget-password/email-otp',
    '/email-otp/request-email-change',
    '/email-otp/change-email',
  ],
  hooks: {
    before: createAuthMiddleware(async ({ path, query, body, json, request, headers, context }) => {
      const action =
        path === '/sign-up/email'
          ? 'signup'
          : path === '/sign-in/email'
            ? 'signin'
            : path === '/email-otp/send-verification-otp'
              ? 'verification'
              : null
      if (action && body && typeof body.email === 'string') {
        const address = normaliseEmail(body.email)
        if (!address)
          throw new APIError('BAD_REQUEST', {
            code: 'INVALID_EMAIL',
            message: 'Enter a valid email address.',
          })
        if (
          !(await allowAuthRequest(
            client,
            action,
            authRequestIp(request?.headers ?? headers),
            address.email,
            context.secret,
          ))
        ) {
          throw new APIError('TOO_MANY_REQUESTS', {
            message: 'Too many requests. Wait before trying again.',
          })
        }
        if (action === 'signin') {
          if (await refusesTemporarySignIn(client, address.email)) throw temporarySignInError()
        } else {
          const refusal = await checkEmailAddress(client, address)
          if (refusal === 'temporary')
            throw new APIError('BAD_REQUEST', {
              code: 'TEMPORARY_EMAIL',
              message: "Use your work or personal email. Temporary email addresses can't be used.",
            })
          if (refusal === 'undeliverable')
            throw new APIError('BAD_REQUEST', {
              code: 'UNDELIVERABLE_EMAIL',
              message: `We can't deliver email to ${address.domain}. Check the address.`,
            })
        }
        if (
          action === 'signup' &&
          !(await allowAuthRequest(
            client,
            'verification',
            authRequestIp(request?.headers ?? headers),
            address.email,
            context.secret,
          ))
        ) {
          throw new APIError('TOO_MANY_REQUESTS', {
            message: 'Too many requests. Wait before trying again.',
          })
        }
        body.email = address.email
      }

      if (path === '/email-otp/send-verification-otp' && body) {
        if (body.type !== 'email-verification') {
          throw new APIError('BAD_REQUEST', { message: 'Choose email verification.' })
        }
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
        if (!(await reserveVerificationEmail(client, email))) return json({ success: true })
        body.email = email
      }
      if (path === '/update-user' && body) {
        for (const key of [
          'signupSource',
          'signupEntry',
          'signupCta',
          'signupAccountType',
          'signupOrganisationName',
          'signupTeamSize',
          'contactMobile',
        ]) {
          if (key in body)
            throw new APIError('BAD_REQUEST', {
              message: 'Sign-up details cannot be changed here.',
            })
        }
      }
      if (path === '/sign-up/email' && body) {
        if (body.invitationToken !== undefined) {
          const invitation = await invitationPreview(client, body.invitationToken)
          const invitedEmail = invitation?.email && normaliseEmail(invitation.email)?.email
          if (
            invitation?.status !== 'pending' ||
            invitation.type !== 'member' ||
            invitedEmail !== body.email ||
            body.signupAccountType !== undefined
          ) {
            throw new APIError('BAD_REQUEST', {
              message: 'Use the email address from an active invitation.',
            })
          }
          delete body.invitationToken
        }
        try {
          Object.assign(
            body,
            signupDetails(body),
            signupAttribution(body.signupAccountType ? body : {}),
          )
        } catch (error) {
          throw new APIError('BAD_REQUEST', { message: (error as Error).message })
        }
      }
      const clientId =
        path === '/oauth2/authorize' || path === '/oauth2/public-client'
          ? query?.client_id
          : path === '/oauth2/token' || path === '/oauth2/public-client-prelogin'
            ? body?.client_id
            : undefined
      if (clientId === retiredDesktopClientId) {
        throw new APIError('BAD_REQUEST', {
          error: 'invalid_client',
          message: 'Open the current CasePacket desktop app and start sign-in again.',
        })
      }
    }),
    after: createAuthMiddleware(
      async ({ path, body, context, request, headers }): Promise<void> => {
        const result = context.returned
        if (path === '/sign-up/email' && typeof body?.email === 'string') {
          const signup = result as { user?: { id: string } } | undefined
          if (
            signup?.user ||
            (isAPIError(result) && result.body?.code === 'FAILED_TO_CREATE_USER')
          ) {
            // Better Auth can return a synthetic user for duplicate signup. A signup
            // can proceed to verification only when that response names the saved user.
            const { rows } = await client.execute({
              sql: 'SELECT id FROM user WHERE email = ?',
              args: [body.email],
            })
            if (rows[0] && rows[0].id !== signup?.user?.id) {
              throw new APIError('CONFLICT', {
                code: 'ACCOUNT_ALREADY_EXISTS',
                message: 'An account already exists for this email address.',
              })
            }
          }
          return
        }
        if (
          path !== '/sign-in/email' ||
          !isAPIError(result) ||
          result.body?.code !== 'EMAIL_NOT_VERIFIED' ||
          typeof body?.email !== 'string'
        )
          return

        // Use the normal resend endpoint so both paths honor the same rate limits and cooldown.
        try {
          await auth.api.sendVerificationOTP({
            headers: request?.headers ?? headers,
            body: { email: body.email, type: 'email-verification' },
          })
        } catch (error) {
          if (!isAPIError(error)) console.error('Could not request a new sign-in verification code')
        }
      },
    ),
  },
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    emailOTP({
      otpLength: 6,
      expiresIn: 15 * 60,
      allowedAttempts: 5,
      overrideDefaultEmailVerification: true,
      storeOTP: 'hashed',
      disableSignUp: true,
      rateLimit: { window: 60, max: 10 },
      async sendVerificationOTP({ email, otp, type }) {
        if (type !== 'email-verification') return
        const now = Date.now()
        await client.execute({
          sql: `UPDATE user SET verification_email_sent_at = ?
            WHERE email = ? AND email_verified = 0`,
          args: [now, email],
        })
        const url = new URL('/verify-email', baseURL)
        url.hash = new URLSearchParams({ email, code: otp, issued: String(now) }).toString()
        await sendAccountEmail(email, url.href, { kind: 'verification', code: otp })
      },
    }),
    oauthProvider({
      loginPage: '/sign-in',
      consentPage: '/consent',
      signup: { page: '/sign-up' },
      postLogin: {
        page: '/consent',
        shouldRedirect: () => false,
        // Check both new authorization requests and requests resuming after consent.
        consentReferenceId: async ({ user }) => {
          await requireDesktopCustomer(user)
          return undefined
        },
      },
      customTokenResponseFields: async ({ user, grantType }) => {
        if (grantType === 'authorization_code' || grantType === 'refresh_token') {
          await requireDesktopCustomer(user)
          if (user && grantType === 'authorization_code') await ensureInitialAccount(user)
        }
        return {}
      },
      customUserInfoClaims: async ({ user, jwt, scopes }) => {
        const clientId = jwt.client_id ?? jwt.azp
        if (
          typeof clientId !== 'string' ||
          !scopes.includes('profile') ||
          !(await isRegisteredDesktopClient(clientId))
        )
          return {}
        await requireDesktopCustomer(user)
        const [accounts, trials] = await Promise.all([
          listCustomerAccounts(user.id),
          listDesktopTrialWorkspaces(client, user.id),
        ])
        // The OAuth provider supplies sid from the validated token. Refreshing
        // a token keeps the original sign-in session and cannot renew this proof.
        const session =
          typeof jwt.sid === 'string'
            ? await client.execute({
                sql: 'SELECT created_at FROM session WHERE id = ? AND user_id = ?',
                args: [jwt.sid, user.id],
              })
            : null
        const authenticatedAt = Number(session?.rows[0]?.created_at || 0)
        return {
          casepacket_accounts: accounts,
          casepacket_trials: trials,
          casepacket_authenticated_at: authenticatedAt,
        }
      },
      clientPrivileges: async ({ user }) => {
        if (!user || !user.emailVerified) return false
        const staff = await getStaffAccess(user.id)
        return staff?.active === true && staff.role === 'super_admin'
      },
    }),
  ],
})
