import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoveryHeaders } from './discovery.mjs'
import { addPolicyMeta, documentPolicy, inlineScriptHashes } from './document-policy.mjs'
import { renderLlmsIndex, renderProductMarkdown, renderSitemap } from './generate-content.mjs'
import { loadSiteConfig } from './site-config.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const settings = loadSiteConfig({ projectRoot: root })
const seoHeaders = discoveryHeaders(settings)
const destination = join(root, 'dist')
await rm(destination, { recursive: true, force: true })
await cp(join(root, '.output/public'), destination, { recursive: true })
await Promise.all([
  writeFile(join(destination, 'sitemap.xml'), renderSitemap(settings)),
  writeFile(join(destination, 'llms.txt'), renderLlmsIndex(settings)),
  writeFile(join(destination, 'llms-full.txt'), renderProductMarkdown(settings)),
])

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const result = []
  for (const entry of entries) {
    const full = join(directory, entry.name)
    if (entry.isDirectory()) result.push(...(await filesIn(full)))
    else result.push(full)
  }
  return result
}

const files = await filesIn(destination)
const documents = await Promise.all(
  files
    .filter((file) => file.endsWith('.html'))
    .map(async (file) => [file, await readFile(file, 'utf8')]),
)
const csp = documentPolicy(
  documents.flatMap(([, html]) => inlineScriptHashes(html)),
  Boolean(settings.googleTagManagerId),
)
for (const [file, html] of documents) {
  // Nitro already protects rendered public pages. Cover the remaining static documents.
  if (!html.includes('<meta http-equiv="Content-Security-Policy"')) {
    await writeFile(file, addPolicyMeta(html, documentPolicy(inlineScriptHashes(html))))
  }
}
const commonHeaders = {
  'Content-Security-Policy': csp,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  ...seoHeaders['/**'],
}
const headerLines = [
  '/*',
  ...Object.entries(commonHeaders).map(([name, value]) => `  ${name}: ${value}`),
  '',
  '/_nuxt/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/_nuxt/builds/latest.json',
  '  Cache-Control: no-cache',
  '',
  '/fonts/*',
  '  Cache-Control: public, max-age=86400, stale-while-revalidate=604800',
  '',
  '/brand/*',
  '  Cache-Control: public, max-age=86400',
  '',
  '/og/*',
  '  Cache-Control: public, max-age=86400',
]
for (const [route, headers] of Object.entries(seoHeaders)) {
  if (route === '/**') continue
  headerLines.push(
    '',
    route.replace('/**', '/*'),
    ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`),
  )
}
await writeFile(join(destination, '_headers'), `${headerLines.join('\n')}\n`)
await mkdir(join(root, 'deploy'), { recursive: true })
await writeFile(
  join(root, 'deploy/headers.json'),
  `${JSON.stringify({ commonHeaders, discoveryHeaders: seoHeaders }, null, 2)}\n`,
)
// Static compression is included for hosts that can negotiate these sidecars.
// Netlify can also compress the original files itself.
let compressed = 0
for (const file of files) {
  if (!['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml', '.md'].includes(extname(file)))
    continue
  const content = await readFile(file)
  if (content.length < 1024) continue
  await writeFile(`${file}.gz`, gzipSync(content, { level: 9 }))
  await writeFile(
    `${file}.br`,
    brotliCompressSync(content, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }),
  )
  compressed++
}
console.log(
  `Static build copied to dist/; security/cache headers and ${compressed} compressed asset pairs created.`,
)
