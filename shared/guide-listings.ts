import { isGuideSlug, type GuideList, type GuideSummary } from './guides.ts'

interface GuideQuery {
  category?: string
  tag?: string
  cursor?: string
}

function isGuideCursor(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(value)
}

export function parseGuideQuery({
  category,
  tag,
  cursor,
}: Record<string, unknown>): GuideQuery | null {
  if (
    (category !== undefined && !isGuideSlug(category)) ||
    (tag !== undefined && !isGuideSlug(tag)) ||
    (cursor !== undefined && !isGuideCursor(cursor))
  )
    return null
  return { category, tag, cursor }
}

// Only these parameters change the results. Keep the order identical in links and metadata.
export function guideListingPath({ category, tag, cursor }: GuideQuery) {
  const query = new URLSearchParams()
  if (category) query.set('category', category)
  if (tag) query.set('tag', tag)
  if (cursor) query.set('cursor', cursor)
  return query.size ? '/guides/?' + query : '/guides/'
}

const categories = new Map([
  [
    'court-filing',
    'Prepare a High Court paper book or check a Supreme Court e-filing PDF. Work through the index, page numbers and scanned annexures before submission.',
  ],
  [
    'court-bundles',
    'Choose court bundle software, organise case papers offline and add PDF bookmarks that take readers to the right document.',
  ],
  [
    'scanning-and-ocr',
    'Compare a searchable PDF with the original scan. Check that seals, signatures and handwritten marks remain legible after OCR.',
  ],
])

// Most tags are navigation filters. Give a topic its own URL in search when it
// has a distinct reading list and an introduction explaining what it covers.
const topics = new Map([
  [
    'legal-document-ocr',
    'Check the text layer in a court PDF, search for names and dates, and compare seals and signatures with the source pages.',
  ],
  [
    'offline-workflows',
    'Find out which steps in preparing a court bundle work offline and how to check where your case files are processed.',
  ],
  [
    'pdf-indexing-and-bookmarks',
    'Build a linked index and PDF bookmarks for a court bundle. Test the destinations after adding the cover, index and annexures.',
  ],
  [
    'pdf-pagination',
    'Plan the page numbering for a paper book and check that the index, bookmarks and printed page numbers agree in the final PDF.',
  ],
])

export function guideCollectionPaths(guide: GuideSummary) {
  const paths: string[] = []
  if (guide.category && isGuideSlug(guide.categorySlug))
    paths.push(guideListingPath({ category: guide.categorySlug }))
  for (const { slug } of guide.tagTerms) {
    if (topics.has(slug)) paths.push(guideListingPath({ tag: slug }))
  }
  return paths
}

export function guideListingSeo(query: GuideQuery, { guides, indexable }: GuideList) {
  const { category, tag, cursor } = query
  const categoryName = category && guides.find((guide) => guide.categorySlug === category)?.category
  const tagName =
    tag && guides.flatMap((guide) => guide.tagTerms).find((term) => term.slug === tag)?.name
  const filterName = [categoryName, tagName].filter(Boolean).join(' · ')
  const path = guideListingPath(query)
  let canonical = path
  if (!cursor && tag && (category || !topics.has(tag))) {
    const parent = guides[0]?.categorySlug
    const sameCategory =
      parent && guides.every((guide) => guide.category && guide.categorySlug === parent)
    canonical = guideListingPath({ category: category || (sameCategory ? parent : undefined) })
  }
  const intro =
    category && !tag ? categories.get(category) : tag && !category ? topics.get(tag) : undefined
  const description =
    intro ||
    (filterName
      ? `Explore CasePacket guides on ${filterName} with worked examples and checks for advocates preparing court documents.`
      : 'Prepare a paper book, check scanned annexures or compare court bundle software. Follow worked examples and checklists for Indian legal practice.')
  return {
    filterName,
    indexable: indexable && guides.length > 0,
    breadcrumbName: filterName || 'Guides',
    parentBreadcrumb: filterName ? { name: 'Guides', path: '/guides/' } : undefined,
    path,
    canonical,
    title: filterName
      ? `${filterName} guides for advocates | CasePacket`
      : 'Court Bundle and Legal PDF Guides for Advocates | CasePacket',
    description,
  }
}
