import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { discoveryHeaders, NO_INDEX } from './discovery.mjs'
import {
  copyPlaceholderPattern,
  escapeXml,
  renderLlmsIndex,
  renderProductMarkdown,
  renderRobots,
  renderSitemap,
} from './generate-content.mjs'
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
  const scripts = [
    ...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
  ]
  assert.equal(scripts.length, 1, `Expected one JSON-LD block on ${route}`)
  return JSON.parse(scripts[0][1])
}

const homepageHtml = await readFile(join(dist, 'index.html'), 'utf8')
const pageReports = []
const titles = new Set()
const descriptions = new Set()
const pageIds = new Map()
const internalLinks = new Set()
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
  assert(head.includes(`lang="${settings.facts.language}"`), `Incorrect language on ${route}`)
  assert.deepEqual(
    head.match(/<title\b[^>]*>.*?<\/title>/gs),
    [`<title>${escapeXml(pageTitle)}</title>`],
    `Incorrect title on ${route}`,
  )
  const alternates = [...head.matchAll(/<link\b[^>]*type="text\/markdown"[^>]*>/g)]
  assert.equal(
    alternates.length,
    Number(!!markdownPath && settings.indexable),
    `Markdown alternate count on ${route}`,
  )
  if (alternates.length) {
    const [tag] = alternates[0]
    assert(
      tag.includes('rel="alternate"') &&
        tag.includes(`href="${new URL(markdownPath, canonical).href}"`),
      `Incorrect Markdown alternate on ${route}`,
    )
  }
  const meta = head.match(/<meta\b[^>]*>/g)
  for (const [attribute, value] of [
    ['name="description"', description],
    ['property="og:type"', 'website'],
    ['property="og:locale"', settings.facts.language.replace('-', '_')],
    ['property="og:site_name"', name],
    ['property="og:title"', pageTitle],
    ['property="og:description"', description],
    ['property="og:url"', pageUrl],
    ['property="og:image"', socialUrl],
    ['property="og:image:type"', socialImage.type],
    ['property="og:image:width"', String(socialImage.width)],
    ['property="og:image:height"', String(socialImage.height)],
    ['property="og:image:alt"', socialImage.alt],
    ['name="twitter:card"', 'summary_large_image'],
    ['name="twitter:title"', pageTitle],
    ['name="twitter:description"', description],
    ['name="twitter:image"', socialUrl],
    ['name="twitter:image:alt"', socialImage.alt],
  ]) {
    assert.equal(
      meta.filter((tag) => tag.includes(attribute)).length,
      1,
      `Expected one ${attribute} on ${route}`,
    )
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
    const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1]
    assert.equal(
      heading?.replace(/<[^>]+>/g, ''),
      escapeXml(copy.heading),
      `Incorrect SSR heading on ${route}`,
    )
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
    const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    const faqBlock = visible.match(/<section aria-labelledby="feature-faq"[\s\S]*?<\/section>/)?.[0]
    assert(faqBlock && !faqBlock.includes('<details'), 'Direct answers must be visible on ' + route)
    for (const [question, answer] of copy.faq) {
      assert(faqBlock.includes(escapeXml(question)) && faqBlock.includes(escapeXml(answer)), route)
    }
    const example = copy.workedExample
    if (example) {
      const section = visible.match(/<section id="worked-example"[\s\S]*?<\/section>/)?.[0]
      assert(
        section && visible.includes('href="#worked-example"'),
        'Missing worked example on ' + route,
      )
      for (const text of [
        example.heading,
        example.intro,
        ...example.steps,
        example.caption,
        ...example.columns,
        ...example.index.flat(),
      ]) {
        assert(section.includes(escapeXml(text)), 'Missing worked example on ' + route + ' ' + text)
      }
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
  pageIds.set(route, new Set(ids))
  for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
    const url = new URL(href, pageUrl)
    if (url.origin === settings.siteUrl) internalLinks.add(url.href)
  }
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
// Account destinations are served by Nuxt, outside the static public inventory.
for (const href of internalLinks) {
  const { pathname, hash } = new URL(href)
  if (pageIds.has(pathname)) {
    if (hash)
      assert(pageIds.get(pathname).has(decodeURIComponent(hash.slice(1))), `Broken link: ${href}`)
  } else if (!['/sign-in', '/sign-up', '/portal'].includes(pathname)) {
    assert((await stat(join(dist, pathname))).isFile(), `Broken asset link: ${href}`)
  }
}
const home = homepageHtml
const previewPrefix = Buffer.from(home).subarray(0, 8192).toString()
for (const [tag] of home.matchAll(/<meta (?:property="og:|name="twitter:)[^>]*>/g)) {
  assert(previewPrefix.includes(tag), `Late homepage preview tag: ${tag}`)
}
const main = home.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]
assert(main)
for (const { path } of settings.features) {
  assert(main.includes(`href="${path}"`), `Missing contextual homepage link to ${path}`)
}
const sections = [...home.matchAll(/<section\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1])
assert.deepEqual(sections, [
  'landing-hero',
  'product',
  'workflow',
  'teams',
  'resources',
  'faq',
  'early-access',
])
for (const [, hash] of home.matchAll(/<a\b[^>]*\bhref="\/?#([^"]+)"/g)) {
  assert(home.includes(`id="${hash}"`), `Broken homepage fragment: #${hash}`)
}
const header = home.match(/<header\b[\s\S]*?<\/header>/)?.[0]
assert(header?.includes('href="/sign-up"') && header.includes('href="/sign-in"'))
assert.match(
  header,
  /<button\b[^>]*aria-label="Switch color theme"/,
  'Missing homepage theme switcher',
)
assert(home.includes('href="/portal"') && home.includes('href="#main"'))
const features = [
  'bundles',
  'pdf-tools',
  'ocr',
  'legal-drafts',
  'local-ai',
  'statutory-research',
  'daily-practice',
  'security',
]
const practices = ['advocates', 'chambers', 'firms']
// Published navigation fragments can point inside a tab rather than to its button.
for (const id of [
  'product',
  'collation',
  'validation',
  'bundles',
  'pdf-engine',
  'ocr',
  'local-ai',
  'local-processing',
  ...practices,
  'automation',
  'bookmarks',
  'workflow',
  'resources',
  'faq',
]) {
  assert(header.includes(`href="#${id}"`), `Missing navigation link to #${id}`)
}
const workflow = home.match(/<section id="workflow"[\s\S]*?<\/section>/)?.[0]
assert(workflow)
assert.deepEqual(
  [...workflow.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((match) => match[1]),
  ['#matter-workspace', '#ocr', '#automation', '#bookmarks', '#export'],
)
const footer = home.match(/<footer\b[\s\S]*?<\/footer>/)?.[0]
for (const href of ['/#top', '/#workflow', '/#faq', '#local-processing']) {
  assert(footer?.includes(`href="${href}"`), `Missing homepage footer link to ${href}`)
}
for (const id of [...features, ...practices]) {
  const button = home.match(new RegExp(`<button\\b[^>]*id="${id}"[^>]*>`))?.[0]
  const panel = home.match(new RegExp(`<div\\b[^>]*id="${id}-panel"[^>]*>`))?.[0]
  const selected = id === features[0] || id === practices[0]
  assert(button?.includes('role="tab"') && button.includes(`aria-controls="${id}-panel"`))
  assert(
    button.includes(`aria-selected="${selected}"`) &&
      button.includes(`tabindex="${selected ? 0 : -1}"`),
  )
  assert(panel?.includes('role="tabpanel"') && panel.includes(`aria-labelledby="${id}"`))
  assert.equal(panel.includes(' hidden'), !selected)
}
// The tour resolves legacy links through the surrounding panel or preview.
for (const [tab, aliases] of Object.entries({
  bundles: ['matter-workspace', 'collation', 'volumes'],
  'pdf-tools': ['pdf-engine', 'production-tools'],
  'local-ai': ['ai-review'],
  'daily-practice': ['hearing-diary', 'client-billing'],
  security: ['local-processing'],
})) {
  const start = home.indexOf(`id="${tab}-panel"`)
  const panel = home.slice(start, home.indexOf('</div>', start))
  for (const alias of aliases) {
    assert(panel.includes(`id="${alias}"`), `#${alias} should open the ${tab} tab`)
  }
}
const bundlePreview = home.match(/<div id="pagination"[^>]*>[\s\S]*?<\/table>/)?.[0]
assert(
  bundlePreview?.includes('data-preview="bundles"'),
  '#pagination should open the sample index',
)
for (const id of ['bookmarks', 'workspace-preview', 'automation']) {
  assert(bundlePreview.includes(`id="${id}"`), `#${id} should open the sample index`)
}
const agreementPreview = home.match(
  /<div [^>]*data-preview="pdf-tools [^"]*"[^>]*>[\s\S]*?<\/article>/,
)?.[0]
assert(
  agreementPreview?.includes('data-tool="pdf-tools"') &&
    agreementPreview.includes('id="document-generation"') &&
    agreementPreview.includes('class="edit-mark"'),
  'The static agreement should show the highlighted PDF editing example',
)
assert.match(home, /href="#workflow"[^>]*>Skip feature tour<\/a>/)
const hero = home.match(/<section id="landing-hero"[\s\S]*?<\/section>/)?.[0]
assert(hero)
const heroPreloads = [...home.matchAll(/<link\b[^>]*href="\/home\/court-bundle\.webp"[^>]*>/g)]
assert.equal(heroPreloads.length, 1, 'Expected one hero preload')
const [heroPreload] = heroPreloads
assert(heroPreload[0].includes('rel="preload"') && heroPreload[0].includes('as="image"'))
assert(heroPreload[0].includes('fetchpriority="high"'))
assert(heroPreload.index < home.indexOf('<style data-homepage-styles'), 'Late hero preload')
for (const [image] of home.matchAll(/<img\b[^>]*>/g)) {
  assert.match(image, /\salt="[^"]*"/, image)
  assert.match(image, /\swidth="[1-9]\d*"/, image)
  assert.match(image, /\sheight="[1-9]\d*"/, image)
  if (image.includes('src="/home/') && !hero.includes(image)) {
    assert.match(image, /loading="lazy"/, image)
  }
}
assert.equal(
  hero
    .match(/<h1\b[^>]*>(.*?)<\/h1>/)?.[1]
    .replace(/<[^>]+>/g, '')
    .trim(),
  'Court Bundle Preparation Software for Advocates &amp; Law Firms',
)
assert.equal(
  hero
    .match(/<p>(.*?)<\/p>/)?.[1]
    .replace(/<[^>]+>/g, '')
    .trim(),
  'CasePacket turns your PDFs and scans into a court bundle with numbered pages, a linked index and bookmarks. On supported devices, use local AI to find key facts and check suggested chronology events against the original pages.',
)
assert.match(hero, /<a\b[^>]*href="\/local-ai-legal-document-review\/"[^>]*>local AI<\/a>/)
assert.match(
  hero,
  /<img [^>]*src="\/home\/court-bundle\.webp"[^>]*alt="[^"]+"[^>]*fetchpriority="high"/,
)
assert(hero.includes('href="/sign-up"') && hero.includes('aria-controls="demo"'))
assert(hero.includes('Windows, macOS &amp; Linux') && hero.includes('href="#linux"'))
assert.doesNotMatch(home, /No card required|class="runtime"/i)
assert.equal(home.match(/Watch Demo/g)?.length, 2)
const closing = home.match(/<section id="early-access"[\s\S]*?<\/section>/)?.[0]
assert(closing)
assert.equal(closing.includes('<form'), settings.earlyAccessEnabled)
if (settings.earlyAccessEnabled) {
  assert(closing.includes('Get early access to CasePacket'))
  for (const field of ['name', 'email', 'role', 'platform', 'consent']) {
    assert(closing.includes(`id="early-access-${field}"`))
  }
  assert(closing.includes('Join early access') && closing.includes('href="/privacy/"'))
} else {
  assert(closing.includes(settings.facts.trialStart))
  assert(closing.includes('No payment details needed.'))
  assert.doesNotMatch(closing, /Registration isn’t open|Join the list/)
  assert(
    closing.includes('href="/sign-up"') &&
      closing.includes(`href="mailto:${settings.supportEmail}"`),
  )
}
const sample = home.match(/<table id="automation"[\s\S]*?<\/table>/)?.[0]
assert(sample && home.includes('196 pages') && home.includes('Add 2 pages to the affidavit'))
assert.deepEqual(
  [...sample.matchAll(/<\/svg>\s*([^<]+)<\/button><\/td><td>([^<]+)<\/td>/g)].map((match) =>
    match.slice(1),
  ),
  [
    ['Petition', '1–18'],
    ['Affidavit', '19–42'],
    ['Agreement', '43–81'],
    ['Correspondence', '82–108'],
    ['Evidence', '109–160'],
    ['Additional records', '161–196'],
  ],
)
assert.equal([...home.matchAll(/aria-controls="demo"/g)].length, 2)
assert.match(home, /<dialog [^>]*id="demo"[^>]*aria-labelledby="demo-title"/)
assert.match(
  home,
  /<video controls playsinline preload="none"[^>]*><track kind="captions"[^>]*srclang="en"/,
)
assert.doesNotMatch(home, /<(?:video|source|link)\b[^>]*(?:src|href)="[^"]*\.mp4"/)
assert.match(home, /href="\/home\/CasePacket-sample-bundle.pdf" download=/)
const captions = await readFile(join(dist, 'home/CasePacket-en.vtt'), 'utf8')
assert.equal(captions.match(/-->/g)?.length, 41)
assert.equal(
  home.includes('type="text/markdown"'),
  settings.indexable,
  'Unexpected Markdown alternate on homepage',
)
for (const required of ['196', 'Fictional', 'casepacket-structured-data'])
  assert(home.includes(required), `Missing server-rendered content: ${required}`)
assert(
  home.includes('CasePacket edits PDFs, runs OCR and builds bundles on your device.') &&
    home.includes(
      'PDF editing, OCR, local AI review and bundle export run on your computer without uploading your papers.',
    ) &&
    home.includes('Account services and support use a network connection.'),
  'Missing local document processing and account connectivity qualifications',
)
assert(home.includes('Start free 7-day trial'), 'Missing public trial copy')
assert(home.includes(settings.facts.advocateSurveyUrl), 'Missing the configured advocate survey')
assert(
  !home.includes('Request a demo') && !home.includes('data-demo') && !home.includes('demo-dialog'),
  'Demo request UI must be absent',
)
const schema = readStructuredData(home, homepage.path)
assert.equal(schema['@context'], 'https://schema.org')
assert.deepEqual(Object.fromEntries(schema['@graph'].map((node) => [node['@type'], node['@id']])), {
  WebSite: canonical + '#website',
  WebPage: canonical + '#webpage',
  SoftwareApplication: canonical + '#software',
  Organization: canonical + '#publisher',
})
assert.equal(schema['@graph'].length, 4)
const software = schema['@graph'].find((node) => node['@type'] === 'SoftwareApplication')
const webPage = schema['@graph'].find((node) => node['@type'] === 'WebPage')
const website = schema['@graph'].find((node) => node['@type'] === 'WebSite')
const publisherNode = schema['@graph'].find((node) => node['@type'] === 'Organization')
assert.equal(software?.name, name)
assert.equal(software.url, canonical)
assert.equal(software.applicationCategory, 'BusinessApplication')
assert.equal(software.applicationSubCategory, 'Court bundle software')
assert.deepEqual(software.audience, {
  '@type': 'Audience',
  audienceType: 'Advocates, chambers and law firms',
})
for (const fact of [software.applicationSubCategory, software.audience.audienceType]) {
  assert(
    main.toLowerCase().includes(fact.toLowerCase()),
    `Missing visible software detail: ${fact}`,
  )
}
assert.equal(software.operatingSystem, settings.facts.platforms.join(', '))
assert.equal(software.description, settings.facts.summary)
assert.deepEqual(
  software.featureList,
  settings.facts.capabilities.filter((item) => !item.exampleOnly).map((item) => item.title),
)
assert.equal(website?.name, name)
assert.equal(website?.url, canonical)
assert.equal(webPage?.url, canonical)
assert.equal(webPage?.name, homepage.title)
assert.equal(webPage?.description, homepage.description)
assert.equal(website.inLanguage, settings.facts.language)
assert.equal(webPage.inLanguage, settings.facts.language)
assert.equal(webPage.isPartOf['@id'], website['@id'])
assert.equal(webPage.publisher['@id'], publisherNode['@id'])
assert.equal(webPage.primaryImageOfPage['@id'], canonical + '#social-image')
assert.equal(webPage.primaryImageOfPage['@type'], 'ImageObject')
assert.equal(webPage.primaryImageOfPage.url, socialUrl)
assert.equal(webPage.primaryImageOfPage.width, socialImage.width)
assert.equal(webPage.primaryImageOfPage.height, socialImage.height)
assert.equal(webPage.primaryImageOfPage.encodingFormat, socialImage.type)
assert.equal(webPage.primaryImageOfPage.name, socialImage.alt)
assert.equal(webPage?.primaryImageOfPage?.contentUrl, socialUrl)
assert.equal(software?.image?.['@id'], webPage.primaryImageOfPage['@id'])
assert(publisherNode?.['@id'], 'Publisher structured data is missing')
assert.equal(publisherNode.name, publisher.name)
assert.equal(publisherNode.url, publisher.url)
const attribution = new URL(
  '?utm_source=casepacket&utm_medium=footer&utm_campaign=brand_attribution',
  publisher.url,
)
assert(
  home.includes(`href="${attribution.href.replaceAll('&', '&amp;')}"`) &&
    home.includes(`>${publisher.name}</a>`),
)
assert(
  home.includes(`© ${name}</span>`) &&
    home.includes('Built with ❤️ in <span lang="hi">भारत</span>. Made for the world.'),
)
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
  !schema['@graph'].some((n) => n.offers || n.aggregateRating || n.review),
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
  'home/court-team.webp',
  'home/court-bundle.webp',
  'home/advocate.webp',
  'home/chambers.webp',
  'home/firm.webp',
  'home/sample-index.png',
  'home/CasePacket-sample-bundle.pdf',
  'home/CasePacket-poster.webp',
  'home/CasePacket-Explainer.mp4',
  'fonts/PLUS-JAKARTA-SANS-OFL.txt',
  'fonts/SOURCE-SERIF-4-OFL.txt',
  'fonts/source-serif-italic.woff2',
  'fonts/plus-jakarta-sans-latin-variable.woff2',
  'fonts/manrope-latin-variable.woff2',
  'fonts/jetbrains-mono-medium.woff2',
  'brand/casepacket-mark.svg',
  'brand/casepacket-mark-light.svg',
  'brand/mark-24.svg',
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
assert.equal(sitemap, renderSitemap(settings))
assert(sitemap.includes('<urlset'), 'Invalid sitemap')
const sitemapEntries = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])
const publicUrls = pages.map(({ path }) => new URL(path, settings.siteUrl).href)
assert.deepEqual(
  sitemapEntries,
  settings.indexable ? publicUrls : [],
  'Sitemap includes unexpected URLs',
)
const robots = await readFile(join(dist, 'robots.txt'), 'utf8')
assert.equal(robots, renderRobots(settings))
assert.equal(
  robots.includes(`Sitemap: ${new URL('/sitemap.xml', settings.siteUrl).href}`),
  settings.indexable,
)
// Static previews and hosts read different files. Both must match Nuxt's route rules.
const deployment = JSON.parse(await readFile(join(root, 'deploy/headers.json'), 'utf8'))
const rules = discoveryHeaders(settings)
assert.deepEqual(deployment.discoveryHeaders, rules)
assert.equal(deployment.commonHeaders['X-Robots-Tag'], settings.indexable ? undefined : NO_INDEX)
const headerBlocks = (await readFile(join(dist, '_headers'), 'utf8')).split(/\n(?=\/)/)
for (const [route, headers] of Object.entries(rules)) {
  const path = route.replace('/**', '/*')
  const blocks = headerBlocks.filter((block) => block.startsWith(path + '\n'))
  assert.equal(blocks.length, 1, `Missing or duplicated header rule for ${path}`)
  for (const [name, value] of Object.entries(headers)) {
    const lines = blocks[0].split('\n').filter((line) => line.startsWith(`  ${name}:`))
    assert.deepEqual(lines, [`  ${name}: ${value}`], `Incorrect ${name} on ${path}`)
  }
}
const redirects = await readFile(join(dist, '_redirects'), 'utf8')
assert(redirects.split('\n').includes('/llm.txt /llms.txt 301!'))
for (const { title, description, practice, tab, anchor } of settings.facts.capabilities) {
  if (tab) {
    const start = home.indexOf(`id="${tab}-panel"`)
    const panel = home.slice(start, home.indexOf('</div>', start))
    assert(
      features.includes(tab) &&
        panel.includes(`id="${anchor}"`) &&
        panel.includes(title) &&
        panel.includes(description),
      'Missing feature details: ' + anchor,
    )
  }
  if (practice)
    assert(
      home.includes(title) && home.includes(description),
      'Missing visible practice tool: ' + title,
    )
}
for (const { path } of pages) {
  assert(
    redirects.split('\n').includes(`${path}index.html ${path} 301!`),
    `Missing alias for ${path}`,
  )
}
const llms = await readFile(join(dist, 'llms.txt'), 'utf8')
assert.equal(llms, renderLlmsIndex(settings))
assert(llms.startsWith('# CasePacket'), 'llms.txt H1 missing')
assert(llms.includes('/index.md'), 'Markdown product description not discoverable')
if (settings.indexable) {
  assert.match(robots, /(?:^|\n)User-agent: OAI-SearchBot\nAllow: \/\n/)
}
const product = await readFile(join(dist, homepage.markdownPath.slice(1)), 'utf8')
assert.equal(product, renderProductMarkdown(settings))
assert.equal(await readFile(join(dist, 'llms-full.txt'), 'utf8'), product)
const textPaths = new Set([
  ...pages.map((page) => page.markdownPath).filter(Boolean),
  '/llms-full.txt',
])
for (const document of [llms, product]) {
  for (const [, href] of document.matchAll(/\]\(([^)]+)\)/g)) {
    const { origin, pathname, hash, search } = new URL(href)
    assert.equal(origin, settings.siteUrl, href)
    assert.equal(search, '', href)
    assert(pageIds.has(pathname) || textPaths.has(pathname), `Non-public discovery link: ${href}`)
    if (hash) assert(pageIds.get(pathname)?.has(hash.slice(1)), `Broken discovery link: ${href}`)
  }
}
for (const { path } of settings.features) {
  const link = new URL(path, canonical).href
  assert(llms.includes(link) && product.includes(link), `Missing feature guide link: ${link}`)
}
const faqHtml = home.match(/<section id="faq"[\s\S]*?<\/section>/)?.[0]
assert(faqHtml, 'FAQ must be rendered in the initial HTML')
assert.equal(faqHtml.match(/<details\b/g)?.length, faq.length)
for (const { question, answer, link } of faq) {
  assert(faqHtml.includes(question) && faqHtml.includes(answer), `Missing visible FAQ: ${question}`)
  assert(
    product.includes(question) && product.includes(answer),
    `Missing Markdown FAQ: ${question}`,
  )
  if (link) {
    assert(faqHtml.includes(`href="${link.path}"`), `Missing visible FAQ link: ${link.path}`)
    const url = new URL(link.path, canonical)
    assert.equal(
      product.includes(url.href),
      pageIds.has(url.pathname),
      `Unexpected Markdown FAQ link status: ${link.path}`,
    )
  }
}
assert(faqHtml.includes('href="/sign-up"'), 'The visible FAQ must link to the trial')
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
const landingFonts = [
  'plus-jakarta-sans-latin-variable.woff2',
  'source-serif-italic.woff2',
  'manrope-latin-variable.woff2',
  'jetbrains-mono-medium.woff2',
]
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
