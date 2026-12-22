import TurndownService from 'turndown'
import type { H3Event } from 'h3'
import { escapeXml } from '../../scripts/xml.mjs'
import { guideCollectionPaths } from '../../shared/guide-listings.ts'
import { guideMarkdownPath, guidePath, type Guide } from '../../shared/guides.ts'
import {
  type BlogConnection,
  getBlogConnection,
  guideSummary,
  guidesUnavailable,
  isDiscoverableGuide,
  isLocalCanonical,
  listAllBlogPosts,
  localGuideSlug,
  publicGuide,
  readBlogDiscovery,
} from './seoblog.ts'

const markdown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
})
markdown.keep(['table', 'sup', 'sub'])

function inlineText(value: string) {
  return value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\[\]*_`]/g, '\\$&')
}

export function guideMarkdown(guide: Guide, origin: string, level = '#') {
  const canonical = guide.seo.canonical
  const html = guide.html.replace(
    /(\s(?:href|src)=")(\/(?!\/)[^"]*|#[^"]*)"/gi,
    (_match, prefix, path) =>
      prefix + new URL(path, path.startsWith('#') ? canonical : origin).href + '"',
  )
  const authors = guide.authors.map(
    ({ name, reviewer }) => (reviewer ? 'Reviewed by ' : '') + inlineText(name),
  )
  return (
    [
      level + ' ' + inlineText(guide.title),
      '<' + canonical + '>',
      authors.join(' · '),
      guide.publishedAt ? 'Published ' + guide.publishedAt.slice(0, 10) : '',
      guide.shortAnswer?.trim() ? '> ' + inlineText(guide.shortAnswer) : '',
      guide.image
        ? `![${inlineText(guide.image.altText || '')}](${new URL(guide.image.url, origin).href})`
        : '',
      guide.image?.caption ? inlineText(guide.image.caption) : '',
      markdown.turndown(html),
    ]
      .filter(Boolean)
      .join('\n\n') + '\n'
  )
}

export async function guideSitemapPaths(connection: BlogConnection, siteUrl: string) {
  // The manifest contains article URLs and dates only. Bound the optional taxonomy
  // lookup so a slow or unavailable post list cannot take down the sitemap.
  const [entries, publications] = await Promise.all([
    readBlogDiscovery(connection),
    listAllBlogPosts(connection, Date.now() + 5000).catch(() => []),
  ])
  const posts = new Map(publications.map(({ post }) => [post.slug, post]))
  const paths = new Map<string, string>()
  const collections = new Set<string>()
  for (const { canonicalUrl, lastModified } of entries) {
    if (!URL.canParse(canonicalUrl, siteUrl)) continue
    const slug = localGuideSlug(new URL(canonicalUrl, siteUrl).pathname)
    if (!slug || !isLocalCanonical(canonicalUrl, siteUrl, slug)) continue
    const post = posts.get(slug)
    if (post && !isDiscoverableGuide(post, siteUrl)) continue
    paths.set(guidePath(slug), lastModified)
    if (post) {
      for (const path of guideCollectionPaths(guideSummary(post))) collections.add(path)
    }
  }
  if (paths.size) paths.set('/guides/', '')
  for (const path of collections) paths.set(path, '')
  return paths
}

export async function renderGuideDiscovery(event: H3Event, kind: 'sitemap' | 'index' | 'full') {
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(
    event,
    'Content-Type',
    kind === 'sitemap' ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8',
  )
  const config = useRuntimeConfig(event)
  const base = config.guideDiscovery[kind]
  const { siteUrl, indexable } = config.public.casepacket
  if (!indexable) return base
  try {
    const connection = getBlogConnection(event)
    if (!connection) return base
    if (kind === 'sitemap') {
      const paths = await guideSitemapPaths(connection, siteUrl)
      const nodes = Array.from(paths, ([path, lastModified]) => {
        const date = Date.parse(lastModified)
        const lastmod = Number.isFinite(date)
          ? '<lastmod>' + new Date(date).toISOString() + '</lastmod>'
          : ''
        return (
          '  <url><loc>' + escapeXml(new URL(path, siteUrl).href) + '</loc>' + lastmod + '</url>\n'
        )
      })
      return base.replace('</urlset>', nodes.join('') + '</urlset>')
    }

    const publications = await listAllBlogPosts(connection)
    const guides = publications.filter(({ post }) => isDiscoverableGuide(post, siteUrl))
    if (!guides.length) return base
    const contents = guides.map((publication) => {
      if (kind === 'full')
        return guideMarkdown(publicGuide(publication, connection.baseUrl, siteUrl), siteUrl, '###')
      const { post } = publication
      const url = new URL(guideMarkdownPath(post.slug), siteUrl).href
      return '- [' + inlineText(post.title) + '](' + url + ')'
    })
    return (
      base + '\n## CasePacket guides\n\n' + contents.join(kind === 'full' ? '\n\n' : '\n') + '\n'
    )
  } catch (error) {
    guidesUnavailable(error)
  }
}
