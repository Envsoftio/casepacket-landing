import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { privateAreas } from './discovery.mjs'
import { escapeXml } from './xml.mjs'
import {
  canonicalUrl,
  loadSiteConfig,
  PROJECT_ROOT,
  publicPages,
  publicRedirects,
} from './site-config.mjs'

const LEGAL_SLUGS = ['privacy', 'terms', 'refund-policy']
export const copyPlaceholderPattern =
  /\b(?:lorem\s+ipsum|dummy text|placeholder text|tbd|tbc|fixme|todo)\b|\[[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\[(?:insert|enter|replace|your)\b[^\]\r\n]*\](?!\()/i

export { escapeXml } from './xml.mjs'

export function prepareLegalMarkdown(markdown) {
  const normalized = markdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  const heading = normalized.match(/^#[ \t]+([^\n]+)\n*/)
  if (!heading) throw new Error('Every legal source must start with one level-one title.')
  if (
    copyPlaceholderPattern.test(normalized) ||
    /^#{1,6}\s+Publication notes\b|^>\s+\*{0,2}Review draft\b/im.test(normalized)
  ) {
    throw new Error('Remove placeholders and draft notes before publishing a legal policy.')
  }
  return normalized.slice(heading[0].length).trim() + '\n'
}

export function renderRobots(config) {
  if (!config.indexable) return 'User-agent: *\nDisallow: /\n'
  const rules = [
    'Allow: /',
    ...privateAreas.flatMap((path) => [
      'Disallow: ' + path + '$',
      'Disallow: ' + path + '/',
      'Disallow: ' + path + '?',
    ]),
  ]
  return [
    'User-agent: *',
    ...rules,
    '',
    'User-agent: OAI-SearchBot',
    ...rules,
    '',
    'Sitemap: ' + canonicalUrl('/sitemap.xml', config.siteUrl),
    '',
  ].join('\n')
}

export function renderSitemap(config, paths = publicPages(config).map(({ path }) => path)) {
  const entries = config.indexable
    ? [...new Set(paths)].map((path) => {
        const doc = config.facts.legalDocuments.find((document) => document.path === path)
        const lastmod = doc?.lastModified
          ? '    <lastmod>' + escapeXml(doc.lastModified) + '</lastmod>\n'
          : ''
        return (
          '  <url>\n    <loc>' +
          escapeXml(canonicalUrl(path, config.siteUrl)) +
          '</loc>\n' +
          lastmod +
          '  </url>'
        )
      })
    : []
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n')
}

function featureGuideLinks(features, siteUrl) {
  return features.map(
    ({ path, breadcrumbName }) => `- [${breadcrumbName}](${canonicalUrl(path, siteUrl)})`,
  )
}

function productIntroduction(facts) {
  return [
    '# ' + facts.name,
    '',
    '> ' + facts.summary,
    '',
    `Published by ${facts.publisher.name}.`,
    '',
  ]
}

function bundleExamples(homepage) {
  const workedExample = new URL('/court-bundle-software/#worked-example', homepage).href
  return [
    `- [Add two pages to the affidavit in a 196-page sample bundle](${homepage}#pagination)`,
    `- [Six-page worked example with a petition, order and annexure](${workedExample})`,
    `- [Five-page sample PDF with a linked index and bookmarks](${homepage}#export)`,
  ]
}

export function renderProductMarkdown(config) {
  const { facts, features, siteUrl } = config
  const homepage = canonicalUrl(facts.homepage.path, siteUrl)
  const publicPaths = new Set(publicPages(config).map(({ path }) => path))
  const lines = [
    ...productIntroduction(facts),
    `[${facts.name} for ${new Intl.ListFormat('en-IN').format(facts.platforms)}](${homepage})`,
    '',
    '## Preparing a court bundle',
    '',
    `[See the five steps from importing documents to exporting a PDF](${homepage}#workflow)`,
    '',
    ...facts.capabilities.flatMap(({ title, description, anchor, practice, tab }, index, all) => [
      ...(tab && !all[index - 1]?.tab ? ['## More desktop tools', ''] : []),
      ...(practice && !all[index - 1]?.practice ? ['## Drafting and daily practice', ''] : []),
      `### [${title}](${homepage}#${anchor})`,
      '',
      description,
      '',
    ]),
    '## Fictional court bundle examples',
    '',
    ...bundleExamples(homepage),
    '',
    '## Trial, privacy and limitations',
    '',
    facts.trialStart,
    '',
    ...facts.qualifications.map((qualification) => '- ' + qualification),
    '',
    '## Frequently asked questions',
    '',
    ...facts.faq.flatMap(({ question, answer, link }) => {
      const entry = ['### ' + question, '', answer, '']
      // Keep every answer, but only publish links to the public page inventory.
      if (link && publicPaths.has(link.path.split('#')[0])) {
        entry.push(`[${link.label}](${new URL(link.path, homepage).href})`, '')
      }
      return entry
    }),
    '## Feature guides',
    '',
    ...featureGuideLinks(features, siteUrl),
    '',
    '## Policies',
    '',
    ...facts.legalDocuments.map(
      ({ path, title }) => `- [${title}](${canonicalUrl(path, siteUrl)})`,
    ),
  ]
  return lines.join('\n') + '\n'
}

export function renderLlmsIndex(config) {
  const { facts, features, siteUrl } = config
  const homepage = canonicalUrl(facts.homepage.path, siteUrl)
  const lines = [
    ...productIntroduction(facts),
    '## Product',
    '',
    `- [${facts.name} for ${new Intl.ListFormat('en-IN').format(facts.platforms)}](${homepage})`,
    `- [Court bundle workflow and video demonstration](${homepage}#workflow)`,
    `- [Frequently asked questions about bundles, document privacy and the free trial](${homepage}#faq)`,
    `- [Workflows, limitations and answers in Markdown](${canonicalUrl(facts.homepage.markdownPath, siteUrl)})`,
    `- [Full product overview in plain text](${canonicalUrl('/llms-full.txt', siteUrl)})`,
    '',
    '## Fictional court bundle examples',
    '',
    ...bundleExamples(homepage),
    '',
    '## More desktop tools',
    '',
    ...facts.capabilities
      .filter((item) => item.tab)
      .map(({ title, anchor }) => `- [${title}](${homepage}#${anchor})`),
    '',
    '## Drafting and daily practice',
    '',
    ...facts.capabilities
      .filter(({ practice }) => practice)
      .map(({ title, anchor }) => `- [${title}](${homepage}#${anchor})`),
    '',
    '## Feature guides',
    '',
    ...featureGuideLinks(features, siteUrl),
    '',
    '## Policies',
    '',
    ...facts.legalDocuments.map(
      ({ path, title, markdownPath }) =>
        `- [${title}](${canonicalUrl(path, siteUrl)}) · [${title} in Markdown](${canonicalUrl(markdownPath, siteUrl)})`,
    ),
  ]
  return lines.join('\n') + '\n'
}

async function writeIfChanged(path, content) {
  try {
    if ((await readFile(path, 'utf8')) === content) return
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await mkdir(resolve(path, '..'), { recursive: true })
  await writeFile(path, content, 'utf8')
}

export async function generateContent({ projectRoot = PROJECT_ROOT, env = process.env } = {}) {
  const config = loadSiteConfig({ projectRoot, env })
  const definitions = config.facts.legalDocuments
  if (
    definitions.length !== LEGAL_SLUGS.length ||
    LEGAL_SLUGS.some((slug) => !definitions.some((document) => document.slug === slug))
  ) {
    throw new Error('content/site.json must define privacy, terms and refund-policy exactly once.')
  }
  const documents = await Promise.all(
    definitions.map(async (definition) => ({
      ...definition,
      markdown: (
        await readFile(join(projectRoot, 'content/legal', definition.slug + '.md'), 'utf8')
      ).replaceAll('{{supportEmail}}', config.supportEmail),
    })),
  )
  // Only repository-owned Markdown reaches this build-time parser, never form data.
  const { Marked } = await import('marked')
  const output = new Map()
  output.set(
    'app/data/support-contact.ts',
    `// Generated by npm run content.\nexport default '${config.supportEmail}'\n`,
  )
  for (const document of documents) {
    const contents = []
    const assignedIds = new Set()
    const parser = new Marked({
      gfm: true,
      breaks: false,
      renderer: {
        heading({ tokens, depth }) {
          if (depth !== 2) return false
          const label = this.parser.parseInline(tokens, this.parser.textRenderer)
          const stem =
            'policy-' +
            (label
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '') || 'section')
          let id = stem
          for (let number = 2; assignedIds.has(id); number++) id = stem + '-' + number
          assignedIds.add(id)
          contents.push({ id, label })
          return `<h2 id="${id}">${this.parser.parseInline(tokens)}</h2>\n`
        },
      },
    })
    const html = parser.parse(prepareLegalMarkdown(document.markdown), { async: false })
    const data = {
      title: document.title,
      description: document.description,
      slug: document.slug,
      contents,
      html,
    }
    output.set(
      'app/data/legal/' + document.slug + '.ts',
      '// Generated from content/legal/' +
        document.slug +
        '.md. Run npm run content.\n' +
        'export default ' +
        JSON.stringify(data, null, 2) +
        '\n',
    )
  }

  const product = renderProductMarkdown(config)
  output.set('public/robots.txt', renderRobots(config))
  // Netlify handles slash variants via Pretty URLs; explicit HTML aliases are forced.
  const redirects = Object.entries(publicRedirects(config))
    .filter(([alias]) => alias.endsWith('/index.html') || alias === '/llm.txt')
    .map(([alias, path]) => `${alias} ${path} 301!`)
  output.set('public/_redirects', redirects.join('\n') + '\n')
  output.set('public' + config.facts.homepage.markdownPath, product)

  // Generate per-policy markdown files for AI agent consumption
  for (const document of documents) {
    const marker =
      '---\ntitle: ' + document.title + '\ndescription: ' + document.description + '\n---\n'
    const body = prepareLegalMarkdown(document.markdown)
    output.set('public' + document.markdownPath, marker + body)
  }

  // Finish validation and parsing before replacing any previously generated file.
  for (const [path, content] of output) {
    await writeIfChanged(join(projectRoot, path), content)
  }
  const removed = [
    ...LEGAL_SLUGS.map((slug) => 'public/legal/' + slug + '.md'),
    'public/llms-full.txt',
  ]
  for (const path of removed) {
    await rm(join(projectRoot, path), { force: true })
  }
  return { config, written: [...output.keys()], removed }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await generateContent()
    console.log(
      'Generated ' +
        result.written.length +
        ' content files, including policy pages and robots.txt.',
    )
  } catch (error) {
    console.error('Content generation failed: ' + error.message)
    process.exitCode = 1
  }
}
