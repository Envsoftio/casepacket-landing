import { auth } from '../../../lib/auth'
import { client } from '../../../lib/db'
import { applicationFailure, applicationRoute } from '../../utils/application-error'
import { readJsonBytes } from '../../utils/json-request'
import { runCloudAi } from '../../utils/cloud-ai'

export default applicationRoute('/api/desktop/cloud-ai', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const env = process.env
  if (
    (env.CLOUD_AI_ENABLED !== 'internal-v1' && env.CLOUD_AI_ENABLED !== 'customer-v1') ||
    !env.CLOUD_AI_ACCOUNT ||
    !env.CLOUD_AI_ACTOR ||
    !env.CLOUD_AI_MATTER ||
    !env.BETTER_AUTH_SECRET ||
    !env.CLOUD_AI_MODEL ||
    !env.CLOUD_AI_TERMS ||
    !env.CLOUD_AI_SARVAM_KEY
  )
    applicationFailure(403)
  const authorization = getHeader(event, 'authorization')
  if (!authorization || !/^Bearer [^\s,]+$/i.test(authorization)) applicationFailure(401)
  const profile = await auth.api.oauth2UserInfo({ headers: new Headers({ authorization }) })
  if (
    !('email_verified' in profile) ||
    profile.email_verified !== true ||
    profile.sub !== env.CLOUD_AI_ACTOR
  )
    applicationFailure(403)
  const account = env.CLOUD_AI_ACCOUNT
  const member = await client.execute({
    sql: 'SELECT 1 FROM account_membership WHERE account_id=? AND user_id=?',
    args: [account, profile.sub],
  })
  if (!member.rows.length) applicationFailure(403)
  const bytes = await readJsonBytes(event, 100000)
  let body
  try {
    body = JSON.parse(bytes.toString('utf8'))
  } catch {
    applicationFailure(400)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) applicationFailure(422)
  return runCloudAi(
    client,
    {
      customer: env.CLOUD_AI_ENABLED === 'customer-v1',
      actor: profile.sub,
      account,
      matter: env.CLOUD_AI_MATTER,
      model: env.CLOUD_AI_MODEL,
      terms: env.CLOUD_AI_TERMS,
      cap: Number(env.CLOUD_AI_MAX_CALLS),
      permitSecret: env.BETTER_AUTH_SECRET,
      apiKey: env.CLOUD_AI_SARVAM_KEY,
      until: Number(env.CLOUD_AI_UNTIL_MS),
    },
    body,
  )
})
