import { decodeHTML } from 'entities'
import { guideDownload } from './guide-download.ts'
import { createError, type H3Event } from 'h3'
import { guidePath, isGuideSlug, type Guide, type GuideSummary } from '../../shared/guides.ts'

const contentRoot = '/content/v1'
const identifier = /^[A-Za-z0-9_-]{1,128}$/
const imageType = /^image\/(?:avif|gif|jpeg|png|webp)$/
const mediaPath = /^\/api\/v1\/projects\/([A-Za-z0-9_-]+)\/media\/([A-Za-z0-9_-]+)\/file$/
const imageSource = /(<img\b[^>]*?\ssrc=")([^"]*)(")/gi

interface BlogConnection {
  baseUrl: string
  apiKey: string
}

interface BlogPublication {
  post: CmsPost
  projectId: string
}

interface CmsAuthor {
  displayName: string
  credentials?: string[]
}

interface CmsPost {
  slug: string
  title: string
  excerpt?: string
  deck?: string
  shortAnswer?: string
  publishedAt?: string
  modifiedAt?: string
  content: { html: string; tableOfContents?: Guide['tableOfContents'] }
  media?: {
    hero?: { url: string; altText?: string; caption?: string; width?: number; height?: number }
  }
  taxonomy?: { primaryCategory?: { name: string }; tags?: Array<{ slug: string }> }
  seo?: {
    title?: string
    description?: string
    canonicalUrl?: string
    index?: boolean
    robots?: string
    openGraph?: { image?: string; title?: string; description?: string }
  }
  authors?: CmsAuthor[]
  contributors?: Array<{ author: CmsAuthor; role: string }>
  relatedArticles?: Array<{ article: { slug: string; title: string; excerpt?: string } }>
}

interface Envelope<T> {
  data: T
  meta: { projectId: string; nextCursor?: string }
}

interface DiscoveryEntry {
  canonicalUrl: string
  lastModified: string
}

interface CmsRedirect {
  sourcePath: string
  targetPath: string
  statusCode: number
}

export class SEOblogError extends Error {
  readonly status: number

  constructor(status: number) {
    super('SEOblog request failed')
    this.status = status
  }
}

export function isBlogIdentifier(value: string) {
  return identifier.test(value)
}

export function getBlogConnection(event: H3Event): BlogConnection | null {
  const config = useRuntimeConfig(event)
  const apiKey = config.seoBlogApiKey.trim()
  const baseUrl = config.seoBlogApiBaseUrl.trim()
  if (!apiKey && !baseUrl) return null
  if (!/^[!-~]{1,512}$/.test(apiKey) || !URL.canParse(baseUrl)) throw new SEOblogError(503)

  const url = new URL(baseUrl)
  const local =
    import.meta.dev &&
    url.protocol === 'http:' &&
    (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
  if (
    (!local && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new SEOblogError(503)

  return { baseUrl: url.origin, apiKey }
}

async function send(connection: BlogConnection, path: string, timeout = 6000) {
  let response: Response
  try {
    response = await fetch(connection.baseUrl + path, {
      headers: { Authorization: `Bearer ${connection.apiKey}` },
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    })
  } catch {
    throw new SEOblogError(503)
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new SEOblogError(response.status)
  }
  return response
}

async function read<T>(connection: BlogConnection, path: string, timeout?: number) {
  const response = await send(connection, contentRoot + path, timeout)
  let envelope: Envelope<T>
  try {
    envelope = await response.json()
  } catch {
    throw new SEOblogError(502)
  }
  if (typeof envelope?.meta?.projectId !== 'string' || !identifier.test(envelope.meta.projectId))
    throw new SEOblogError(502)
  if (!Object.hasOwn(envelope, 'data')) throw new SEOblogError(502)
  return envelope
}

export async function listBlogPosts(
  connection: BlogConnection,
  {
    limit,
    cursor,
    tag,
    timeout,
  }: { limit: number; cursor?: string; tag?: string; timeout?: number },
) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (cursor) query.set('cursor', cursor)
  if (tag) query.set('tag', tag)
  const result = await read<CmsPost[] | null>(connection, '/posts?' + query, timeout)
  return {
    posts: result.data ?? [],
    projectId: result.meta.projectId,
    nextCursor: result.meta.nextCursor,
  }
}

export async function listAllBlogPosts(connection: BlogConnection) {
  const publications: BlogPublication[] = []
  const cursors = new Set<string>()
  let cursor: string | undefined
  do {
    const page = await listBlogPosts(connection, { limit: 50, cursor })
    publications.push(...page.posts.map((post) => ({ post, projectId: page.projectId })))
    cursor = page.nextCursor
    if (cursor) {
      if (cursors.has(cursor)) throw new SEOblogError(502)
      cursors.add(cursor)
    }
  } while (cursor)
  return publications
}

export async function readBlogPost(
  connection: BlogConnection,
  slug: string,
): Promise<BlogPublication | null> {
  try {
    const { data, meta } = await read<CmsPost>(connection, '/posts/' + slug)
    return { post: data, projectId: meta.projectId }
  } catch (error) {
    if (error instanceof SEOblogError && error.status === 404) return null
    throw error
  }
}

export function localGuideSlug(path: string) {
  const slug = /^\/guides\/([^/]+)\/?$/.exec(path)?.[1]
  return isGuideSlug(slug) ? slug : undefined
}

export async function findBlogRedirect(connection: BlogConnection, slug: string) {
  const cursors = new Set<string>()
  let cursor: string | undefined
  do {
    const query = new URLSearchParams({ limit: '250' })
    if (cursor) query.set('cursor', cursor)
    const { data, meta } = await read<CmsRedirect[] | null>(connection, '/redirects?' + query)
    const match = data?.find(
      (rule) => rule.statusCode === 301 && localGuideSlug(rule.sourcePath) === slug,
    )
    if (match) {
      const target = localGuideSlug(match.targetPath)
      if (!target || target === slug) return
      const destination = await readBlogPost(connection, target)
      if (destination?.projectId === meta.projectId) return guidePath(target)
      return
    }
    cursor = meta.nextCursor
    if (cursor) {
      if (cursors.has(cursor)) throw new SEOblogError(502)
      cursors.add(cursor)
    }
  } while (cursor)
}

export async function readBlogDiscovery(connection: BlogConnection) {
  const { data } = await read<{ urls: DiscoveryEntry[] | null }>(connection, '/discovery-manifest')
  return data.urls ?? []
}

function httpsUrl(value: string | undefined, origin: string) {
  try {
    const url = new URL(value || '', origin)
    if (value && url.protocol === 'https:' && !url.username && !url.password) return url
  } catch {
    // An invalid optional URL can use the site's default.
  }
}

export function isLocalCanonical(value: string | undefined, origin: string, slug: string) {
  const url = httpsUrl(value, origin)
  return Boolean(
    url &&
    url.origin === origin &&
    !url.search &&
    !url.hash &&
    localGuideSlug(url.pathname) === slug,
  )
}

function mediaReference(raw: string | undefined, sourceOrigin: string, projectId: string) {
  if (!raw || !URL.canParse(raw, sourceOrigin)) return
  const url = new URL(raw.replaceAll('&amp;', '&'), sourceOrigin)
  if (url.origin !== sourceOrigin || url.username || url.password) return
  const match = mediaPath.exec(url.pathname)
  if (!match || match[1] !== projectId) return
  const variant = url.searchParams.get('variant') || ''
  if (variant && !identifier.test(variant)) return
  const name = url.searchParams.get('filename') || ''
  const filename = name.length <= 85 && /^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(name) ? name : ''
  return { assetId: match[2]!, variant, filename }
}

function mediaSources(post: CmsPost) {
  return [
    post.media?.hero?.url,
    post.seo?.openGraph?.image,
    ...Array.from(post.content.html.matchAll(imageSource), (match) => match[2]),
  ]
}

function publicMediaUrl(
  raw: string | undefined,
  sourceOrigin: string,
  projectId: string,
  slug: string,
) {
  const reference = mediaReference(raw, sourceOrigin, projectId)
  if (!reference) return
  const name = reference.filename ? '/' + reference.filename : ''
  const path = `/guides-media/${slug}/${reference.assetId}${name}`
  return reference.variant ? path + '?variant=' + reference.variant : path
}

export async function readGuideImage(
  connection: BlogConnection,
  slug: string,
  assetId: string,
  variant: string,
  filename?: string,
) {
  const publication = await readBlogPost(connection, slug)
  if (!publication) return null
  const { post, projectId } = publication
  const isPublishedReference = mediaSources(post).some((source) => {
    const reference = mediaReference(source, connection.baseUrl, projectId)
    return (
      reference?.assetId === assetId &&
      reference.variant === variant &&
      (filename === undefined || reference.filename === filename)
    )
  })
  if (!isPublishedReference) return null
  const path = `/api/v1/projects/${projectId}/media/${assetId}/file`
  try {
    const response = await send(connection, path + (variant ? '?variant=' + variant : ''))
    if (imageType.test(response.headers.get('content-type') || '')) return response
    await response.body?.cancel().catch(() => {})
    return null
  } catch (error) {
    if (error instanceof SEOblogError && error.status === 404) return null
    throw error
  }
}

export function guideSummary(post: CmsPost): GuideSummary {
  return {
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt || post.deck,
    publishedAt: post.publishedAt,
    category: post.taxonomy?.primaryCategory?.name,
  }
}

function indexable(post: CmsPost) {
  return post.seo?.index !== false && !/\b(noindex|none)\b/i.test(post.seo?.robots || '')
}

function topics(post: CmsPost) {
  const terms =
    (post.title + ' ' + post.slug)
      .toLowerCase()
      .replaceAll('e-filing', 'efiling')
      .match(/[a-z0-9]+/g) ?? []
  // The excerpt can connect related tasks with different names, e.g. an index and a paper book.
  const tasks =
    (post.title + ' ' + (post.excerpt || ''))
      .toLowerCase()
      .match(
        /\b(?:supreme court|high court|ocr|annexures?|bookmarks?|index|scanning|scans?|scanned|compression|offline|e-filing|petition|chronology|seals?|signatures?)\b/g,
      ) ?? []
  return new Set(
    [...terms, ...tasks]
      .filter(
        (word) =>
          word.length > 2 &&
          !/^(how|the|and|for|from|with|without|guide|court|legal|case|your|check|after|prepare|add|build)$/.test(
            word,
          ),
      )
      .map((word) =>
        word
          .replace('e-filing', 'efiling')
          .replace(/s$/, '')
          .replace(/^scanned$|^scanning$/, 'scan'),
      ),
  )
}

function relatedGuides(post: CmsPost, catalog: CmsPost[], origin: string) {
  const links = new Map<string, GuideSummary>()
  for (const { article } of post.relatedArticles ?? []) {
    if (isGuideSlug(article.slug) && article.slug !== post.slug)
      links.set(article.slug, {
        slug: article.slug,
        title: article.title,
        excerpt: article.excerpt,
      })
  }
  const terms = topics(post)
  const candidates = catalog
    .filter(
      (other) =>
        isGuideSlug(other.slug) &&
        other.slug !== post.slug &&
        other.title &&
        indexable(other) &&
        (!other.seo?.canonicalUrl || isLocalCanonical(other.seo.canonicalUrl, origin, other.slug)),
    )
    .map((other) => {
      const common = [...topics(other)].filter((term) => terms.has(term))
      // A shared court or filing system is a stronger match than a generic file type.
      const score = common.reduce(
        (sum, term) => sum + (term.endsWith(' court') || term === 'efiling' ? 3 : 1),
        0,
      )
      return { other, score }
    })
  for (const { other, score } of candidates.sort((a, b) => b.score - a.score)) {
    if (!score || links.size >= 2) break
    if (!links.has(other.slug)) links.set(other.slug, guideSummary(other))
  }
  return [...links.values()]
}

// The CMS can omit its outline for imported documents. Only link to existing section IDs.
function sectionLinks(html: string) {
  const headings = html.matchAll(/<h2\b[^>]*?\sid="([\w-]{1,128})"[^>]*>([\s\S]*?)<\/h2>/gi)
  return Array.from(headings, ([, id, body]) => ({
    id: id!,
    level: 2,
    text: decodeHTML(body!.replace(/<[^>]+>/g, '')).trim(),
  })).filter((heading) => heading.text)
}

export function publicGuide(
  { post, projectId }: BlogPublication,
  sourceOrigin: string,
  origin: string,
  catalog?: Awaited<ReturnType<typeof listBlogPosts>>,
): Guide {
  const canonical = httpsUrl(post.seo?.canonicalUrl, origin)
  const canonicalUrl =
    !canonical || isLocalCanonical(canonical.href, origin, post.slug)
      ? new URL(guidePath(post.slug), origin).href
      : canonical.href
  const hero = post.media?.hero
  const heroUrl = publicMediaUrl(hero?.url, sourceOrigin, projectId, post.slug)
  const html = post.content.html.replace(imageSource, (attribute, prefix, src, suffix) => {
    const url = publicMediaUrl(src, sourceOrigin, projectId, post.slug)
    return url ? prefix + url + suffix : attribute
  })
  // Pipeline covers are inline figures. Refer to their public URL without adding a second hero.
  const first = post.content.html.match(/<img\b[^>]*?\ssrc="([^"]+)"[^>]*>/i)
  const inlineUrl = publicMediaUrl(first?.[1], sourceOrigin, projectId, post.slug)
  const inlineAlt = decodeHTML(first?.[0].match(/\salt="([^"]*)"/i)?.[1] ?? '')
  const image =
    publicMediaUrl(post.seo?.openGraph?.image, sourceOrigin, projectId, post.slug) ||
    heroUrl ||
    inlineUrl
  const imageAlt =
    (image === heroUrl && hero?.altText) || (image === inlineUrl && inlineAlt) || undefined
  const outline = post.content.tableOfContents?.filter(({ id }) => identifier.test(id))
  const contributors = post.contributors?.length
    ? post.contributors
    : (post.authors || []).map((author) => ({ author, role: 'author' }))
  return {
    ...guideSummary(post),
    shortAnswer: post.shortAnswer,
    download: guideDownload(html, post.title, canonicalUrl),
    html,
    tableOfContents: outline?.length ? outline : sectionLinks(html),
    authors: contributors.map(({ author, role }) => ({
      name: author.displayName,
      credentials: author.credentials ?? [],
      reviewer: /reviewer/.test(role),
    })),
    modifiedAt: post.modifiedAt,
    image: hero && heroUrl ? { ...hero, url: heroUrl } : undefined,
    seo: {
      title: post.seo?.title || post.title,
      description: post.seo?.description || post.excerpt || post.deck,
      canonical: canonicalUrl,
      indexable: indexable(post),
      robots: post.seo?.robots,
      image,
      imageAlt,
      openGraphTitle: post.seo?.openGraph?.title,
      openGraphDescription: post.seo?.openGraph?.description,
    },
    tags: post.taxonomy?.tags?.map(({ slug }) => slug) ?? [],
    related: relatedGuides(post, catalog?.projectId === projectId ? catalog.posts : [], origin),
  }
}

export function guidesUnavailable(error: unknown): never {
  if (error instanceof SEOblogError && error.status === 400) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid guide request' })
  }
  throw createError({ statusCode: 503, statusMessage: 'Guides are temporarily unavailable' })
}
