import site from '../content/site.json' with { type: 'json' }
import earlyAccess from './early-access-sheets.mjs'
import { NO_INDEX } from '../scripts/discovery.mjs'

const endpoint = new URL('/.netlify/functions/early-access', site.defaultOrigin)
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])

// Local previews can use the deployed registration service without copying Sheets credentials.
export default async function previewEarlyAccess(request) {
  const url = new URL(request.url)
  if (
    !localHosts.has(url.hostname) ||
    process.env.CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_URL ||
    process.env.CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_SECRET
  )
    return earlyAccess(request)
  const reply = (status, data) =>
    Response.json(data, {
      status,
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': NO_INDEX },
    })
  const { method } = request
  if (method !== 'GET' && method !== 'POST') return reply(405, { success: false })
  const options = {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(method === 'GET' ? 6000 : 50000),
  }
  if (method === 'POST') {
    if (
      request.headers.get('origin') !== url.origin ||
      !request.headers.get('content-type')?.startsWith('application/json')
    )
      return reply(403, { success: false })
    if (Number(request.headers.get('content-length')) > 4096) return reply(413, { success: false })
    const body = await request.json().catch(() => null)
    if (!body || body.contactConsent !== true || body.website) return reply(400, { success: false })
    const { name, email, role, platform, contactConsent } = body
    options.headers = { 'content-type': 'application/json' }
    options.body = JSON.stringify({ name, email, role, platform, contactConsent })
  }
  try {
    const response = await fetch(endpoint, options)
    const data = await response.json()
    if (method === 'GET')
      return reply(200, {
        enabled: response.ok && data.enabled === true,
        livePreview: true,
        linux: data.linux === true,
      })
    return reply(response.status, { success: response.ok && data.success === true })
  } catch {
    return reply(503, { success: false })
  }
}
