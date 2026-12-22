import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { separateTrial } from '../server/utils/guide-trial.ts'
import { publicGuide } from '../server/utils/seoblog.ts'
import { guideMarkdown } from '../server/utils/guide-discovery.ts'

const intro = '<h2 id="first">Checklist</h2><p>Check every page.</p>'
const rest =
  '<ul><li>First</li><li>Second</li></ul><h2 id="next">Next section</h2><p>Read the page.</p>'
const block =
  '<aside data-editorial-block="cta"><p><strong>Order &amp; reply</strong></p><p>CasePacket makes scans searchable. Check the date.</p><ul><li><p>Order</p></li><li>Notice</li><li>Reply</li></ul><p><a rel="noopener" href="/legal-document-ocr/">Scan &amp; search</a></p></aside>'
const entry = {
  title: 'Saved title',
  does: 'CasePacket makes scans searchable.',
  reader: 'Check dates.',
  papers: [],
  href: '/legal-document-ocr/',
  link: 'OCR',
  before: 'next',
}
const cover = '<figure><img src="/api/v1/projects/demo/media/pic/file" alt="Cover"></figure>'
const site = 'https://casepacket.legal'
function guide(html) {
  return publicGuide(
    {
      projectId: 'demo',
      post: { slug: 'example', title: 'Example', content: { html: cover + html } },
    },
    'https://cms.example',
    site,
  )
}
test('editor HTML is removed before the outline, download, reading time and discovery exports', () => {
  const original = guide(intro + rest)
  const result = guide(intro + block + rest)
  const { banner, ...clean } = result
  assert.deepEqual(clean, original)
  assert.equal(original.html, intro + rest)
  assert.ok(!('banner' in original))
  assert.equal(original.image.altText, 'Cover')
  assert.match(original.download.text, /First/)
  assert.equal(original.tableOfContents.length, 2)
  assert.equal(banner.position, intro.length)
  assert.equal(banner.title, 'Order & reply')
  assert.equal(banner.link, 'Scan & search')
  assert.deepEqual(banner.papers, ['Order', 'Notice', 'Reply'])
  for (const mode of ['#', '###'])
    assert.equal(guideMarkdown(original, site, mode), guideMarkdown(result, site, mode))
})
test('two or three papers are accepted, one or four are not', () => {
  for (const [count, shown] of [
    [1, false],
    [2, true],
    [3, true],
    [4, false],
  ]) {
    const papers = ['Order', 'Notice', 'Reply', 'Petition'].slice(0, count)
    const list = '<ul>' + papers.map((p) => `<li><p>${p}</p></li>`).join('') + '</ul>'
    const html = intro + block.replace(/<ul>.*<\/ul>/s, list) + rest
    assert.deepEqual(separateTrial(html, 'example', {}).banner?.papers, shown ? papers : undefined)
    const saved = separateTrial(intro + rest, 'example', { example: { ...entry, papers } })
    assert.deepEqual(saved.banner?.papers, shown ? papers : undefined)
  }
})
test('only the first matching block wins over the file', () => {
  const other = block.replace('/legal-document-ocr/', '/unknown/')
  const custom = block.replace('<strong>', '<em>').replace('</strong>', '</em>')
  const html = intro + other + custom + rest
  assert.deepEqual(guide(html).html, html)
  const result = separateTrial(intro + other + custom + block + block + rest, 'example', {
    example: entry,
  })
  assert.equal(result.banner.title, 'Order & reply')
  assert.equal(result.html, intro + other + custom + block + rest)
})
test('saved section or nearest eligible section, ignoring the first, product and questions', () => {
  const html = intro + '<h2 id="feature">Using CasePacket</h2>' + rest + '<h2>Questions</h2>'
  for (const before of ['next', 'missing']) {
    const result = separateTrial(html, 'example', { example: { ...entry, before } })
    assert.equal(result.banner.position, html.indexOf('<h2 id="next"'))
    assert.equal(result.banner.title, entry.title)
    assert.equal(result.html, html)
  }
})
test('broken entries, nesting and unbalanced markup cannot split the article', () => {
  for (const bad of [
    null,
    {},
    { ...entry, papers: [42] },
    { ...entry, href: 'javascript:foo' },
    { ...entry, does: 5 },
  ]) {
    assert.deepEqual(separateTrial(intro + rest, 'example', { example: bad }), {
      html: intro + rest,
    })
  }
  for (const html of [
    '<blockquote>' + rest + '</blockquote>',
    '<ul><li>' + block + '</li></ul>',
    '<table><tr><td>' + block + '</td></tr></table>',
    '<div>' + block,
    '<p>' + block + '</div>',
  ]) {
    assert.deepEqual(separateTrial(html, 'example', { example: entry }), { html })
  }
})

test('the HTML sent by the pipeline for the scanning guide keeps its exact section and cover', () => {
  const html = readFileSync(new URL('./fixtures/guide-trial.html', import.meta.url), 'utf8')
  const result = publicGuide(
    {
      projectId: 'demo',
      post: {
        slug: 'scanning-legal-documents-for-court-bundles',
        title: 'Scanning',
        content: { html },
      },
    },
    'https://cms.example',
    site,
  )
  assert.equal(result.banner.title, 'Blank-page filter discards a faint endorsement')
  assert.equal(result.banner.href, '/legal-document-ocr/')
  assert.deepEqual(result.banner.papers, [])
  assert.ok(
    result.html
      .slice(result.banner.position)
      .startsWith('<h2 id="section-prepare-the-pages-for-supreme-court-e-filing">'),
  )
  assert.ok(result.image.altText.includes('flatbed scanner'))
  assert.doesNotMatch(result.html, /<aside|<figure/)
  assert.doesNotMatch(
    guideMarkdown(result, site, '###'),
    /Blank-page filter discards a faint endorsement/,
  )
})
