import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { NO_INDEX } from './discovery.mjs'
import { copyPlaceholderPattern, escapeXml } from './generate-content.mjs'
import { loadSiteConfig, publicPages } from './site-config.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url))),
  dist = join(root, 'dist')
const settings = loadSiteConfig({ projectRoot: root })
const featureCopy = JSON.parse(await readFile(join(root, 'content/feature-copy.json'), 'utf8'))
const { homepage, faq, name, shortName, publisher, socialImage } = settings.facts
const pages = publicPages(settings)
const canonical = new URL(homepage.path, settings.siteUrl).href
const socialUrl = new URL(socialImage.path, settings.siteUrl).href
const retiredBrand = /matter[\s._-]*draft/i

for (const entry of await readdir(dist, { recursive: true, withFileTypes: true })) {
  if (
    !entry.isFile() ||
    !/\.(?:css|html|js|json|md|svg|txt|webmanifest|xml)$|^_headers$/.test(entry.name)
  ) {
    continue
  }
  const file = join(entry.parentPath, entry.name)
  assert(
    !retiredBrand.test(await readFile(file, 'utf8')),
    `Retired branding in ${relative(dist, file)}`,
  )
}

function readStructuredData(html, route) {
  const script = html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)
  assert(script, `JSON-LD missing on ${route}`)
  return JSON.parse(script[1])
}

const homepageHtml = await readFile(join(dist, 'index.html'), 'utf8')
const pageReports = []
const titles = new Set()
const descriptions = new Set()
for (const { path: route, slug, title, description, markdownPath } of pages) {
  const html = await readFile(join(dist, route, 'index.html'), 'utf8')
  const head = html.slice(0, html.indexOf('</head>'))
  const pageUrl = new URL(route, settings.siteUrl).href
  const pageTitle = slug ? `${title} | ${name}` : title
  assert(!titles.has(pageTitle), `Duplicate page title on ${route}`)
  assert(!descriptions.has(description), `Duplicate page description on ${route}`)
  titles.add(pageTitle)
  descriptions.add(description)
  assert.doesNotMatch(
    html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ''),
    copyPlaceholderPattern,
    `Publication placeholder on ${route}`,
  )
  const canonicalLinks = [...head.matchAll(/<link\b[^>]*>/g)]
    .filter(([tag]) => tag.includes('rel="canonical"'))
    .map(([tag]) => tag.match(/\bhref="([^"]+)"/)?.[1])
  assert.deepEqual(canonicalLinks, [pageUrl], `Incorrect canonical on ${route}`)
  assert.equal([...html.matchAll(/<h1(?:\s|>)/g)].length, 1, `Expected one H1 on ${route}`)
  assert(head.includes(`<title>${escapeXml(pageTitle)}</title>`), `Incorrect title on ${route}`)
  for (const [attribute, value] of [
    ['name="description"', description],
    ['property="og:site_name"', name],
    ['property="og:title"', pageTitle],
    ['property="og:description"', description],
    ['property="og:url"', pageUrl],
    ['property="og:image"', socialUrl],
    ['property="og:image:alt"', socialImage.alt],
    ['name="twitter:card"', 'summary_large_image'],
    ['name="twitter:title"', pageTitle],
    ['name="twitter:description"', description],
    ['name="twitter:image"', socialUrl],
    ['name="twitter:image:alt"', socialImage.alt],
  ]) {
    assert(
      head.includes(`<meta ${attribute} content="${escapeXml(value)}">`) ||
        head.includes(`<meta ${attribute} content="${value.replaceAll('"', '&quot;')}">`),
      `Incorrect ${attribute} on ${route}`,
    )
  }
  const robots = [...head.matchAll(/<meta name="robots" content="([^"]+)">/g)].map(
    (match) => match[1],
  )
  const expectedRobots = settings.indexable ? 'index, follow, max-image-preview:large' : NO_INDEX
  assert.deepEqual(robots, [expectedRobots], `Incorrect robots metadata on ${route}`)
  const supportHref = `href="mailto:${settings.supportEmail}"`
  assert(html.includes(supportHref), `Missing configured support link on ${route}`)
  if (slug) {
    assert.match(html, /<strong>Effective date:<\/strong> \d{1,2} \w+ \d{4}/)
    assert.match(html, /<strong>Last updated:<\/strong> \d{1,2} \w+ \d{4}/)
    assert(html.includes('Envsoft Solutions LLP') && /Neha Sharma\s+\(CEO\)/.test(html))
    assert(html.includes(`${supportHref}>${settings.supportEmail}</a>`))
    const markdown = await readFile(join(dist, markdownPath), 'utf8')
    assert(markdown.includes(`[${settings.supportEmail}](mailto:${settings.supportEmail})`))
    assert.doesNotMatch(html, /Review draft|Publication notes/i)
    const breadcrumbs = readStructuredData(head, route)
    assert.equal(breadcrumbs['@type'], 'BreadcrumbList')
    assert.deepEqual(
      breadcrumbs.itemListElement.map(({ name, item }) => [name, item]),
      [
        ['Home', canonical],
        [title, pageUrl],
      ],
      `Incorrect breadcrumb on ${route}`,
    )
  }
  const feature = settings.features.find(({ path }) => path === route)
  if (feature) {
    const copy = featureCopy[route]
    assert(homepageHtml.includes(`href="${route}"`), `Homepage link missing for ${route}`)
    assert(html.includes(escapeXml(copy.heading)), `Missing SSR feature heading on ${route}`)
    assert(html.includes('aria-label="Breadcrumb"') && html.includes('aria-current="page"'))
    const breadcrumbs = readStructuredData(head, route)
    assert.equal(breadcrumbs['@type'], 'BreadcrumbList')
    assert.deepEqual(
      breadcrumbs.itemListElement.map(({ name, item, position }) => [name, item, position]),
      [
        ['Home', canonical, 1],
        [feature.breadcrumbName, pageUrl, 2],
      ],
    )
    for (const [question, answer] of copy.faq) {
      assert(html.includes(escapeXml(question)) && html.includes(escapeXml(answer)))
    }
    assert(html.includes('href="/sign-up"'))
    assert(html.includes(`href="/#${copy.exampleAnchor}"`))
    assert(homepageHtml.includes(`id="${copy.exampleAnchor}"`))
    for (const related of copy.related) {
      assert(settings.features.some(({ path }) => path === related))
      assert(html.includes(`href="${related}"`))
    }
  }
  assert(!html.includes('data:font/'), 'Embedded font data should be externalized')
  assert(!html.includes('fonts.googleapis.com'), 'Font must be self-hosted')
  const ids = [...html.matchAll(/\sid="([^\"]+)"/g)].map((m) => m[1])
  assert.equal(ids.length, new Set(ids).size, `Duplicate IDs on ${route}`)
  const cspMeta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^\"]+)">/i)
  assert(cspMeta, `Build-specific CSP is missing from ${route}`)
  assert(html.indexOf(cspMeta[0]) < html.indexOf('<script'), `CSP must precede scripts on ${route}`)
  for (const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(script[1]) && script[2]) {
      const hash = `sha256-${createHash('sha256').update(script[2]).digest('base64')}`
      assert(cspMeta[1].includes(hash), `Inline script hash missing from CSP on ${route}`)
    }
  }
  const criticalHead = head.replace(/<link rel="prefetch"[^>]*>/g, '')
  const initialAssets = [
    ...new Set(
      [...criticalHead.matchAll(/(?:href|src)="(\/_nuxt\/[^"]+\.(?:js|css))"/g)].map(
        (match) => match[1],
      ),
    ),
  ]
  const gzipBytesFor = async (extension) =>
    (
      await Promise.all(
        initialAssets
          .filter((path) => path.endsWith(extension))
          .map(async (path) => gzipSync(await readFile(join(dist, path))).length),
      )
    ).reduce((sum, size) => sum + size, 0)
  const initialJsGzipBytes = await gzipBytesFor('.js')
  const homepageStyles = head.match(
    /<style data-homepage-styles="(\/_nuxt\/entry\.[\w-]+\.css)">([\s\S]*?)<\/style>/,
  )
  let inlineCssGzipBytes = 0
  if (route === homepage.path) {
    assert(homepageStyles, 'Homepage must inline the compiled entry stylesheet')
    const [, source, styles] = homepageStyles
    const entry = await readFile(join(dist, source), 'utf8')
    assert.equal(styles, entry.replace(/<\/style/gi, '<\\/style'))
    assert(!initialAssets.includes(source), 'Homepage must not request the inlined entry CSS')
    inlineCssGzipBytes = gzipSync(styles).length
  } else {
    assert(!homepageStyles, `Homepage stylesheet was inlined on ${route}`)
  }
  const prerenderedStyles = [
    ...head.matchAll(
      /<style data-prerendered-styles="(\/_nuxt\/[\w.-]+\.css)">([\s\S]*?)<\/style>/g,
    ),
  ]
  const sources = new Set(homepageStyles ? [homepageStyles[1]] : [])
  for (const [, source, styles] of prerenderedStyles) {
    assert(!sources.has(source), `Duplicate inline stylesheet on ${route}`)
    sources.add(source)
    const file = await readFile(join(dist, source), 'utf8')
    assert.equal(styles, file.replace(/<\/style/gi, '<\\/style'))
    assert(!initialAssets.includes(source), `Should not request an inlined stylesheet on ${route}`)
    inlineCssGzipBytes += gzipSync(styles).length
  }
  const initialCssGzipBytes = (await gzipBytesFor('.css')) + inlineCssGzipBytes
  assert(initialJsGzipBytes < 180 * 1024, `Initial JS gzip budget exceeded on ${route}`)
  assert(initialCssGzipBytes < 24 * 1024, `Initial CSS gzip budget exceeded on ${route}`)
  pageReports.push({
    initialJsGzipBytes,
    initialCssGzipBytes,
    route,
    htmlBytes: Buffer.byteLength(html),
    gzipBytes: gzipSync(html).length,
  })
}
const home = homepageHtml
for (const id of [
  'product',
  'matter-workspace',
  'pdf-engine',
  'ocr',
  'production-tools',
  'document-generation',
  'automation',
  'volumes',
  'validation',
  'local-processing',
  'export',
  'workflow',
  'product-overview',
])
  assert(home.includes(`<section id="${id}"`), `Missing landing page section: ${id}`)

const header = home.match(/<header class="casepacket-header"[\s\S]*?<\/header>/)?.[0]
assert(header?.includes('href="/sign-up"') && header.includes('href="/sign-in"'))
for (const href of [
  '#product',
  '#pdf-engine',
  '#workflow',
  '#automation',
  '#local-processing',
  '#faq',
])
  assert(header.includes(`href="${href}"`), `Missing toolbar link to ${href}`)
assert.match(
  home,
  /<h1 id="hero-title">Court Bundle Preparation Software for Advocates &amp; Law Firms<\/h1>/,
)
const hero = home.match(/<section class="casepacket-hero"[\s\S]*?<\/section>/)?.[0]
assert(hero?.includes('Desktop document preparation for advocates and chambers'))
assert.match(hero ?? '', /CasePacket turns your PDFs and scans into a court bundle/)
assert.match(hero ?? '', /linked index\s+and bookmarks/)
assert(hero.includes('href="/sign-up"') && hero.includes('href="#workflow"'))
assert(hero.includes('No payment details needed.'))
const shortcuts = home.match(/<nav class="bundle-shortcuts"[\s\S]*?<\/nav>/)?.[0]
assert.deepEqual(
  [...(shortcuts?.matchAll(/<a href="(#[^"]+)"/g) ?? [])].map((match) => match[1]),
  [
    '#matter-workspace',
    '#ocr',
    '#matter-workspace',
    '#collation',
    '#automation',
    '#automation',
    '#validation',
    '#export',
  ],
)
const closing = home.match(/<section id="product-overview"[\s\S]*?<\/section>/)?.[0]
assert(closing?.includes('href="/sign-up"'))
assert(home.indexOf('id="workspace-preview"') < home.indexOf('id="workflow"'))
assert(!home.includes('id="early-access"') && !home.includes('one month free after launch'))
assert(home.indexOf('id="workflow"') < home.indexOf('id="matter-workspace"'))
const collation = home.match(/<section id="automation"[\s\S]*?<\/section>/)?.[0]
assert(collation?.includes('Agreement.pdf starts on page <strong>43</strong>'))
assert.equal(
  home.includes('type="text/markdown"'),
  settings.indexable,
  'Unexpected Markdown alternate on homepage',
)
for (const required of ['196', 'Fictional', 'casepacket-structured-data'])
  assert(home.includes(required), `Missing server-rendered content: ${required}`)
assert(
  home.includes(
    'without uploading your documents, recognised text or finished bundles to our servers.',
  ),
)
assert(home.includes('Start free 7-day trial'), 'Missing public trial copy')
assert(home.includes(settings.facts.advocateSurveyUrl), 'Missing the configured advocate survey')
assert(
  !home.includes('Request a demo') && !home.includes('data-demo') && !home.includes('demo-dialog'),
  'Demo request UI must be absent',
)
const schema = readStructuredData(home, homepage.path)
const software = schema['@graph'].find((node) => node['@type'] === 'SoftwareApplication')
const webPage = schema['@graph'].find((node) => node['@type'] === 'WebPage')
const website = schema['@graph'].find((node) => node['@type'] === 'WebSite')
const publisherNode = schema['@graph'].find((node) => node['@type'] === 'Organization')
assert.equal(software?.name, name)
assert.equal(website?.name, name)
assert.equal(website?.url, canonical)
assert.equal(webPage?.url, canonical)
assert.equal(webPage?.name, homepage.title)
assert.equal(webPage?.description, homepage.description)
assert.equal(webPage?.primaryImageOfPage?.contentUrl, socialUrl)
assert.equal(software?.image?.['@id'], webPage.primaryImageOfPage['@id'])
assert(publisherNode?.['@id'], 'Publisher structured data is missing')
assert.equal(publisherNode.name, publisher.name)
assert.equal(publisherNode.url, publisher.url)
assert.equal(software?.publisher?.['@id'], publisherNode['@id'])
assert.equal(website?.publisher?.['@id'], publisherNode['@id'])
assert.equal(
  software?.creativeWorkStatus,
  settings.facts.status,
  'Software development status missing',
)
assert.equal(
  webPage?.mainEntity['@id'],
  software['@id'],
  'Homepage structured data must link to the software',
)
assert(
  !schema['@graph'].some((n) => n.offers || n.aggregateRating),
  'No invented pricing or ratings',
)
for (const file of [
  'robots.txt',
  'sitemap.xml',
  'llms.txt',
  'llms-full.txt',
  'index.md',
  'favicon.svg',
  'favicon-32.png',
  'apple-touch-icon.png',
  'site.webmanifest',
  'og/casepacket-social.jpg',
  'fonts/plus-jakarta-sans-latin-variable.woff2',
  'fonts/manrope-latin-variable.woff2',
  'fonts/jetbrains-mono-medium.woff2',
  'brand/casepacket-mark.svg',
  'brand/casepacket-wordmark-light.png',
  'brand/casepacket-wordmark-light.svg',
  'brand/casepacket-wordmark-dark.png',
  'brand/casepacket-wordmark-dark.svg',
  '_headers',
  '_redirects',
  '404.html',
])
  assert((await stat(join(dist, file))).size > 0, `Missing ${file}`)
const manifest = JSON.parse(await readFile(join(dist, 'site.webmanifest'), 'utf8'))
assert.equal(manifest.name, name)
assert.equal(manifest.short_name, shortName)
const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8')
assert(sitemap.includes('<urlset'), 'Invalid sitemap')
const sitemapEntries = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])
const publicUrls = pages.map(({ path }) => new URL(path, settings.siteUrl).href)
assert.deepEqual(
  sitemapEntries,
  settings.indexable ? publicUrls : [],
  'Sitemap includes unexpected URLs',
)
const robots = await readFile(join(dist, 'robots.txt'), 'utf8')
assert.equal(
  robots.includes(`Sitemap: ${new URL('/sitemap.xml', settings.siteUrl).href}`),
  settings.indexable,
)
const llms = await readFile(join(dist, 'llms.txt'), 'utf8')
assert(llms.startsWith('# CasePacket'), 'llms.txt H1 missing')
assert(llms.includes('/index.md'), 'Markdown product description not discoverable')
const bundleRoute = '/court-bundle-software/'
const bundleCopy = featureCopy[bundleRoute]
const example = bundleCopy.workedExample
const bundleHtml = (await readFile(join(dist, bundleRoute, 'index.html'), 'utf8')).replace(
  /<script\b[^>]*>[\s\S]*?<\/script>/gi,
  '',
)
const workedExampleHtml = bundleHtml.match(/<section id="worked-example"[\s\S]*?<\/section>/)?.[0]
assert(workedExampleHtml, 'Worked example missing from initial HTML')
for (const text of [example.heading, example.intro, ...example.steps, ...example.index.flat()]) {
  assert(workedExampleHtml.includes(escapeXml(text)), `Missing worked example text: ${text}`)
}
const bundleFaqHtml = bundleHtml.match(
  /<section aria-labelledby="feature-faq"[\s\S]*?<\/section>/,
)?.[0]
assert(bundleFaqHtml && !bundleFaqHtml.includes('<details'), 'Direct answers must be visible')
for (const [question, answer] of bundleCopy.faq) {
  assert(bundleFaqHtml.includes(escapeXml(question)) && bundleFaqHtml.includes(escapeXml(answer)))
}
if (settings.indexable) {
  assert.match(robots, /(?:^|\n)User-agent: OAI-SearchBot\nAllow: \/\n/)
}
const product = await readFile(join(dist, homepage.markdownPath.slice(1)), 'utf8')
for (const { path } of settings.features) {
  const link = new URL(path, canonical).href
  assert(llms.includes(link) && product.includes(link), `Missing feature guide link: ${link}`)
}
const faqHtml = home.match(/<section id="faq"[\s\S]*?<\/section>/)?.[0]
assert(faqHtml, 'FAQ must be rendered in the initial HTML')
for (const { question, answer, link } of faq) {
  assert(faqHtml.includes(question) && faqHtml.includes(answer), `Missing visible FAQ: ${question}`)
  assert(
    product.includes(question) && product.includes(answer),
    `Missing Markdown FAQ: ${question}`,
  )
  if (link) {
    assert(faqHtml.includes(`href="${link.path}"`), `Missing visible FAQ link: ${link.path}`)
    assert(
      product.includes(new URL(link.path, canonical).href),
      `Missing Markdown FAQ link: ${link.path}`,
    )
    const { hash, pathname } = new URL(link.path, canonical)
    if (hash) {
      const target =
        pathname === homepage.path
          ? home
          : await readFile(join(dist, pathname, 'index.html'), 'utf8')
      assert(target.includes(`id="${hash.slice(1)}"`), `Missing FAQ link target: ${link.path}`)
    }
  }
}
assert(product.includes(new URL('/sign-up', canonical).href))
for (const { anchor } of settings.facts.capabilities) {
  assert(home.includes(`id="${anchor}"`), `Markdown points to a missing homepage anchor: ${anchor}`)
  assert(
    product.includes(canonical + '#' + anchor),
    `Markdown is missing a homepage link: ${anchor}`,
  )
}
const assetNames = (await readdir(join(dist, '_nuxt'))).filter((name) => /\.(js|css)$/.test(name))
let jsBytes = 0,
  jsGzip = 0,
  cssBytes = 0,
  cssGzip = 0
for (const name of assetNames) {
  const data = await readFile(join(dist, '_nuxt', name))
  if (name.endsWith('.js')) {
    jsBytes += data.length
    jsGzip += gzipSync(data).length
  } else {
    cssBytes += data.length
    cssGzip += gzipSync(data).length
  }
}
const landingFonts = ['manrope-latin-variable.woff2', 'jetbrains-mono-medium.woff2']
const fontBytes = (
  await Promise.all(landingFonts.map((file) => stat(join(dist, 'fonts', file))))
).reduce((sum, file) => sum + file.size, 0)
assert(cssGzip < 48 * 1024, `CSS gzip budget exceeded: ${cssGzip}`)
assert(fontBytes < 180 * 1024, `Font budget exceeded: ${fontBytes}`)
const report = {
  checkedAt: new Date().toISOString(),
  result: 'passed',
  pages: pageReports,
  assets: {
    allRoutesJsBytes: jsBytes,
    allRoutesJsGzipBytes: jsGzip,
    allCssBytes: cssBytes,
    allCssGzipBytes: cssGzip,
    fontBytes,
  },
  note: 'All-route totals include policy chunks; these are size checks, not a Lighthouse score or a real-user loading-time guarantee.',
}
console.log(JSON.stringify(report, null, 2))
