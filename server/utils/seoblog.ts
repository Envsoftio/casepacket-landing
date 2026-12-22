import { decodeHTML } from 'entities'
import { separateTrial } from './guide-trial.ts'
import { guideDownload } from './guide-download.ts'
import { createError, type H3Event } from 'h3'
import {
  guidePath,
  isGuideSlug,
  type Guide,
  type GuideSummary,
  type GuideTerm,
} from '../../shared/guides.ts'

const contentRoot = '/content/v1'
const identifier = /^[A-Za-z0-9_-]{1,128}$/
const imageType = /^image\/(?:avif|gif|jpeg|png|webp)$/
const mediaPath = /^\/api\/v1\/projects\/([A-Za-z0-9_-]+)\/media\/([A-Za-z0-9_-]+)\/file$/
const imageSource = /(<img\b[^>]*?\ssrc=")([^"]*)(")/gi

export interface BlogConnection {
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
    hero?: {
      url: string
      credit?: string
      altText?: string
      caption?: string
      width?: number
      height?: number
    }
  }
  taxonomy?: {
    primaryCategory?: { name: string; slug?: string }
    tags?: Array<{ slug: string; name?: string }>
  }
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
    category,
    timeout,
  }: { limit: number; cursor?: string; tag?: string; category?: string; timeout?: number },
) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (cursor) query.set('cursor', cursor)
  if (tag) query.set('tag', tag)
  if (category) query.set('category', category)
  const result = await read<CmsPost[] | null>(connection, '/posts?' + query, timeout)
  return {
    posts: result.data ?? [],
    projectId: result.meta.projectId,
    nextCursor: result.meta.nextCursor,
  }
}

export async function listAllBlogPosts(connection: BlogConnection, deadline?: number) {
  const publications: BlogPublication[] = []
  const cursors = new Set<string>()
  let cursor: string | undefined
  do {
    const timeout = deadline === undefined ? undefined : deadline - Date.now()
    if (timeout !== undefined && timeout <= 0) throw new SEOblogError(503)
    const page = await listBlogPosts(connection, { limit: 50, cursor, timeout })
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

type Catalog = Awaited<ReturnType<typeof listBlogPosts>>

// One small, process-local working set for a public listing → article → image visit.
// Discovery and Markdown read the CMS directly. Never keep errors or missing posts.
const posts = new Map<string, { publication: BlogPublication; expires: number }>()
let source: BlogConnection | undefined
let catalog: { page: Catalog; expires: number } | undefined

function selectSource(connection: BlogConnection) {
  if (source?.baseUrl === connection.baseUrl && source.apiKey === connection.apiKey) return source
  posts.clear()
  catalog = undefined
  source = connection
  return source
}

function remember(connection: BlogConnection, publication: BlogPublication) {
  const { post } = publication
  if (source !== connection || !isGuideSlug(post.slug) || !post.content?.html || !post.title) return
  posts.delete(post.slug)
  if (posts.size >= 32) posts.delete(posts.keys().next().value!)
  posts.set(post.slug, { publication, expires: Date.now() + 30_000 })
}

export async function guideListing(
  connection: BlogConnection,
  cursor?: string,
  tag?: string,
  category?: string,
) {
  const current = selectSource(connection)
  const firstPage = !cursor && !tag && !category
  if (firstPage && catalog && catalog.expires > Date.now()) return catalog.page
  const page = await listBlogPosts(connection, { limit: 12, cursor, tag, category })
  for (const post of page.posts) remember(current, { post, projectId: page.projectId })
  if (source === current && firstPage && page.posts.length)
    catalog = { page, expires: Date.now() + 30_000 }
  return page
}

export async function publishedGuide(connection: BlogConnection, slug: string) {
  const current = selectSource(connection)
  const hit = posts.get(slug)
  if (hit && hit.expires > Date.now()) return hit.publication
  const publication = await readBlogPost(connection, slug)
  if (publication) remember(current, publication)
  return publication
}

export async function guideWithSuggestions(connection: BlogConnection, slug: string) {
  selectSource(connection)
  const recent = catalog && catalog.expires > Date.now() ? catalog.page : undefined
  const suggestions =
    recent && !recent.nextCursor
      ? Promise.resolve(recent)
      : listBlogPosts(connection, { limit: 50, timeout: 1200 }).catch(() => undefined)
  const publication = await publishedGuide(connection, slug)
  if (!publication) return
  // Leave a small grace period for related links, never wait a full CMS timeout.
  const related = await Promise.race([
    suggestions,
    new Promise<typeof recent>((resolve) => setTimeout(() => resolve(recent), 80)),
  ])
  return { publication, related }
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
  return (data.urls ?? []).map(({ canonicalUrl, lastModified }) => ({
    canonicalUrl,
    lastModified: timestamp(lastModified) || '',
  }))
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

// Keep at most one small image per cached publication (32 × 256 KiB max).
// Stream the first request immediately and only retain complete, validated files.
const images = new WeakMap<BlogPublication, { path: string; blob: Blob }>()
function streamGuideImage(
  publication: BlogPublication,
  path: string,
  response: Response,
  type: string,
) {
  if (!response.body || response.status !== 200) return response
  const parts: Uint8Array<ArrayBuffer>[] = []
  let bytes = 0
  const limit = 256 * 1024
  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength
        if (bytes <= limit) parts.push(chunk.slice())
        else parts.length = 0
        controller.enqueue(chunk)
      },
      flush() {
        if (parts.length) images.set(publication, { path, blob: new Blob(parts, { type }) })
      },
    }),
  )
  return new Response(body, { headers: { 'content-type': type } })
}

export async function readGuideImage(
  connection: BlogConnection,
  slug: string,
  assetId: string,
  variant: string,
  filename?: string,
) {
  const publication = await publishedGuide(connection, slug)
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
  const path =
    `/api/v1/projects/${projectId}/media/${assetId}/file` + (variant ? '?variant=' + variant : '')
  const cached = images.get(publication)
  if (cached?.path === path) return new Response(cached.blob)
  try {
    const response = await send(connection, path)
    const type = response.headers.get('content-type')
    if (type && imageType.test(type)) return streamGuideImage(publication, path, response, type)
    await response.body?.cancel().catch(() => {})
    return null
  } catch (error) {
    if (error instanceof SEOblogError && error.status === 404) return null
    throw error
  }
}

// Older pipeline drafts appended the renderer credit to the figure caption.
function displayCaption(value?: string) {
  return value?.trim().replace(/(?:^| · )AI-generated image · Z-Image Turbo$/, '') || undefined
}

// SEOblog can supply the same image twice, once as an unnamed hero and once as
// a named pipeline figure. Only move a complete leading figure with a plain caption.
function coverFor(post: CmsPost, sourceOrigin: string, projectId: string) {
  const hero = post.media?.hero
  const leading = post.content?.html?.match(
    /^\s*<figure>\s*(<img\b[^>]*>)\s*(?:<figcaption>([^<]*)<\/figcaption>\s*)?<\/figure>/i,
  )
  const src = leading?.[1]?.match(/\ssrc="([^"]+)"/i)?.[1]
  const inline = mediaReference(src, sourceOrigin, projectId)
  const asset = mediaReference(hero?.url, sourceOrigin, projectId)
  const move =
    inline && (!asset || (asset.assetId === inline.assetId && asset.variant === inline.variant))
  const raw = move && (!asset?.filename || inline.filename) ? src : hero?.url
  const url = publicMediaUrl(raw, sourceOrigin, projectId, post.slug)
  if (!url) return
  const alt = move && leading?.[1]?.match(/\salt="([^"]*)"/i)?.[1]
  const caption = move && leading?.[2]
  return {
    skip: move ? leading![0].length : 0,
    image: {
      url,
      altText: (asset && hero?.altText) || (alt ? decodeHTML(alt) : undefined),
      caption:
        (caption && displayCaption(decodeHTML(caption))) ||
        (asset && (displayCaption(hero?.caption) || displayCaption(hero?.credit))),
      width: asset && hero?.width,
      height: asset && hero?.height,
    },
  }
}

function timestamp(value?: string) {
  return value?.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/, '$1T$2Z')
}

export function guideSummary(
  post: CmsPost,
  sourceOrigin?: string,
  projectId?: string,
): GuideSummary {
  const category = post.taxonomy?.primaryCategory
  const terms = new Map<string, GuideTerm>()
  for (const tag of post.taxonomy?.tags ?? []) {
    if (isGuideSlug(tag?.slug) && !terms.has(tag.slug))
      terms.set(tag.slug, {
        slug: tag.slug,
        name: tag.name?.trim() || tag.slug.replaceAll('-', ' '),
      })
  }
  return {
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt || post.deck,
    publishedAt: timestamp(post.publishedAt),
    image: sourceOrigin && projectId ? coverFor(post, sourceOrigin, projectId)?.image : undefined,
    category: category?.name?.trim() || undefined,
    categorySlug: isGuideSlug(category?.slug) ? category.slug : undefined,
    tagTerms: [...terms.values()],
  }
}

function indexable(post: CmsPost) {
  return post.seo?.index !== false && !/\b(noindex|none)\b/i.test(post.seo?.robots || '')
}

export function isDiscoverableGuide(post: CmsPost, origin: string) {
  return (
    isGuideSlug(post.slug) &&
    indexable(post) &&
    (!post.seo?.canonicalUrl || isLocalCanonical(post.seo.canonicalUrl, origin, post.slug))
  )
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
        tagTerms: [],
      })
  }
  const terms = topics(post)
  const candidates = catalog
    .filter(
      (other) => other.slug !== post.slug && other.title && isDiscoverableGuide(other, origin),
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
  const cover = coverFor(post, sourceOrigin, projectId)
  const rewritten = post.content.html
    .slice(cover?.skip ?? 0)
    .replace(imageSource, (attribute, prefix, src, suffix) => {
      const url = publicMediaUrl(src, sourceOrigin, projectId, post.slug)
      return url ? prefix + url + suffix : attribute
    })
  const { html, banner } = separateTrial(rewritten, post.slug)
  const first = post.content.html.match(/<img\b[^>]*?\ssrc="([^"]+)"[^>]*>/i)
  const inlineUrl = publicMediaUrl(first?.[1], sourceOrigin, projectId, post.slug)
  const inlineAlt = decodeHTML(first?.[0].match(/\salt="([^"]*)"/i)?.[1] ?? '')
  const social = publicMediaUrl(post.seo?.openGraph?.image, sourceOrigin, projectId, post.slug)
  const coverUrl = cover?.image.url
  const image =
    social && coverUrl?.startsWith(social + '/') ? coverUrl : social || coverUrl || inlineUrl
  const imageAlt =
    (image === coverUrl && cover?.image.altText) || (image === inlineUrl && inlineAlt) || undefined
  const outline = post.content.tableOfContents?.filter(({ id }) => identifier.test(id))
  const contributors = post.contributors?.length
    ? post.contributors
    : (post.authors || []).map((author) => ({ author, role: 'author' }))
  const summary = guideSummary(post)
  return {
    ...summary,
    shortAnswer: post.shortAnswer,
    download: guideDownload(html, post.title, canonicalUrl),
    html,
    ...(banner && { banner }),
    tableOfContents: outline?.length ? outline : sectionLinks(html),
    authors: contributors.map(({ author, role }) => ({
      name: author.displayName,
      credentials: author.credentials ?? [],
      reviewer: /reviewer/.test(role),
    })),
    modifiedAt: timestamp(post.modifiedAt),
    image: cover?.image,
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
    tags: summary.tagTerms.map(({ slug }) => slug),
    related: relatedGuides(post, catalog?.projectId === projectId ? catalog.posts : [], origin),
  }
}

export function guidesUnavailable(error: unknown): never {
  if (error instanceof SEOblogError && error.status === 400) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid guide request' })
  }
  throw createError({ statusCode: 503, statusMessage: 'Guides are temporarily unavailable' })
}
