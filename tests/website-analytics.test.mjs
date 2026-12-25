import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { googleTag, renderPublicDocument } from '../scripts/document-policy.mjs'
import { generateContent } from '../scripts/generate-content.mjs'
import { PROJECT_ROOT, publicPages, resolveSiteConfig } from '../scripts/site-config.mjs'

const html = '<html><head><meta charset="utf-8"></head><body></body></html>'

test('only production public documents load the tag, including new entries in the inventory', () => {
  for (const env of [
    {},
    { CONTEXT: 'deploy-preview' },
    { CONTEXT: 'branch-deploy' },
    { CONTEXT: 'staging' },
    { CONTEXT: 'production', CASEPACKET_LOCAL_TRIAL_BUILD_DIR: '.nuxt-trial' },
    { CONTEXT: 'production' },
  ]) {
    const settings = resolveSiteConfig(env)
    const publicPagePaths = [...publicPages(settings).map(({ path }) => path), '/guides/']
    const config = { publicPagePaths, googleTagManagerId: settings.googleTagManagerId }
    const enabled = env.CONTEXT === 'production' && !env.CASEPACKET_LOCAL_TRIAL_BUILD_DIR
    for (const path of publicPagePaths) {
      const result = renderPublicDocument(html, path, config)
      const snippet = googleTag(settings.facts.googleTagManagerId)
      assert.equal(result.html.includes(snippet), enabled, `${JSON.stringify(env)}: ${path}`)
      assert.equal(result.policy.includes('www.googletagmanager.com'), enabled, path)
    }
    for (const path of [
      '/sign-in/',
      '/sign-up/',
      '/verify-email/',
      '/forgot-password/',
      '/reset-password/',
      '/consent/',
      '/invite/sample-code',
      '/a/sample-account/overview',
      '/portal/',
      '/internal/overview',
      '/missing/',
    ]) {
      assert.equal(renderPublicDocument(html, path, config), undefined, path)
    }
  }
})

test('public NuxtLinks to account routes use document navigation', async () => {
  const landing = join(PROJECT_ROOT, 'app/components/landing')
  for (const name of await readdir(landing)) {
    if (!name.endsWith('.vue')) continue
    const source = await readFile(join(landing, name), 'utf8')
    for (const [link] of source.matchAll(
      /<NuxtLink\b[^>]*\bto="\/(?:sign-in|sign-up|verify-email|forgot-password|reset-password|consent|invite|a|portal|internal)(?=[/?#"])[^>]*>/g,
    )) {
      assert.match(link, /\s+external(?:\s|>)/, `${name}: ${link}`)
    }
  }
})

test('website events use gtag, because the tag ignores plain dataLayer objects', async () => {
  const app = join(PROJECT_ROOT, 'app')
  let events = 0
  for (const name of await readdir(app, { recursive: true })) {
    if (!/\.(?:vue|ts)$/.test(name)) continue
    const source = await readFile(join(app, name), 'utf8')
    assert.doesNotMatch(source, /dataLayer\??\.push/, name)
    events += source.split("'start_trial_click'").length - 1
  }
  assert.ok(events, 'The trial button sends no event')
})

test('the checked-in privacy page matches the policy generator', async (t) => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'casepacket-policy-'))
  t.after(() => rm(projectRoot, { recursive: true, force: true }))
  await cp(join(PROJECT_ROOT, 'content'), join(projectRoot, 'content'), { recursive: true })
  await generateContent({ projectRoot, env: {} })
  const policy = 'app/data/legal/privacy.ts'
  assert.equal(
    (await readFile(join(PROJECT_ROOT, policy), 'utf8')).replace(/\r\n/g, '\n'),
    await readFile(join(projectRoot, policy), 'utf8'),
  )
})
