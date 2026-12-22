import features from '../../content/features.json' with { type: 'json' }
import { isGuideDocument } from '../../shared/public-document-path.mjs'
import { sign } from 'node:crypto'

const tokenUrl = 'https://oauth2.googleapis.com/token'
const encoding = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
type TrafficRow = { dimensionValues: { value: string }[]; metricValues: { value: string }[] }
type Report = {
  rows?: TrafficRow[]
  rowCount?: number
  metadata?: { subjectToThresholding?: boolean; dataLossFromOtherRow?: boolean }
}

// No account data, private routes, or user-supplied filters enter a Google request.
export async function websiteTraffic(days: number, env = process.env, request = fetch) {
  const property = env.CASEPACKET_GA4_PROPERTY_ID
  const email = env.CASEPACKET_GA4_CLIENT_EMAIL
  const key = env.CASEPACKET_GA4_PRIVATE_KEY
  if (!property && !email && !key) return { status: 'unconfigured' as const }
  try {
    if (!property || !/^\d+$/.test(property) || !email || !key) throw Error()
    const iat = Math.floor(Date.now() / 1000)
    const body =
      encoding({ alg: 'RS256', typ: 'JWT' }) +
      '.' +
      encoding({
        iss: email,
        scope: 'https://www.googleapis.com/auth/analytics.readonly',
        aud: tokenUrl,
        iat,
        exp: iat + 600,
      })
    const assertion =
      body +
      '.' +
      sign('RSA-SHA256', Buffer.from(body), key.replaceAll('\\n', '\n')).toString('base64url')
    const signal = AbortSignal.timeout(8000)
    const token = await request(tokenUrl, {
      method: 'POST',
      redirect: 'error',
      signal,
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    })
    if (!token.ok) throw Error()
    const { access_token } = await token.json()
    if (!access_token) throw Error()
    function sessions(name: string, event?: string) {
      return {
        dateRanges: [{ startDate: days - 1 + 'daysAgo', endDate: 'today' }],
        dimensions: [{ name }],
        metrics: [{ name: 'sessions' }],
        ...(event
          ? {
              dimensionFilter: {
                filter: {
                  fieldName: 'eventName',
                  stringFilter: { matchType: 'EXACT', value: event },
                },
              },
            }
          : {}),
        limit: '10000',
      }
    }
    const channel = 'sessionDefaultChannelGroup'
    const result = await request(
      'https://analyticsdata.googleapis.com/v1beta/properties/' + property + ':batchRunReports',
      {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            sessions(channel),
            sessions(channel, 'sample_changed'),
            sessions(channel, 'start_trial_click'),
            sessions('landingPage'),
            sessions('sessionManualCampaignName'),
          ],
        }),
      },
    )
    if (!result.ok) throw Error()
    const { reports } = (await result.json()) as { reports: Report[] }
    if (reports.length !== 5) throw Error()
    const limited = reports.some(
      (r) =>
        r.metadata?.subjectToThresholding ||
        r.metadata?.dataLossFromOtherRow ||
        (r.rowCount ?? 0) > (r.rows?.length ?? 0),
    )
    function totals(index: number, clean: (label: string) => string) {
      const map = new Map<string, number>()
      for (const row of reports[index]!.rows ?? []) {
        const count = Number(row.metricValues[0]?.value)
        if (!Number.isSafeInteger(count) || count < 0) throw Error()
        const label = clean(row.dimensionValues[0]!.value)
        map.set(label, (map.get(label) ?? 0) + count)
      }
      return map
    }
    const channelLabel = (s: string) => (/^[a-zA-Z ()-]{1,48}$/.test(s) ? s : 'Other')
    const visits = totals(0, channelLabel),
      demos = totals(1, channelLabel),
      clicks = totals(2, channelLabel)
    const top = (m: Map<string, number>) =>
      [...m]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([label, count]) => ({ label, count }))
    const allowedPages = new Set([
      '/',
      '/privacy/',
      '/terms/',
      '/refund-policy/',
      ...features.map((f) => f.path),
    ])
    const pages = totals(3, (s) => {
      const path = s.replace(/\/?$/, '/')
      return allowedPages.has(path) || (path.length <= 160 && isGuideDocument(path))
        ? path
        : 'Other or unknown'
    })
    const campaigns = totals(4, (s) =>
      /^cp_(?:bundle01|[1-9]\d{0,7})$/.test(s) ? s : 'Other or untagged',
    )
    return {
      status: 'ready' as const,
      limited,
      channels: [...visits]
        .sort((a, b) => b[1] - a[1])
        .map(([label, count]) => ({
          label,
          count,
          demos: demos.get(label) ?? 0,
          clicks: clicks.get(label) ?? 0,
        })),
      pages: top(pages),
      campaigns: top(campaigns),
    }
  } catch {
    // Never serialize upstream responses, service credentials or provider errors.
    return { status: 'unavailable' as const }
  }
}
