import assert from 'node:assert/strict'
import test from 'node:test'
import {
  publicGuide,
  readGuideImage,
  guideListing,
  guideWithSuggestions,
  guideSummary,
  publishedGuide,
} from '../server/utils/seoblog.ts'

const slug = 'legal-document-ocr'
const connection = { baseUrl: 'https://blog.example', apiKey: 'test' }
const path = '/api/v1/projects/project/media/picture/file'
const url = path + '?filename=legal-document-ocr.webp'
const route = '/guides-media/legal-document-ocr/picture'

function post(src) {
  return {
    slug,
    title: 'Legal document OCR',
    media: { hero: { url: src } },
    seo: { openGraph: { image: src } },
    content: { html: `<figure><img src="${src}" alt="A scanned page"></figure>` },
  }
}

function guide(src) {
  return publicGuide(
    { projectId: 'project', post: post(src) },
    connection.baseUrl,
    'https://example.org',
  )
}

test('named guide images use the same path in article HTML, hero and social metadata', () => {
  const named = guide(url)
  const expected = route + '/legal-document-ocr.webp'
  assert.equal(named.html, '')
  assert.equal(named.image.altText, 'A scanned page')
  assert.equal(named.image.url, expected)
  assert.equal(named.seo.image, expected)
  assert.equal(guide(path).image.url, route)
  assert.equal(guide(path + '?variant=small').image.url, route + '?variant=small')
  assert.equal(guide(url + '&amp;variant=small').image.url, expected + '?variant=small')
  assert.equal(guide(path + '?filename=..%2Fprivate.webp').image.url, route)
  assert.equal(guide('https://other.example' + url).image, undefined)
})

test('only the published filename can resolve and the media request stays unchanged', async (t) => {
  const requested = []
  t.mock.method(globalThis, 'fetch', async (remote) => {
    if (remote === connection.baseUrl + '/content/v1/posts/' + slug) {
      return Response.json({ data: post(url), meta: { projectId: 'project' } })
    }
    requested.push(remote)
    return new Response('picture data', { headers: { 'content-type': 'image/webp' } })
  })
  const read = (filename) => readGuideImage(connection, slug, 'picture', '', filename)
  assert.equal(await read('other.webp'), null)
  assert.equal(await readGuideImage(connection, slug, 'other', '', 'legal-document-ocr.webp'), null)
  assert.equal(await (await read('legal-document-ocr.webp')).text(), 'picture data')
  assert.equal(await (await read()).text(), 'picture data')
  assert.equal(await read('other.webp'), null)
  assert.deepEqual(requested, [connection.baseUrl + path])
})

test('an inline cover supplies social and schema metadata without a duplicate hero', () => {
  const article = post(url)
  delete article.media
  delete article.seo
  article.content.html = `<figure><img alt="Ink &amp; paper" src="${url}"></figure><h2 id="check">Check <em>ink</em> &amp; paper</h2><h2>No anchor</h2>`
  const read = () =>
    publicGuide({ projectId: 'project', post: article }, connection.baseUrl, 'https://example.org')
  const result = read()
  assert.equal(result.image.url, route + '/legal-document-ocr.webp')
  assert.doesNotMatch(result.html, /<img/)
  assert.equal(result.seo.image, route + '/legal-document-ocr.webp')
  assert.equal(result.seo.imageAlt, 'Ink & paper')
  assert.deepEqual(result.tableOfContents, [{ id: 'check', level: 2, text: 'Check ink & paper' }])
  article.seo = { openGraph: { image: path } }
  assert.equal(read().seo.image, result.image.url)
  assert.equal(read().seo.imageAlt, 'Ink & paper')
})

test('related guide suggestions stay within the public catalog and respect editorial links', () => {
  const article = post(url)
  const candidate = (slug, seo) => ({ slug, title: 'OCR seals', seo })
  const posts = [
    article,
    candidate('ocr-a', { index: false }),
    candidate('ocr-b', { robots: 'noindex, follow' }),
    candidate('ocr-c', { canonicalUrl: 'https://elsewhere.example/' }),
    candidate('bad/slug'),
    { slug: 'costs', title: 'Filing costs' },
    candidate('ocr-d'),
    candidate('ocr-d'),
    candidate('ocr-e'),
  ]
  const read = (projectId) =>
    publicGuide(
      { projectId: 'project', post: article },
      connection.baseUrl,
      'https://example.org',
      { projectId, posts },
    ).related.map((g) => g.slug)
  assert.deepEqual(read('other'), [])
  assert.deepEqual(read('project'), ['ocr-d', 'ocr-e'])
  article.relatedArticles = [{ article: candidate('edited') }, { article }]
  assert.deepEqual(read('project'), ['edited', 'ocr-d'])
})

test('guide downloads contain the actual checklist or labelled reference rows and its source', () => {
  const article = post(url)
  const read = (html) => {
    article.content.html = html
    return publicGuide(
      { projectId: 'project', post: article },
      connection.baseUrl,
      'https://example.org',
    ).download
  }
  assert.equal(read('<h2>Overview</h2><ul><li>One</li><li>Two</li></ul>'), undefined)
  const checklist = read(
    '<h2 id="check">Export checklist</h2><ol><li>Test <b>names</b> &amp; dates</li><li>Compare <a href="/test">pages</a></li></ol>',
  )
  assert.equal(checklist.kind, 'checklist')
  assert.equal(
    checklist.text,
    'Legal document OCR\nhttps://example.org/guides/legal-document-ocr/\n\nExport checklist\n[ ] Test names & dates\n[ ] Compare pages',
  )
  const table = read(
    '<table><tr><th>Original</th><th>Test</th></tr><tr><td>Notice</td><td>Read reverse</td></tr></table>',
  )
  assert.equal(table.kind, 'reference')
  assert.ok(table.text.includes('Original – Notice\nTest – Read reverse'))
})

test('the listing, article, and social metadata share the named cover when the CMS hero lacks a filename', () => {
  const article = post(path)
  article.content.html = `<figure><img src="${url}" alt="Seal" loading="lazy"/><figcaption>Photo &amp; credit</figcaption></figure><p>Start here.</p><img src="${path}?variant=small">`
  article.publishedAt = '2026-12-17 20:39:59'
  const read = () =>
    publicGuide({ projectId: 'project', post: article }, connection.baseUrl, 'https://example.org')
  const result = read()
  assert.equal(result.publishedAt, '2026-12-17T20:39:59Z')
  assert.deepEqual(result.image, guideSummary(article, connection.baseUrl, 'project').image)
  assert.equal(result.image.url, route + '/legal-document-ocr.webp')
  assert.equal(result.seo.image, result.image.url)
  assert.equal(result.image.caption, 'Photo & credit')
  assert.equal(result.html, `<p>Start here.</p><img src="${route}?variant=small">`)
  article.media.hero.url = path + '?variant=small'
  assert.match(read().html, /^<figure>/)
  article.media.hero.url = path
  article.content.html = `<figure><img src="${url}"><figcaption><a href="/">Source</a></figcaption></figure>`
  assert.match(read().html, /<a href="\/">Source/)
})

test('renderer credits stay out of published covers while editorial captions and alt text remain', () => {
  const article = post(path)
  const credit = 'AI-generated image · Z-Image Turbo'
  article.media.hero.credit = credit
  const read = () =>
    publicGuide({ projectId: 'project', post: article }, connection.baseUrl, 'https://example.org')
  article.content.html = `<figure><img src="${url}" alt="Seal"><figcaption>${credit}</figcaption></figure><p>Body</p>`
  assert.equal(read().image.caption, undefined)
  assert.equal(read().image.altText, 'Seal')
  assert.equal(read().html, '<p>Body</p>')
  assert.equal(guideSummary(article, connection.baseUrl, 'project').image.caption, undefined)
  article.content.html = article.content.html.replace(credit, 'Court seal · ' + credit)
  assert.equal(read().image.caption, 'Court seal')
  article.content.html = '<p>Body</p>'
  assert.equal(read().image.caption, undefined)
  article.media.hero.credit = 'Photo by Riya'
  assert.equal(read().image.caption, 'Photo by Riya')
})

test('only successful public content is reused, with a short expiry and isolated CMS credentials', async (t) => {
  let calls = 0
  let now = 0
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (remote) => {
    calls++
    if (remote.endsWith('/missing')) return new Response(null, { status: 404 })
    const data = remote.includes('?limit=') ? [post(url)] : post(url)
    return Response.json({ data, meta: { projectId: 'project' } })
  })
  const source = { ...connection, apiKey: 'list-key' }
  await guideListing(source)
  await guideListing({ ...source })
  assert.equal((await guideWithSuggestions(source, slug)).publication.post.slug, slug)
  assert.equal(calls, 1)
  await guideListing(source, undefined, 'scanning')
  await guideListing(source, 'cursor')
  assert.equal(calls, 3)
  now = 31000
  await publishedGuide(source, slug)
  await publishedGuide({ ...source, apiKey: 'other' }, slug)
  assert.equal(calls, 5)
  assert.equal(await publishedGuide(source, 'missing'), null)
  assert.equal(await publishedGuide(source, 'missing'), null)
  assert.equal(calls, 7)
})

test('a stalled suggestions request does not hold up an article', async (t) => {
  t.mock.method(globalThis, 'fetch', async (remote) =>
    remote.includes('?limit=')
      ? new Promise(() => {})
      : Response.json({ data: post(path), meta: { projectId: 'project' } }),
  )
  const result = await guideWithSuggestions({ ...connection, apiKey: 'slow' }, slug)
  assert.equal(result.publication.post.slug, slug)
  assert.equal(result.related, undefined)
})

test('guide cards and details share readable categories and distinct valid tags', () => {
  const article = post(url)
  article.taxonomy = {
    primaryCategory: { slug: 'court-filing', name: 'Court filing' },
    tags: [
      { slug: 'pdf-a', name: 'PDF/A' },
      { slug: 'pdf-a' },
      { slug: 'bad/slug' },
      { slug: 'bookmarks' },
    ],
  }
  const card = guideSummary(article)
  const detail = publicGuide(
    { projectId: 'project', post: article },
    connection.baseUrl,
    'https://example.org',
  )
  assert.equal(card.category, 'Court filing')
  assert.equal(card.categorySlug, 'court-filing')
  assert.deepEqual(card.tagTerms, [
    { slug: 'pdf-a', name: 'PDF/A' },
    { slug: 'bookmarks', name: 'bookmarks' },
  ])
  assert.deepEqual(detail.tagTerms, card.tagTerms)
  assert.deepEqual(detail.tags, ['pdf-a', 'bookmarks'])
  article.taxonomy = { primaryCategory: { name: 'Old category' }, tags: null }
  assert.equal(guideSummary(article).categorySlug, undefined)
  assert.deepEqual(guideSummary(article).tagTerms, [])
})

test('category and tag filters reach the CMS without polluting the first page cache', async (t) => {
  const source = { ...connection, apiKey: 'category-filter' }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (remote) => {
    requests.push(Object.fromEntries(new URL(remote).searchParams))
    return Response.json({ data: [post(url)], meta: { projectId: 'project' } })
  })
  await guideListing(source)
  await guideListing(source, undefined, undefined, 'court-filing')
  await guideListing(source, 'page2', 'pdf-a', 'court-filing')
  await guideListing(source)
  assert.deepEqual(requests, [
    { limit: '12' },
    { limit: '12', category: 'court-filing' },
    { limit: '12', cursor: 'page2', tag: 'pdf-a', category: 'court-filing' },
  ])
})
