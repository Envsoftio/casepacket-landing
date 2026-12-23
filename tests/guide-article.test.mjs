import assert from 'node:assert/strict'
import test from 'node:test'
import { guideArticleParts } from '../app/utils/guideArticle.ts'

const first = '<p><img src="/guides-media/image.webp" alt=""></p>'
const next = '<h2 id="next">Next</h2><p><img src="/brand/logo.svg" alt=""></p>'
const html = first + next

test('article media URLs resolve after splitting at the published heading offset', () => {
  const banner = { position: first.length, href: '/legal-document-ocr/' }
  const parts = guideArticleParts({ html, banner }, 'https://example.org')
  assert.equal(parts.before, first.replace('/guides-media/', 'https://example.org/guides-media/'))
  assert.equal(parts.banner, banner)
  assert.equal(parts.after, next)
  const local = guideArticleParts({ html, banner })
  assert.equal(local.before + local.after, html)
})

test('missing or invalid inserts leave all the article HTML intact', () => {
  for (const banner of [
    undefined,
    { position: first.length - 1, href: '/legal-document-ocr/' },
    { position: first.length, href: '//example.org/' },
  ]) {
    assert.deepEqual(guideArticleParts({ html, banner }), { before: html })
  }
})

test('inline editorial banners can sit between paragraphs without a heading', () => {
  const banner = { position: first.length, href: '/legal-document-ocr/', inline: true }
  const after = '<p>Continue reading</p>'
  assert.deepEqual(guideArticleParts({ html: first + after, banner }), { before: first, banner, after })
})
