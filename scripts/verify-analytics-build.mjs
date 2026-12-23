import assert from 'node:assert/strict'
import { access, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { documentPolicy, googleTag, inlineScriptHashes } from './document-policy.mjs'
import {
  prepareLegalMarkdown,
  renderLlmsIndex,
  renderProductMarkdown,
} from './generate-content.mjs'
import { loadSiteConfig, PROJECT_ROOT, publicPages } from './site-config.mjs'

const settings = loadSiteConfig()
const staticExport = process.argv[2] === 'dist'
const netlify = process.env.NITRO_PRESET === 'netlify' && !staticExport
const output = join(PROJECT_ROOT, process.argv[2] || (netlify ? 'dist' : '.output/public'))
const publicFiles = new Set(
  publicPages(settings).map(({ path }) => join(output, path, 'index.html')),
)
const { googleTagManagerId } = settings
const expectedTag = googleTag(settings.facts.googleTagManagerId)
const headers = netlify ? await readFile(join(output, '_headers'), 'utf8') : ''

for (const entry of await readdir(output, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.html')) continue
  const file = join(entry.parentPath, entry.name)
  const isPublic = publicFiles.delete(file)
  const html = await readFile(file, 'utf8')
  const hasAnalytics = isPublic && Boolean(googleTagManagerId)
  const tags = html.match(
    /<script\b[^>]*src="https:\/\/www\.googletagmanager\.com\/gtm\.js\?[^>]*>/g,
  )
  assert.equal(tags?.length ?? 0, Number(hasAnalytics), file)
  assert.equal(html.includes(expectedTag), hasAnalytics, `Tag format or order in ${file}`)
  assert.equal(html.includes('window.dataLayer = window.dataLayer || [];'), hasAnalytics, file)
  if (!isPublic) continue
  assert.doesNotMatch(
    html,
    /<link\b[^>]*rel="prefetch"[^>]*>|<(?:video|source|link)\b[^>]*(?:src|href)="[^"]*\.mp4"/,
    `Unexpected speculative route or video download in ${file}`,
  )

  const footer = html.match(/<footer class="navy">[\s\S]*?<\/footer>/)?.[0]
  assert(footer?.includes('aria-labelledby="footer-features"'), `Missing feature links in ${file}`)
  for (const { path } of [...settings.features, ...settings.facts.legalDocuments]) {
    assert(footer.includes(`href="${path}"`), `Missing footer link to ${path} in ${file}`)
  }
  if (file !== join(output, 'index.html')) {
    for (const anchor of ['pdf-engine', 'ocr', 'automation', 'workflow', 'faq']) {
      assert(
        footer.includes(`href="/#${anchor}"`),
        `Missing footer shortcut to #${anchor} in ${file}`,
      )
    }
  }
  assert.equal(footer.includes('href="/guides/"'), !staticExport, `Footer Guides link in ${file}`)
  const navigation = html.match(
    /<nav [^>]*aria-label="Main(?: navigation)?"[^>]*>[\s\S]*?<\/nav>/,
  )?.[0]
  assert(navigation, `Missing main navigation in ${file}`)
  assert.equal(navigation.includes('href="/guides/"'), !staticExport, `Guides menu in ${file}`)

  const policy = documentPolicy(inlineScriptHashes(html), hasAnalytics)
  assert(html.includes(policy.replace("; frame-ancestors 'none'", '')), `HTML CSP in ${file}`)
  if (netlify) {
    const route = '/' + file.slice(output.length + 1, -'index.html'.length)
    const block = headers.split(/\n(?=\/)/).find((entry) => entry.startsWith(`${route}\n`))
    assert(block?.includes(`Content-Security-Policy: ${policy}`), `Netlify HTTP CSP on ${route}`)
  }
  for (const [link] of html.matchAll(
    /<a\b[^>]*\bhref="\/(?:sign-in|sign-up|verify-email|forgot-password|reset-password|consent|invite|a|portal|internal)(?=[/?#"])[^>]*>/g,
  )) {
    assert.match(link, /\brel="noreferrer"/, `Account link in ${file}`)
  }
}
assert.deepEqual([...publicFiles], [], 'Missing prerendered public pages')

const privacy = settings.facts.legalDocuments.find(({ slug }) => slug === 'privacy')
const source = await readFile(join(PROJECT_ROOT, 'content/legal/privacy.md'), 'utf8')
const markdown = prepareLegalMarkdown(source.replaceAll('{{supportEmail}}', settings.supportEmail))
assert.equal(
  await readFile(join(output, privacy.markdownPath), 'utf8'),
  `---\ntitle: ${privacy.title}\ndescription: ${privacy.description}\n---\n${markdown}`,
)
if (!staticExport) {
  for (const file of ['sitemap.xml', 'llms.txt', 'llms-full.txt'])
    await assert.rejects(access(join(output, file)), { code: 'ENOENT' })
}
for (const [file, target, render] of [
  ['llms.txt', privacy.markdownPath, renderLlmsIndex],
  ['llms-full.txt', privacy.path, renderProductMarkdown],
]) {
  const text = staticExport ? await readFile(join(output, file), 'utf8') : render(settings)
  assert(text.includes(new URL(target, settings.siteUrl).href), `${file} privacy link`)
}
console.log('Analytics scope, account links, CSP and privacy artifacts verified.')
