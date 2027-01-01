import { auth } from '../../../lib/auth'
import { client } from '../../../lib/db'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { readJsonBytes } from '../../utils/json-request'
import { desktopCloudUsage, runCloudAi } from '../../utils/cloud-ai'

const privacyNotice =
  'Sarvam processes your selected content in India with zero data retention enabled and model training disabled. ' +
  'Processed input may remain cached in memory or on disk for up to about two weeks. ' +
  'Sarvam keeps operational logs without content for up to 15 days and billing metadata while the account is active and as required by law. ' +
  'CasePacket retains your queries and AI responses for internal review and service improvement.'

export default applicationRoute('/api/desktop/cloud-ai', async (event) => {
  const startedAt = Date.now()
  setHeader(event, 'Cache-Control', 'private, no-store')
  const env = process.env
  const customer = env.CLOUD_AI_ENABLED === 'customer-v1'
  if (
    (!customer && env.CLOUD_AI_ENABLED !== 'internal-v1') ||
    !env.BETTER_AUTH_SECRET ||
    !env.CLOUD_AI_SARVAM_KEY?.trim()
  )
    applicationFailure(403)
  const authorization = getHeader(event, 'authorization')
  if (!authorization || !/^Bearer [^\s,]+$/i.test(authorization)) applicationFailure(401)
  const profile = await auth.api.oauth2UserInfo({ headers: new Headers({ authorization }) })
  if (
    !('email_verified' in profile) ||
    profile.email_verified !== true ||
    typeof profile.sub !== 'string' ||
    !profile.sub.trim()
  )
    applicationFailure(403)
  const bytes = await readJsonBytes(event, 100000)
  let body
  try {
    body = JSON.parse(bytes.toString('utf8'))
  } catch {
    applicationFailure(400)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) applicationFailure(422)
  const { accountId, matterRef } = body
  if (typeof accountId !== 'string' || !accountId.trim() || accountId.length > 128)
    applicationFailure(403)
  if (customer && body.action === 'usage') return desktopCloudUsage(client, accountId, profile.sub)
  if (typeof matterRef !== 'string' || !/^[a-f0-9]{64}$/.test(matterRef)) applicationFailure(403)

  // Customer membership and entitlement are checked by cloudBalance on preview
  // and again inside the credit reservation transaction before dispatch.
  if (!customer) {
    if (
      profile.sub !== env.CLOUD_AI_ACTOR ||
      accountId !== env.CLOUD_AI_ACCOUNT ||
      matterRef !== env.CLOUD_AI_MATTER
    )
      applicationFailure(403)
    const member = await client.execute({
      sql: 'SELECT 1 FROM account_membership WHERE account_id=? AND user_id=?',
      args: [accountId, profile.sub],
    })
    if (!member.rows.length) applicationFailure(403)
  }
  return runCloudAi(
    client,
    {
      customer,
      startedAt,
      actor: profile.sub,
      account: accountId,
      matter: matterRef,
      model: env.CLOUD_AI_MODEL || 'glm5.3-flash',
      terms: privacyNotice,
      cap: customer ? null : Number(env.CLOUD_AI_MAX_CALLS),
      permitSecret: env.BETTER_AUTH_SECRET,
      apiKey: env.CLOUD_AI_SARVAM_KEY,
      until: customer ? null : Number(env.CLOUD_AI_UNTIL_MS),
    },
    body,
  )
})
