import assert from 'node:assert/strict'
import test from 'node:test'
import {
  guideCollectionPaths,
  guideListingPath,
  guideListingSeo,
  parseGuideQuery,
} from '../shared/guide-listings.ts'
import { guideSitemapPaths } from '../server/utils/guide-discovery.ts'
import { guideSummary, isDiscoverableGuide } from '../server/utils/seoblog.ts'

const site = 'https://casepacket.legal'
const connection = { baseUrl: 'https://blog.example', apiKey: 'test' }
const post = {
  slug: 'supreme-court-efiling-pdf-requirements',
  title: 'Supreme Court e-filing PDF requirements',
  taxonomy: {
    primaryCategory: { slug: 'court-filing', name: 'Court filing' },
    tags: [
      { slug: 'pdf-a', name: 'PDF/A' },
      { slug: 'legal-document-ocr', name: 'Legal document OCR' },
    ],
  },
}
const guide = guideSummary(post)
const list = { guides: [guide], connected: true, indexable: true }
const filing = '/guides/?category=court-filing'
const ocr = '/guides/?tag=legal-document-ocr'

test('published categories and curated topics keep their URLs and have distinct metadata', () => {
  const pages = [
    {},
    { category: 'court-filing', utm_source: 'test' },
    { tag: 'legal-document-ocr' },
  ].map((query) => guideListingSeo(parseGuideQuery(query), list))
  assert.deepEqual(
    pages.map((page) => page.canonical),
    ['/guides/', filing, ocr],
  )
  assert.deepEqual(guideCollectionPaths(guide), [filing, ocr])
  for (const page of pages) {
    assert.equal(page.path, page.canonical)
    assert.equal(page.indexable, true)
  }
  assert.equal(pages[1].breadcrumbName, 'Court filing')
  assert.deepEqual(pages[1].parentBreadcrumb, { name: 'Guides', path: '/guides/' })
  assert.equal(new Set(pages.map(({ title }) => title)).size, 3)
  assert.equal(new Set(pages.map(({ description }) => description)).size, 3)
  assert.equal(pages[1].filterName, 'Court filing')
  assert.match(pages[1].description, /Supreme Court/)
})

test('empty listings and collections with no discoverable articles remain excluded', () => {
  assert.equal(guideListingSeo({}, { ...list, guides: [] }).indexable, false)
  assert.equal(
    guideListingSeo({ category: 'court-filing' }, { ...list, indexable: false }).indexable,
    false,
  )
})

test('navigation filters use the closest collection while later pages keep their cursor', () => {
  const topic = guideListingSeo({ tag: 'pdf-a' }, list)
  assert.equal(topic.indexable, true)
  assert.equal(topic.filterName, 'PDF/A')
  assert.equal(topic.canonical, filing)
  assert.equal(
    guideListingSeo(
      { tag: 'pdf-a' },
      { ...list, guides: [guide, { ...guide, categorySlug: 'other' }] },
    ).canonical,
    '/guides/',
  )
  const query = { tag: 'legal-document-ocr', category: 'court-filing' }
  assert.equal(guideListingSeo(query, list).canonical, filing)
  const next = { ...query, cursor: 'next_page-2' }
  const url = filing + '&tag=legal-document-ocr&cursor=next_page-2'
  assert.equal(guideListingPath(parseGuideQuery(next)), url)
  assert.equal(guideListingSeo(next, list).indexable, true)
  assert.equal(guideListingSeo(next, list).canonical, url)
})

test('malformed and repeated filters cannot silently render a copy of the guide index', () => {
  for (const query of [
    { category: ['court-filing', 'other'] },
    { tag: ['pdf-a'] },
    { tag: null },
    { category: '' },
    { tag: 'a&b' },
    { cursor: '../bad' },
    { cursor: 'x'.repeat(513) },
  ])
    assert.equal(parseGuideQuery(query), null)
  assert.equal(guideListingPath(parseGuideQuery({ utm_source: 'email' })), '/guides/')
})

function mockBlog(t, manifest, pages) {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { pathname, searchParams } = new URL(url)
    const meta = { projectId: 'project' }
    if (pathname === '/content/v1/discovery-manifest')
      return Response.json({ data: { urls: manifest }, meta })
    if (!pages) return new Response(null, { status: 503 })
    const page = Number(searchParams.get('cursor') || 0)
    if (pages[page + 1]) meta.nextCursor = String(page + 1)
    return Response.json({ data: pages[page], meta })
  })
}

const entry = (slug) => ({
  canonicalUrl: site + '/guides/' + slug + '/',
  lastModified: '2026-12-20 16:31:06',
})

test('sitemap lists only collections backed by a local, indexable article in the manifest', async (t) => {
  const excluded = [
    { index: false },
    { robots: 'noindex, follow' },
    { robots: 'NONE' },
    { canonicalUrl: 'https://other.example/guides/elsewhere/' },
  ].map((seo, i) => ({ ...post, slug: 'excluded-' + i, seo }))
  for (const item of excluded) assert.equal(isDiscoverableGuide(item, site), false)
  const manifest = [
    entry(post.slug),
    entry(post.slug),
    ...excluded.map(({ slug }) => entry(slug)),
    { canonicalUrl: site + '/guides/?category=unpublished' },
    { canonicalUrl: 'https://other.example/guides/elsewhere/' },
  ]
  const unlisted = {
    ...post,
    slug: 'unlisted',
    taxonomy: { primaryCategory: { name: 'Other', slug: 'other' } },
  }
  mockBlog(t, manifest, [[unlisted, ...excluded], [post]])
  const paths = await guideSitemapPaths(connection, site)
  assert.deepEqual([...paths.keys()], ['/guides/' + post.slug + '/', '/guides/', filing, ocr])
  assert.equal(paths.get('/guides/' + post.slug + '/'), '2026-12-20T16:31:06Z')
})

test('a failed optional taxonomy request preserves the published article sitemap', async (t) => {
  mockBlog(t, [entry(post.slug)])
  const paths = await guideSitemapPaths(connection, site)
  assert.deepEqual([...paths.keys()], ['/guides/' + post.slug + '/', '/guides/'])
})
