import assert from 'node:assert/strict'
import test from 'node:test'
import { acquisitionSource, signupAttribution } from '../shared/acquisition.ts'
import { sampleTracker } from '../app/utils/public-events.ts'

test('campaign source requires matching placement, source and medium', () => {
  const link = new URL(
    'https://casepacket.legal/?utm_campaign=cp_15&utm_content=cp_15_linkedin&utm_source=linkedin&utm_medium=social',
  )
  assert.equal(acquisitionSource(link, ''), 'cp_15_linkedin')
  link.searchParams.set('utm_content', 'cp_15_linkedin_h2')
  assert.equal(acquisitionSource(link, ''), 'cp_15_linkedin_h2')
  link.searchParams.set('utm_campaign', 'cp_16')
  assert.equal(acquisitionSource(link, ''), undefined)
  link.searchParams.set('utm_campaign', 'cp_bundle01')
  link.searchParams.set('utm_content', 'li_doc_a')
  assert.equal(acquisitionSource(link, ''), 'li_doc_a')
  link.searchParams.set('utm_source', 'instagram')
  assert.equal(acquisitionSource(link, ''), undefined)
  link.search = ''
  assert.equal(acquisitionSource(link, 'https://chatgpt.com/c/example'), 'ai')
  assert.equal(acquisitionSource(link, 'https://www.google.co.in/search?q=private'), 'search')
  assert.equal(acquisitionSource(link, 'https://fakegoogle.com/path'), 'referral')
  assert.equal(acquisitionSource(link, link.href), undefined)
  assert.equal(acquisitionSource(link, ''), 'direct')
})

test('only bounded campaign codes, page categories and CTA positions survive signup', () => {
  assert.deepEqual(
    signupAttribution({
      signupSource: 'user@example.test',
      signupEntry: '/invite/secret',
      signupCta: 'free text',
    }),
    { signupSource: undefined, signupEntry: undefined, signupCta: undefined },
  )
  const valid = { signupSource: 'cp_123_youtube', signupEntry: 'guide', signupCta: 'guide_banner' }
  assert.deepEqual(signupAttribution(valid), valid)
})

test('a demo reports once per mount, no sample inputs, and tolerates blocked tags', (t) => {
  const calls = []
  globalThis.window = { gtag: (...args) => calls.push(args) }
  t.after(() => delete globalThis.window)
  const completed = sampleTracker('ocr')
  completed('private input')
  completed()
  assert.deepEqual(calls, [['event', 'sample_changed', { feature_name: 'ocr' }]])
  sampleTracker('ocr')()
  assert.equal(calls.length, 2)
  globalThis.window = {}
  sampleTracker('volumes')()
  assert.equal(calls.length, 2)
})
