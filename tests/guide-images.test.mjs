import assert from 'node:assert/strict'
import test from 'node:test'
import { publicGuide, readGuideImage } from '../server/utils/seoblog.ts'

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
  assert.equal(named.html, `<figure><img src="${expected}" alt="A scanned page"></figure>`)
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
  assert.deepEqual(requested, [connection.baseUrl + path, connection.baseUrl + path])
})

test('an inline cover supplies social and schema metadata without a duplicate hero', () => {
  const article = post(url)
  delete article.media
  delete article.seo
  article.content.html = `<figure><img alt="Ink &amp; paper" src="${url}"></figure><h2 id="check">Check <em>ink</em> &amp; paper</h2><h2>No anchor</h2>`
  const read = () =>
    publicGuide({ projectId: 'project', post: article }, connection.baseUrl, 'https://example.org')
  const result = read()
  assert.equal(result.image, undefined)
  assert.equal(result.seo.image, route + '/legal-document-ocr.webp')
  assert.equal(result.seo.imageAlt, 'Ink & paper')
  assert.deepEqual(result.tableOfContents, [{ id: 'check', level: 2, text: 'Check ink & paper' }])
  article.seo = { openGraph: { image: path } }
  assert.equal(read().seo.image, route)
  assert.equal(read().seo.imageAlt, undefined)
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
