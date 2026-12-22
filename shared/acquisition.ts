// These are coarse marketing hints, never identity, permissions or proof of origin.
export const trialLocations = [
  'header',
  'hero',
  'feature_hero',
  'feature_closing',
  'faq',
  'closing',
  'guide_banner',
] as const
export type TrialLocation = (typeof trialLocations)[number]
const entries = ['home', 'feature', 'guide', 'guides', 'policy']
const channels = [
  'search',
  'ai',
  'linkedin',
  'instagram',
  'youtube',
  'whatsapp',
  'referral',
  'direct',
]
const pilot = new Map([
  ['li_doc_a', 'linkedin'],
  ['ig_profile_w1', 'instagram'],
  ['yt_profile_w1', 'youtube'],
  ['wa_requested_w1', 'whatsapp'],
])
const placement = /^(cp_[1-9]\d{0,7})_(linkedin|instagram|youtube|whatsapp)(?:_h[a-zA-Z0-9]{1,2})?$/

export function acquisitionChannel(source: string) {
  return pilot.get(source) ?? placement.exec(source)?.[2] ?? source
}

export function signupAttribution(input: Record<string, unknown>) {
  const { signupSource, signupEntry, signupCta } = input
  return {
    signupSource:
      typeof signupSource === 'string' &&
      (channels.includes(signupSource) || pilot.has(signupSource) || placement.test(signupSource))
        ? signupSource
        : undefined,
    signupEntry:
      typeof signupEntry === 'string' && entries.includes(signupEntry) ? signupEntry : undefined,
    signupCta: trialLocations.find((location) => location === signupCta),
  }
}

export function acquisitionSource(url: URL, referrer: string) {
  const query = url.searchParams
  const content = query.get('utm_content') || ''
  const campaign = query.get('utm_campaign')
  const match = placement.exec(content)
  const source = query.get('utm_source')
  if (campaign || content || source || query.has('utm_medium')) {
    const expected =
      campaign === 'cp_bundle01'
        ? pilot.get(content)
        : match && match[1] === campaign
          ? match[2]
          : undefined
    return expected &&
      expected === source &&
      query.get('utm_medium') === (source === 'whatsapp' ? 'messaging' : 'social')
      ? content
      : undefined
  }
  if (!referrer) return 'direct'
  let origin
  try {
    origin = new URL(referrer)
  } catch {
    return
  }
  if (origin.origin === url.origin) return
  const host = origin.hostname
  const from = (...sites: string[]) =>
    sites.some((site) => host === site || host.endsWith('.' + site))
  if (
    from(
      'chatgpt.com',
      'chat.openai.com',
      'claude.ai',
      'perplexity.ai',
      'gemini.google.com',
      'copilot.microsoft.com',
    )
  )
    return 'ai'
  if (from('google.com', 'google.co.in', 'bing.com', 'duckduckgo.com', 'search.yahoo.com'))
    return 'search'
  if (from('linkedin.com', 'lnkd.in')) return 'linkedin'
  if (from('youtube.com', 'youtu.be')) return 'youtube'
  if (from('instagram.com')) return 'instagram'
  if (from('whatsapp.com', 'wa.me')) return 'whatsapp'
  return 'referral'
}
