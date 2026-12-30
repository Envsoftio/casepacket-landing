import test from 'node:test'
import { guideMatchesFeature, isGuideSlug } from '../shared/guides.ts'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { documents, numberDocuments, numberedDocuments } from '../app/data/example-matter.ts'
import { discoveryHeaders, NO_INDEX_FOLLOW, NO_INDEX, privateAreas } from '../scripts/discovery.mjs'
import {
  canonicalUrl,
  publicPages,
  resolveSiteConfig,
  validateSiteOrigin,
  PROJECT_ROOT,
} from '../scripts/site-config.mjs'
import {
  escapeXml,
  generateContent,
  prepareLegalMarkdown,
  renderLlmsIndex,
  renderProductMarkdown,
  renderRobots,
  renderSitemap,
} from '../scripts/generate-content.mjs'

test('published guide tags lead to the relevant features with either tag spelling', async () => {
  const { features } = resolveSiteConfig({})
  const copy = JSON.parse(await readFile(join(PROJECT_ROOT, 'content/feature-copy.json'), 'utf8'))
  const paths = features.map(({ path }) => path)
  assert.deepEqual(Object.keys(copy).sort(), [...paths].sort())
  const matches = (tags) => paths.filter((path) => guideMatchesFeature(tags, path)).sort()
  assert.deepEqual(
    matches(['high-court-paper-books', 'pdf-indexing-and-bookmarks', 'pdf-pagination']),
    ['/court-bundle-software/', '/pdf-indexing-bookmarks/', '/pdf-pagination-software/'],
  )
  assert.deepEqual(matches(['legal-chronology']), ['/legal-chronology-software/'])
  assert.deepEqual(matches(['pdf-compression']), ['/pdf-compression/'])
  assert.deepEqual(matches(['offline-workflows']), [])
  for (const path of paths) {
    assert.ok(guideMatchesFeature([path.slice(1, -1)], path))
    if (copy[path].guide) assert.ok(isGuideSlug(copy[path].guide.slug))
  }
})

test('each saved guide banner points to a published feature page', async () => {
  const { features } = resolveSiteConfig({})
  const paths = new Set(features.map(({ path }) => path))
  const banners = JSON.parse(
    await readFile(join(PROJECT_ROOT, 'content/guide-banners.json'), 'utf8'),
  )
  for (const [slug, { href }] of Object.entries(banners)) {
    assert.ok(isGuideSlug(slug), slug)
    assert.ok(paths.has(href), `Missing feature page for ${slug}: ${href}`)
  }
})

test('production homepage metadata targets advocates and law firms with one branded preview', () => {
  const config = resolveSiteConfig({ CONTEXT: 'production' })
  const { homepage, language, socialImage } = config.facts
  assert.equal(canonicalUrl(homepage.path, config.siteUrl), 'https://casepacket.legal/')
  assert.equal(language, 'en-IN')
  assert.equal(homepage.title, 'Court Bundle Software for Advocates & Law Firms | CasePacket')
  assert.equal(
    homepage.description,
    'Draft legal documents, compare PDFs, review contracts and build searchable court bundles with linked indexes and bookmarks. Try CasePacket free for 7 days.',
  )
  assert.equal(
    canonicalUrl(socialImage.path, config.siteUrl),
    'https://casepacket.legal/og/casepacket-social.jpg',
  )
  assert.deepEqual(
    [socialImage.width, socialImage.height, socialImage.type],
    [1200, 630, 'image/jpeg'],
  )
  assert.match(socialImage.alt, /CasePacket.*advocates.*Windows, macOS and Linux/)
  const pages = publicPages(config)
  for (const key of ['title', 'description', 'path']) {
    assert.equal(new Set(pages.map((page) => page[key])).size, pages.length, key)
  }
})

test('homepage answers match the sample index, filing responsibility and trial conditions', () => {
  const {
    facts: { faq },
  } = resolveSiteConfig({})
  assert.equal(new Set(faq.map((item) => item.question)).size, faq.length)
  const answers = faq.map((item) => item.answer).join('\n')
  const extended = numberDocuments(
    documents.map((file) =>
      file.name === 'Affidavit' ? { ...file, pages: file.pages + 2 } : file,
    ),
  )
  const agreement = (rows) => rows.find((file) => file.name === 'Agreement').start
  assert.ok(
    answers.includes(`from page ${agreement(numberedDocuments)} to page ${agreement(extended)}`),
  )
  assert.ok(
    answers.includes(`from ${numberedDocuments.at(-1).end} to ${extended.at(-1).end} pages`),
  )
  assert.match(answers, /submit it yourself through the court’s filing process/)
  assert.match(answers, /Account services and support need an internet connection/)
  const sample = faq.find((item) => item.link?.path === '/#pagination')
  assert.match(sample.answer, /adding two pages to the affidavit/)
  const ai = faq.find((item) => item.link?.path === '/local-ai-legal-document-review/')
  assert.match(ai.answer, /Optional AI review runs locally.*supported computer.*compatible model/)
  assert.match(ai.answer, /Compare each suggestion with the cited PDF page/)
  const trial = faq.find((item) => item.link?.path === '/sign-up')
  assert.match(trial.answer, /Sign in and activate the desktop app/)
  assert.match(trial.answer, /free 7-day trial without payment details/)
})

test('homepage answers connect practical questions to the relevant feature guides', () => {
  const { faq } = resolveSiteConfig({}).facts
  const answerFor = (path) =>
    faq
      .filter((item) => item.link?.path === path)
      .map((item) => item.answer)
      .join('\n')
  assert.match(answerFor('/legal-document-management/'), /Evidence review.*source page/)
  assert.match(answerFor('/legal-document-ocr/'), /English, Hindi or both/)
  assert.match(answerFor('/legal-document-management/'), /DOCX and PPTX.*working copies/)
  assert.match(answerFor('/legal-chronology-software/'), /supporting page.*List of Dates/)
  assert.match(answerFor('/pdf-compression/'), /working copy.*original.*final PDF/)
})

test('site origins normalize once and reject deployment mistakes', () => {
  assert.equal(validateSiteOrigin('HTTPS://EXAMPLE.COM:443/'), 'https://example.com')
  assert.equal(
    validateSiteOrigin('https://preview.example.com:8443'),
    'https://preview.example.com:8443',
  )
  for (const input of [
    '',
    'example.com',
    '//example.com',
    'http://example.com',
    'https://user:password@example.com',
    'https://example.com/page',
    'https://example.com/page/..',
    'https://example.com/?preview=1',
    'https://example.com/#section',
    'https://example.com\\page',
  ]) {
    assert.throws(() => validateSiteOrigin(input), /HTTPS origin/, input)
  }
})

test('canonical URLs retain the configured origin and reject ambiguous paths', () => {
  assert.equal(canonicalUrl('/', 'https://example.com'), 'https://example.com/')
  assert.equal(canonicalUrl('/privacy', 'https://example.com/'), 'https://example.com/privacy')
  for (const path of [
    'privacy',
    '//other.example/privacy',
    'https://other.example/',
    '/a?b=1',
    '/a#b',
    '/\\other',
  ]) {
    assert.throws(() => canonicalUrl(path, 'https://example.com'), /Canonical paths/)
  }
})

test('public support uses the CasePacket domain by default and accepts a single safe address', () => {
  assert.equal(resolveSiteConfig({}).supportEmail, 'hello@casepacket.legal')
  const address = 'help+casepacket@example.test'
  assert.equal(
    resolveSiteConfig({ CASEPACKET_SUPPORT_EMAIL: ` ${address} ` }).supportEmail,
    address,
  )
  for (const input of [
    'mailto:help@example.test',
    'help@example.test, other@example.test',
    'help@example.test?bcc=other@example.test',
    'help@example.test\nBcc: other@example.test',
    'Help <help@example.test>',
    'help@-example.test',
  ]) {
    assert.throws(() => resolveSiteConfig({ CASEPACKET_SUPPORT_EMAIL: input }), /single email/)
  }
})

test('indexing defaults follow the deploy context and support existing overrides', () => {
  assert.equal(resolveSiteConfig({}).indexable, true)
  assert.equal(resolveSiteConfig({ CONTEXT: 'production' }).indexable, true)
  assert.equal(resolveSiteConfig({ CONTEXT: 'deploy-preview' }).indexable, false)
  assert.equal(resolveSiteConfig({}).siteUrl, 'https://casepacket.legal')
  assert.equal(resolveSiteConfig({ CONTEXT: 'branch-deploy' }).indexable, false)
  assert.equal(resolveSiteConfig({ CONTEXT: 'branch-deploy', INDEXABLE: 'true' }).indexable, false)
  assert.equal(resolveSiteConfig({ INDEXABLE: 'false' }).indexable, false)
  const staging = resolveSiteConfig({
    CONTEXT: 'staging',
    INDEXABLE: 'true',
    CASEPACKET_SITE_URL: 'https://staging.example',
  })
  assert.equal(staging.siteUrl, 'https://casepacket.legal')
  assert.equal(staging.indexable, false)
  assert.throws(() => resolveSiteConfig({ INDEXABLE: 'perhaps' }), /true or false/)
  assert.throws(
    () =>
      resolveSiteConfig({
        INDEXABLE: 'false',
        NUXT_PUBLIC_INDEXABLE: 'true',
      }),
    /must agree/,
  )
  const configured = resolveSiteConfig({
    NUXT_PUBLIC_INDEXABLE: 'false',
    NUXT_PUBLIC_SITE_URL: 'https://legacy.example',
    CASEPACKET_SITE_URL: 'https://current.example',
  })
  assert.equal(configured.indexable, false)
  assert.equal(configured.siteUrl, 'https://current.example')
})

test('early access opens only with a valid webhook destination and shared secret', () => {
  assert.equal(resolveSiteConfig({}).earlyAccessEnabled, false)
  assert.equal(
    resolveSiteConfig({
      CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_URL: 'https://script.google.com/macros/s/id/exec',
    }).earlyAccessEnabled,
    false,
  )
  const settings = {
    CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_URL: 'https://script.google.com/macros/s/id/exec',
    CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_SECRET: 'x'.repeat(32),
  }
  assert.equal(resolveSiteConfig(settings).earlyAccessEnabled, true)
  assert.equal(
    resolveSiteConfig({ ...settings, CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_SECRET: 'short' })
      .earlyAccessEnabled,
    false,
  )
  assert.equal(
    resolveSiteConfig({
      ...settings,
      CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_URL: 'https://example.test/',
    }).earlyAccessEnabled,
    false,
  )
})

test('preview builds advertise no sitemap and contain no indexable sitemap URLs', () => {
  const config = resolveSiteConfig({
    CASEPACKET_SITE_URL: 'https://preview.example.com',
    CONTEXT: 'deploy-preview',
  })
  assert.equal(renderRobots(config), 'User-agent: *\nDisallow: /\n')
  assert.doesNotMatch(renderSitemap(config), /<url>/)
})

test('published policies appear in discovery without listing private routes', () => {
  const config = resolveSiteConfig({ CASEPACKET_SITE_URL: 'https://example.com' })
  const robots = renderRobots(config)
  for (const group of ['User-agent: *', 'User-agent: OAI-SearchBot']) {
    const rules = robots.split('\n\n').find((section) => section.startsWith(group + '\n'))
    assert.ok(rules, group)
    assert.ok(rules.includes('Allow: /\n'), group)
    for (const path of privateAreas) {
      assert.ok(rules.split('\n').includes(`Disallow: ${path}/`), path)
      assert.ok(rules.split('\n').includes(`Disallow: ${path}$`), path)
    }
  }
  assert.doesNotMatch(robots, /Disallow: \/(?:privacy|terms|refund-policy)/)
  assert.match(robots, /Sitemap: https:\/\/example\.com\/sitemap\.xml/)
  const expectedPaths = [
    '/privacy/',
    '/terms/',
    '/refund-policy/',
    ...config.features.map(({ path }) => path),
  ]
  assert.equal((renderSitemap(config).match(/<url>/g) || []).length, 1 + expectedPaths.length)
  for (const path of expectedPaths) {
    assert.ok(renderSitemap(config).includes(`<loc>https://example.com${path}</loc>`))
    assert.ok(renderLlmsIndex(config).includes(`(https://example.com${path})`))
  }
  const llms = renderLlmsIndex(config)
  assert.doesNotMatch(llms, /review drafts/)
  assert.match(llms, /\]\(https:\/\/example\.com\/index\.md\)/)
  assert.match(llms, /\]\(https:\/\/example\.com\/llms-full\.txt\)/)
  assert.doesNotMatch(llms, /\/sign-up/)
  assert.doesNotMatch(llms, /\/legal\/.*\.md/)
  assert.doesNotMatch(llms, /matterdraft\.legal/)
})

test('the text directory links to public pages, answers, examples and both overview formats', () => {
  const config = resolveSiteConfig({ CASEPACKET_SITE_URL: 'https://example.com' })
  const directory = renderLlmsIndex(config)
  assert.ok(directory.startsWith(`# CasePacket\n\n> ${config.facts.summary}\n`))
  const links = [...directory.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map(([, href]) => href)
  const paths = [
    ...publicPages(config).map(({ path }) => path),
    ...config.facts.legalDocuments.map(({ markdownPath }) => markdownPath),
    '/#legal-drafts',
    '/#statutory-research',
    '/#hearing-diary',
    '/#client-billing',
    ...config.facts.capabilities.filter((item) => item.tab).map((item) => '/#' + item.anchor),
    '/#faq',
    '/#workflow',
    '/#pagination',
    '/#export',
    '/court-bundle-software/#worked-example',
    '/index.md',
    '/llms-full.txt',
  ]
  assert.deepEqual(links.sort(), paths.map((path) => config.siteUrl + path).sort())
})

test('feature links match the eight tabs and keep access limits in the full overview', () => {
  const config = resolveSiteConfig({})
  const extra = config.facts.capabilities.filter((item) => item.tab)
  assert.deepEqual([...new Set(extra.map((item) => item.tab))].sort(), [
    'bundles',
    'daily-practice',
    'legal-drafts',
    'local-ai',
    'ocr',
    'pdf-tools',
    'security',
    'statutory-research',
  ])
  const index = renderLlmsIndex(config)
  const full = renderProductMarkdown(config)
  for (const { anchor, title, description } of extra) {
    assert.ok(index.includes('[' + title + '](' + config.siteUrl + '/#' + anchor + ')'))
    assert.ok(full.includes(description))
  }
  assert.match(full, /does not calculate these deadlines/)
  assert.match(full, /Cloud AI drafting and judgment summaries are restricted/)
})

test('the directory and overview distinguish the publisher and three fictional examples', () => {
  const config = resolveSiteConfig({ CASEPACKET_SITE_URL: 'https://example.com' })
  for (const document of [renderLlmsIndex(config), renderProductMarkdown(config)]) {
    assert.ok(document.includes(`Published by ${config.facts.publisher.name}.`))
    const examples = document.split('## Fictional court bundle examples\n')[1].split('\n## ')[0]
    const links = [...examples.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)]
    assert.equal(links.length, 3)
    for (const [label, path] of [
      [`${numberedDocuments.at(-1).end}-page`, '/#pagination'],
      ['Six-page', '/court-bundle-software/#worked-example'],
      ['Five-page', '/#export'],
    ]) {
      assert.ok(
        links.some(([, title, url]) => title.includes(label) && url === config.siteUrl + path),
        path,
      )
    }
  }
})

test('product Markdown preserves the shared workflows, limitations and every FAQ answer', () => {
  const config = resolveSiteConfig({ CASEPACKET_SITE_URL: 'https://example.com' })
  const { facts, siteUrl } = config
  const product = renderProductMarkdown(config)
  assert.ok(product.startsWith(`# CasePacket\n\n> ${facts.summary}\n`))
  for (const { title, description, anchor } of facts.capabilities) {
    assert.ok(product.includes(`[${title}](${siteUrl}/#${anchor})\n\n${description}`), title)
  }
  for (const qualification of facts.qualifications) assert.ok(product.includes(qualification))
  const limits = product.split('## Trial, privacy and limitations')[1].split('## ')[0]
  assert.ok(limits.includes(facts.trialStart))
  assert.equal(
    new Set(facts.capabilities.map(({ anchor }) => anchor)).size,
    facts.capabilities.length,
  )
  for (const { question, answer, link } of facts.faq) {
    assert.equal(product.split(`### ${question}\n\n${answer}\n`).length, 2, question)
    if (link && link.path !== '/sign-up') {
      assert.ok(product.includes(`[${link.label}](${siteUrl}${link.path})`), link.path)
    }
  }
  const publicPaths = new Set(publicPages(config).map(({ path }) => path))
  for (const [, href] of product.matchAll(/\]\(([^)]+)\)/g)) {
    const url = new URL(href)
    assert.equal(url.origin, siteUrl)
    assert.ok(publicPaths.has(url.pathname), href)
    assert.equal(url.search, '')
  }
})

test('discovery headers scope public links, private pages and preview indexing', () => {
  const config = resolveSiteConfig({ CASEPACKET_SITE_URL: 'https://example.com' })
  const headers = discoveryHeaders(config)
  assert.match(headers['/'].Link, /<\/index\.md>.*<\/llms\.txt>/)
  assert.equal(headers['/index.md'].Link, '<https://example.com/>; rel="canonical"')
  assert.equal(headers['/index.md']['Content-Type'], 'text/markdown; charset=utf-8')
  assert.equal(headers['/llms-full.txt'].Link, headers['/index.md'].Link)
  assert.equal(headers['/llms.txt']['X-Robots-Tag'], NO_INDEX_FOLLOW)

  assert.match(headers['/privacy/'].Link, /<\/privacy\.md>/)
  assert.equal(headers['/privacy.md'].Link, '<https://example.com/privacy/>; rel="canonical"')
  assert.equal(headers['/privacy.md']['Content-Type'], 'text/markdown; charset=utf-8')
  assert.match(headers['/terms/'].Link, /<\/terms\.md>/)
  assert.match(headers['/refund-policy/'].Link, /<\/refund-policy\.md>/)

  for (const path of [
    '/sign-in',
    '/reset-password',
    '/verify-email',
    '/consent',
    '/maintenance.html',
    ...privateAreas,
  ]) {
    assert.equal(headers[path]['X-Robots-Tag'], NO_INDEX, path)
    assert.equal(headers[path].Link, undefined, path)
  }
  for (const path of privateAreas) assert.equal(headers[`${path}/**`]['X-Robots-Tag'], NO_INDEX)
  const preview = discoveryHeaders({ ...config, indexable: false })
  assert.equal(preview['/'], undefined)
  assert.equal(preview['/index.md'].Link, undefined)
  assert.equal(preview['/**']['X-Robots-Tag'], NO_INDEX)
})

test('sitemap paths use the configured origin, escape XML and match policy revision dates', async () => {
  const config = resolveSiteConfig({ CASEPACKET_SITE_URL: 'https://example.com' })
  assert.match(renderSitemap(config, ['/a&b']), /\/a&amp;b<\/loc>/)
  assert.equal(escapeXml('&<>\"\''), '&amp;&lt;&gt;&quot;&apos;')
  const sitemap = renderSitemap(config)
  const formatDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })
  for (const { slug, path, lastModified } of config.facts.legalDocuments) {
    const markdown = await readFile(join(PROJECT_ROOT, 'content/legal', slug + '.md'), 'utf8')
    const visibleDate = markdown.match(/^\*\*Last updated:\*\* (.+)$/m)?.[1]
    assert.equal(formatDate.format(new Date(lastModified)), visibleDate, path)
    assert(
      sitemap.includes(
        `<loc>https://example.com${path}</loc>\n    <lastmod>${lastModified}</lastmod>`,
      ),
      path,
    )
  }
})

test('legal preparation removes the duplicated title and rejects unpublished material', () => {
  const heading = '# CasePacket — Privacy Policy\n\n'
  assert.equal(
    prepareLegalMarkdown(heading + '## Scope\nPolicy content.'),
    '## Scope\nPolicy content.\n',
  )
  for (const text of [
    '[UNRESOLVED_FIELD]',
    '[Insert company address]',
    'Lorem ipsum dolor sit amet.',
    'Contact details are TBD.',
    '> **Review draft.**',
    '## Publication notes',
  ]) {
    assert.throws(() => prepareLegalMarkdown(heading + text), /before publishing/)
  }
})

async function createFixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'casepacket-seo-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'content/legal'), { recursive: true })
  const facts = await readFile(join(PROJECT_ROOT, 'content/site.json'), 'utf8')
  await writeFile(join(root, 'content/site.json'), facts)
  for (const slug of ['privacy', 'terms', 'refund-policy']) {
    await writeFile(
      join(root, 'content/legal', slug + '.md'),
      [
        '# CasePacket — ' + slug,
        '',
        'Operator: Example Operator',
        '',
        '## 1. Scope',
        '[Terms and Conditions](/terms).',
        'Email [{{supportEmail}}](mailto:{{supportEmail}}).',
      ].join('\n'),
    )
  }
  return root
}

test('generation prepares policy HTML and keeps the Markdown source intact', async (t) => {
  const projectRoot = await createFixture(t)
  const sourcePath = join(projectRoot, 'content/legal/privacy.md')
  const before = await readFile(sourcePath, 'utf8')
  const supportEmail = 'help+casepacket@example.test'
  const result = await generateContent({
    projectRoot,
    env: { CASEPACKET_SUPPORT_EMAIL: supportEmail },
  })
  assert.equal(result.written.length, 10)
  assert.match(
    await readFile(join(projectRoot, 'app/data/support-contact.ts'), 'utf8'),
    /export default 'help\+casepacket@example\.test'/,
  )
  const module = await readFile(join(projectRoot, 'app/data/legal/privacy.ts'), 'utf8')
  const data = JSON.parse(
    module.slice(module.indexOf('export default ') + 'export default '.length),
  )
  assert.equal(data.slug, 'privacy')
  assert.doesNotMatch(data.description, /Review draft/)
  assert.match(data.html, /Example Operator/)
  assert.match(data.html, /href="\/terms"/)
  assert(data.html.includes(`href="mailto:${supportEmail}">${supportEmail}</a>`))
  assert(
    (await readFile(join(projectRoot, 'public/privacy.md'), 'utf8')).includes(
      `[${supportEmail}](mailto:${supportEmail})`,
    ),
  )
  assert(!data.html.includes('{{supportEmail}}'))
  assert.doesNotMatch(data.html, /<h1|Publication notes|Internal publication/)
  assert.equal(await readFile(sourcePath, 'utf8'), before)
  await assert.rejects(access(join(projectRoot, 'public/legal/privacy.md')))
  const product = await readFile(join(projectRoot, 'public/index.md'), 'utf8')
  await assert.rejects(access(join(projectRoot, 'public/llms-full.txt')))
  assert.match(product, /\(https:\/\/casepacket\.legal\/privacy\/\)/)
  assert.match(product, /The free 7-day trial does not require payment details\./)
  assert.doesNotMatch(product, /The website does not offer checkout/i)
})

test('generation removes stale policy Markdown and discovery exports', async (t) => {
  const projectRoot = await createFixture(t)
  await mkdir(join(projectRoot, 'public/legal'), { recursive: true })
  await writeFile(join(projectRoot, 'public/legal/privacy.md'), 'Old published copy.')
  await writeFile(join(projectRoot, 'public/legal/unrelated.md'), 'Keep this file.')
  await writeFile(join(projectRoot, 'public/llms-full.txt'), 'Old static text export.')
  await generateContent({ projectRoot, env: {} })
  await assert.rejects(access(join(projectRoot, 'public/legal/privacy.md')))
  await assert.rejects(access(join(projectRoot, 'public/llms-full.txt')))
  assert.equal(
    await readFile(join(projectRoot, 'public/legal/unrelated.md'), 'utf8'),
    'Keep this file.',
  )
})
