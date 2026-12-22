export const guideSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isGuideSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 160 && guideSlugPattern.test(value)
}

export function guidePath(slug: string) {
  return '/guides/' + slug + '/'
}

// The publishing service makes tag slugs from display names. Some differ from product URLs.
const featureTopics: Record<string, string[]> = {
  '/court-bundle-software/': ['high-court-paper-books'],
  '/pdf-indexing-bookmarks/': ['pdf-indexing-and-bookmarks'],
  '/pdf-pagination-software/': ['pdf-pagination'],
  '/legal-chronology-software/': ['legal-chronology', 'list-of-dates'],
  '/legal-document-ocr/': ['searchable-pdfs', 'document-scanning'],
}

export function guideMatchesFeature(tags: string[], path: string) {
  return tags.some((tag) => tag === path.slice(1, -1) || featureTopics[path]?.includes(tag))
}

export function guideMarkdownPath(slug: string) {
  return '/guides/' + slug + '.md'
}

export interface GuideTerm {
  slug: string
  name: string
}

export interface GuideSummary {
  slug: string
  title: string
  excerpt?: string
  publishedAt?: string
  category?: string
  categorySlug?: string
  tagTerms: GuideTerm[]
  image?: GuideImage
}

export interface GuideImage {
  url: string
  altText?: string
  caption?: string
  width?: number
  height?: number
}

export interface GuideInsert {
  title: string
  body: string
  papers: string[]
  href: string
  link: string
  position: number
  inline?: boolean
}

export interface Guide extends GuideSummary {
  banner?: GuideInsert
  shortAnswer?: string
  download?: { kind: string; text: string }
  html: string
  tableOfContents: Array<{ id: string; text: string; level: number }>
  authors: Array<{ name: string; credentials: string[]; reviewer: boolean }>
  modifiedAt?: string
  seo: {
    title: string
    description?: string
    canonical: string
    indexable: boolean
    robots?: string
    image?: string
    imageAlt?: string
    openGraphTitle?: string
    openGraphDescription?: string
  }
  related: GuideSummary[]
  tags: string[]
}

export interface GuideList {
  guides: GuideSummary[]
  connected: boolean
  indexable: boolean
  nextCursor?: string
}

export type GuideResult = { guide: Guide } | { redirect: string }

export const guideCacheHeaders = {
  'Cache-Control': 'public, max-age=0, must-revalidate',
  'Netlify-Vary': 'query',
  'Netlify-CDN-Cache-Control': 'public, durable, max-age=60',
}
