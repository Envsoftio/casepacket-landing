import { createHash } from 'node:crypto'
import { isGuideDocument } from '../shared/public-document-path.mjs'

const tagManagerOrigin = 'https://www.googletagmanager.com'
const analyticsOrigin = 'https://*.google-analytics.com'

export function googleTag(containerId) {
  return `<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>
<script async src="${tagManagerOrigin}/gtm.js?id=${encodeURIComponent(containerId)}"></script>`
}

export function inlineScriptHashes(html) {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes, body]) => !/\bsrc\s*=/.test(attributes) && body)
    .map(([, , body]) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`)
}

export function documentPolicy(hashes, analytics = false) {
  return [
    "default-src 'self'",
    ["script-src 'self'", ...(analytics ? [tagManagerOrigin] : []), ...new Set(hashes)].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:" + (analytics ? ` ${tagManagerOrigin} ${analyticsOrigin}` : ''),
    "font-src 'self'",
    "connect-src 'self'" +
      (analytics ? ` ${tagManagerOrigin} ${analyticsOrigin} https://*.google.com` : ''),
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ')
}

export function addPolicyMeta(html, policy) {
  // Frame ancestors require an HTTP header.
  const content = policy.replace("; frame-ancestors 'none'", '')
  const meta = `<meta http-equiv="Content-Security-Policy" content="${content}">`
  const updated = html.replace(/(<head>\s*<meta charset="[^"]+"\s*\/?>)/i, `$1${meta}`)
  if (updated === html) throw new Error('Cannot place the CSP before scripts')
  return updated
}

export function renderPublicDocument(html, pathname, { publicPagePaths, googleTagManagerId }) {
  const path = pathname.replace(/\/?$/, '/')
  if ((!publicPagePaths.includes(path) && !isGuideDocument(path)) || !html.includes('</head>'))
    return

  // Install once per document. Client navigation between public routes keeps the tag alive.
  if (googleTagManagerId) {
    html = html.replace('</head>', `${googleTag(googleTagManagerId)}</head>`)
  }
  const policy = documentPolicy(inlineScriptHashes(html), Boolean(googleTagManagerId))
  return { html: addPolicyMeta(html, policy), policy }
}
