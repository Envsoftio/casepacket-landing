import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'
import * as h3 from 'h3'
import { applicationRoute } from '../server/utils/application-error.ts'
import { verifyDesktopUpdates } from '../scripts/verify-updates.mjs'
import { openReleaseAsset } from '../server/utils/desktop-releases.ts'
import {
  getDesktopUpdateAsset,
  getDesktopUpdateManifest,
} from '../server/utils/desktop-update-releases.ts'

const upstream = 'https://api.github.com/repos/Envsoftio/advocate_app'
const cdn = 'https://release-assets.githubusercontent.com/synthetic?token=short-lived'
const portal = 'https://casepacket.legal'
const packages = {
  'darwin-aarch64': 'macOS-arm64.app.tar.gz',
  'darwin-x86_64': 'macOS-x64.app.tar.gz',
  'windows-x86_64': 'Windows-x64.exe',
  'linux-x86_64': 'Linux-x64.AppImage',
  'linux-x86_64-deb': 'Linux-x64.deb',
}

function release(
  tag,
  brand = 'CasePacket',
  platforms = Object.keys(packages).filter((platform) => platform !== 'linux-x86_64-deb'),
) {
  const version = tag.slice(1).split('-')[0]
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    assets: [
      { id: 1, size: 50, name: 'latest.json' },
      ...platforms.map((platform, i) => ({
        id: i + 2,
        size: 50,
        name: `${brand}-${version}-${packages[platform]}`,
      })),
    ],
  }
}

test('Plain-version releases remain on the update channel identified by release metadata', async (t) => {
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  const platform = 'windows-x86_64'
  const tag = 'v1.2.3'
  const selfSigned = {
    ...release(tag, 'CasePacket', [platform]),
    body: '<!-- casepacket-release-channel:self-signed -->',
  }
  let active = selfSigned
  t.mock.method(globalThis, 'fetch', async (input) => {
    const path = String(input).slice(upstream.length)
    if (path === '/contents/latest-windows-x86_64.json?ref=main') {
      return Response.json({
        encoding: 'base64',
        content: Buffer.from(JSON.stringify({ version: '1.2.3' })).toString('base64'),
      })
    }
    if (path === `/releases/tags/${tag}` || path === '/releases/latest')
      return Response.json(active)
    if (path === '/releases/assets/1') {
      return Response.json({
        version: '1.2.3',
        platforms: { [platform]: { signature: 'fixture' } },
      })
    }
    assert.fail(`Unexpected GitHub API request: ${path}`)
  })
  const manifest = await getDesktopUpdateManifest('unsigned', portal, platform)
  assert.equal(manifest.version, '1.2.3')
  assert.match(manifest.platforms[platform].url, /\/unsigned\/v1\.2\.3\/windows-x86_64$/)
  assert.equal((await getDesktopUpdateAsset('unsigned', tag, platform)).id, 2)
  assert.equal(await getDesktopUpdateManifest('stable', portal), null)
  active = { ...active, body: 'Publisher-signed release' }
  assert.equal(await getDesktopUpdateManifest('unsigned', portal, platform), null)
})

test('Apple Silicon uses its unsigned pointer with the same metadata and legacy fallback', async (t) => {
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  const shared = release('v1.2.3-unsigned.55', 'CasePacket', ['darwin-aarch64', 'windows-x86_64'])
  const targeted = release('v1.2.3-unsigned.56', 'CasePacket', ['darwin-aarch64'])
  targeted.assets[0].id = 10
  const pointer = (tag) =>
    Response.json({
      encoding: 'base64',
      content: Buffer.from(JSON.stringify({ version: tag.slice(1) })).toString('base64'),
    })
  const manifest = (tag, platforms) =>
    Response.json({
      version: tag.slice(1),
      platforms: Object.fromEntries(
        platforms.map((platform) => [platform, { signature: 'fixture' }]),
      ),
    })
  let applePointer = 'active'
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(input)
    const path = url.href.slice(upstream.length)
    assert.ok(url.href.startsWith(upstream))
    if (path === '/contents/latest-darwin-aarch64.json?ref=main') {
      if (applePointer === 'active') return pointer(targeted.tag_name)
      if (applePointer === 'malformed') return Response.json({ encoding: 'base64', content: '!' })
      return new Response(null, { status: 404 })
    }
    if (path === '/contents/latest.json?ref=main') return pointer(shared.tag_name)
    if (path === '/releases?per_page=1') return Response.json([])
    if (path === '/releases/tags/' + shared.tag_name) return Response.json(shared)
    if (path === '/releases/tags/' + targeted.tag_name) return Response.json(targeted)
    if (path === '/releases/assets/1')
      return manifest(shared.tag_name, ['darwin-aarch64', 'windows-x86_64'])
    if (path === '/releases/assets/10') return manifest(targeted.tag_name, ['darwin-aarch64'])
    assert.fail('Unexpected GitHub API request')
  })
  const arm = await getDesktopUpdateManifest('unsigned', portal, 'darwin-aarch64')
  assert.equal(
    JSON.stringify(arm),
    '{"version":"1.2.3-unsigned.56","platforms":{"darwin-aarch64":{"signature":"fixture","url":"https://casepacket.legal/api/desktop/updates/unsigned/v1.2.3-unsigned.56/darwin-aarch64"}}}',
  )
  const legacy = await getDesktopUpdateManifest('unsigned', portal)
  assert.equal(
    JSON.stringify(legacy),
    '{"version":"1.2.3-unsigned.55","platforms":{"darwin-aarch64":{"signature":"fixture","url":"https://casepacket.legal/api/desktop/updates/unsigned/v1.2.3-unsigned.55/darwin-aarch64"},"windows-x86_64":{"signature":"fixture","url":"https://casepacket.legal/api/desktop/updates/unsigned/v1.2.3-unsigned.55/windows-x86_64"}}}',
  )
  applePointer = 'missing'
  const fallback = await getDesktopUpdateManifest('unsigned', portal, 'darwin-aarch64')
  assert.equal(
    JSON.stringify(fallback),
    '{"version":"1.2.3-unsigned.55","platforms":{"darwin-aarch64":{"signature":"fixture","url":"https://casepacket.legal/api/desktop/updates/unsigned/v1.2.3-unsigned.55/darwin-aarch64"}}}',
  )
  applePointer = 'malformed'
  await assert.rejects(getDesktopUpdateManifest('unsigned', portal, 'darwin-aarch64'), {
    code: 'DEPENDENCY_UNAVAILABLE',
    reason: 'release_feed_invalid',
  })
})

for (const platform of ['windows-x86_64', 'linux-x86_64', 'linux-x86_64-deb']) {
  test(`${platform} unsigned routes serve their platform release and require sign-in`, (t) =>
    checkPlatformUpdateRoutes(t, platform))
}

async function checkPlatformUpdateRoutes(t, platform) {
  const tag = 'v1.2.3-unsigned.57'
  const githubRelease = release(tag, 'CasePacket', [platform])
  githubRelease.assets.push({ id: 3, size: 50, name: githubRelease.assets[1].name + '.sig' })
  const signature = `fixture-${platform}-signature`
  const upstreamPaths = []
  let platformPointer = true
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const path = input.slice(upstream.length)
    upstreamPaths.push(path)
    assert.ok(input.startsWith(upstream))
    assert.equal(options.headers.Authorization, 'Bearer fixture-token')
    if (path === `/contents/latest-${platform}.json?ref=main`)
      return platformPointer ? pointer(tag) : new Response(null, { status: 404 })
    if (path === '/contents/latest.json?ref=main') return pointer('v1.2.3-unsigned.55')
    if (path === '/releases?per_page=1') return Response.json([])
    if (path === '/releases/tags/' + tag) return Response.json(githubRelease)
    if (path === '/releases/assets/1')
      return Response.json({ version: tag.slice(1), platforms: { [platform]: { signature } } })
    if (path === '/releases/assets/2') {
      assert.equal(options.redirect, 'manual')
      return Response.redirect(cdn)
    }
    assert.fail('Unexpected GitHub API request')
  })
  function pointer(releaseTag) {
    return Response.json({
      encoding: 'base64',
      content: Buffer.from(JSON.stringify({ version: releaseTag.slice(1) })).toString('base64'),
    })
  }

  // Supply Nitro's runtime imports and a fixture OAuth userinfo endpoint.
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '../../lib/auth')
        return {
          shortCircuit: true,
          url: 'data:text/javascript,export const auth = { api: { oauth2UserInfo: async () => ({email_verified: true, casepacket_accounts: [{}]}) } }',
        }
      return nextResolve(
        specifier.startsWith('.') && !specifier.endsWith('.ts') ? specifier + '.ts' : specifier,
        context,
      )
    },
  })
  t.after(() => hooks.deregister())
  for (const name of [
    'defineEventHandler',
    'getHeader',
    'getQuery',
    'getRouterParam',
    'sendNoContent',
    'sendRedirect',
    'setHeader',
    'setResponseStatus',
  ]) {
    Object.defineProperty(globalThis, name, { value: h3[name], writable: true, configurable: true })
    t.after(() => delete globalThis[name])
  }
  const previousOrigin = process.env.BETTER_AUTH_URL
  process.env.BETTER_AUTH_URL = portal
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => {
    if (previousOrigin === undefined) delete process.env.BETTER_AUTH_URL
    else process.env.BETTER_AUTH_URL = previousOrigin
    delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
  })
  const { default: metadataRoute } = await import('../server/api/desktop/updates/[channel].get.ts')
  const { default: downloadRoute } =
    await import('../server/api/desktop/updates/[channel]/[tag]/[platform].get.ts')
  const app = h3.createApp()
  const router = h3
    .createRouter()
    .get('/api/desktop/updates/:channel/:tag/:platform', downloadRoute)
    .get('/api/desktop/updates/:channel', metadataRoute)
  app.use(router.handler)
  const request = h3.toWebHandler(app)
  const base = `${portal}/api/desktop/updates/unsigned`
  const query = `${base}?platform=${platform}`
  const url = `${base}/${tag}/${platform}`
  const headers = { authorization: 'Bearer fixture-access-token' }

  t.mock.method(console, 'warn', () => {})
  const signedOut = await request(new Request(query))
  assert.equal(signedOut.status, 401)
  assert.equal(
    signedOut.headers.get('X-CasePacket-Update-Linux-AppImage'),
    platform === 'linux-x86_64' ? '1' : null,
  )
  assert.equal(
    signedOut.headers.get('X-CasePacket-Update-Linux-Deb'),
    platform === 'linux-x86_64-deb' ? '1' : null,
  )
  const manifest = await request(new Request(query, { headers }))
  assert.equal(manifest.status, 200)
  assert.equal(manifest.headers.get('X-CasePacket-Update-Protocol'), '2')
  assert.deepEqual(await manifest.json(), {
    version: tag.slice(1),
    platforms: { [platform]: { signature, url } },
  })
  assert.equal((await request(new Request(url))).status, 401)
  const download = await request(new Request(url, { headers }))
  assert.equal(download.status, 302)
  assert.equal(download.headers.get('location'), cdn)
  assert.equal(download.headers.get('cache-control'), 'private, no-store')

  platformPointer = false
  const missing = await request(new Request(query, { headers }))
  assert.equal(missing.status, 204)
  assert.equal(missing.headers.get('X-CasePacket-Update-Protocol'), '2')
  assert.equal(await missing.text(), '')
  assert.ok(!upstreamPaths.includes('/contents/latest.json?ref=main'))
}

test('An existing AppImage feed can list an installer-only Debian package without serving it as an update', async (t) => {
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  const tag = 'v1.2.3-unsigned.57'
  const image = 'linux-x86_64'
  const deb = 'linux-x86_64-deb'
  const published = release(tag, 'CasePacket', [image, deb])
  t.mock.method(globalThis, 'fetch', async (input) => {
    const path = String(input).slice(upstream.length)
    if (path === `/contents/latest-${image}.json?ref=main`)
      return Response.json({
        encoding: 'base64',
        content: Buffer.from(JSON.stringify({ version: tag.slice(1) })).toString('base64'),
      })
    if (path === `/contents/latest-${deb}.json?ref=main`) return new Response(null, { status: 404 })
    if (path === '/releases?per_page=1') return Response.json([])
    if (path === `/releases/tags/${tag}`) return Response.json(published)
    if (path === '/releases/assets/1')
      return Response.json({
        version: tag.slice(1),
        platforms: { [image]: { signature: 'fixture' } },
      })
    assert.fail(`Unexpected GitHub API request: ${path}`)
  })
  const manifest = await getDesktopUpdateManifest('unsigned', portal, image)
  assert.deepEqual(Object.keys(manifest.platforms), [image])
  assert.equal(await getDesktopUpdateManifest('unsigned', portal, deb), null)
  await assert.rejects(getDesktopUpdateAsset('unsigned', tag, deb), { code: 'NOT_FOUND' })
})

test('private manifest keeps exact release signatures and delivers through authenticated portal routes', async (t) => {
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  for (const [channel, tag, platforms] of [
    ['stable', 'v1.2.3', Object.keys(packages)],
    ['unsigned', 'v1.2.3-unsigned.55', ['darwin-aarch64', 'windows-x86_64']],
  ]) {
    await t.test(channel, async (t) => {
      const githubRelease = release(tag, 'CasePacket', platforms)
      if (platforms.includes('linux-x86_64-deb'))
        githubRelease.assets.push({ id: 20, size: 70, name: 'CasePacket-1.2.3-Linux-x64.deb.sig' })
      const version = tag.slice(1)
      const manifest = {
        version,
        platforms: Object.fromEntries(
          platforms.map((platform) => [
            platform,
            { url: 'https://github.com/private', signature: `signature-${platform}` },
          ]),
        ),
      }
      const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (url === cdn) {
          assert.equal(new Headers(options.headers).has('authorization'), false)
          return Response.json(manifest)
        }
        assert.ok(url.startsWith(upstream))
        assert.equal(options.headers.Authorization, 'Bearer fixture-token')
        assert.equal(options.redirect, 'manual')
        if (url.includes('/contents/latest-windows-x86_64.json'))
          return new Response(null, { status: 404 })
        if (url.endsWith('/releases?per_page=1')) return Response.json([])
        if (url.includes('/contents/')) {
          return Response.json({
            encoding: 'base64',
            content: Buffer.from(JSON.stringify({ version })).toString('base64'),
          })
        }
        if (url.endsWith('/releases/latest') || url.endsWith('/releases/tags/' + tag))
          return Response.json(githubRelease)
        assert.equal(options.headers.Accept, 'application/octet-stream')
        if (url.endsWith('/releases/assets/1')) return Response.redirect(cdn)
        if (url.endsWith('/releases/assets/2')) return new Response('installer bytes')
        assert.fail('Unexpected GitHub API request')
      })
      const result = await getDesktopUpdateManifest(channel, portal)
      assert.equal(result.version, version)
      assert.deepEqual(Object.keys(result.platforms), platforms)
      for (const platform of platforms) {
        assert.deepEqual(result.platforms[platform], {
          signature: `signature-${platform}`,
          url: `${portal}/api/desktop/updates/${channel}/${tag}/${platform}`,
        })
      }
      const targeted = await getDesktopUpdateManifest(channel, portal, 'darwin-aarch64')
      assert.deepEqual(targeted, {
        version,
        platforms: { 'darwin-aarch64': result.platforms['darwin-aarch64'] },
      })
      assert.equal(
        request.mock.calls.some(({ arguments: [url] }) => url.includes('/contents/')),
        channel === 'unsigned',
      )
      const asset = await getDesktopUpdateAsset(channel, tag, 'darwin-aarch64')
      assert.equal(asset.name, `CasePacket-1.2.3-${packages['darwin-aarch64']}`)
      const download = await openReleaseAsset(asset)
      assert.equal(await download.response.text(), 'installer bytes')
      await assert.rejects(getDesktopUpdateAsset(channel, '../main', 'darwin-aarch64'))
      if (channel === 'unsigned') {
        await assert.rejects(getDesktopUpdateAsset(channel, tag, 'darwin-x86_64'), {
          code: 'NOT_FOUND',
        })
        manifest.platforms['darwin-x86_64'] = { signature: 'signature-without-package' }
        await assert.rejects(getDesktopUpdateManifest(channel, portal), {
          code: 'DEPENDENCY_UNAVAILABLE',
          reason: 'release_feed_invalid',
        })
        delete manifest.platforms['darwin-x86_64']
        delete manifest.platforms['windows-x86_64']
        githubRelease.assets.pop()
        const appleSiliconOnly = await getDesktopUpdateManifest(channel, portal)
        assert.deepEqual(Object.keys(appleSiliconOnly.platforms), ['darwin-aarch64'])
        assert.deepEqual(
          await getDesktopUpdateManifest(channel, portal, 'darwin-aarch64'),
          appleSiliconOnly,
        )
        assert.equal(await getDesktopUpdateManifest(channel, portal, 'windows-x86_64'), null)
        assert.equal(await getDesktopUpdateManifest(channel, portal, 'darwin-x86_64'), null)
        await assert.rejects(getDesktopUpdateAsset(channel, tag, 'windows-x86_64'), {
          code: 'NOT_FOUND',
        })
        delete manifest.platforms['darwin-aarch64']
        await assert.rejects(getDesktopUpdateManifest(channel, portal), {
          code: 'DEPENDENCY_UNAVAILABLE',
          reason: 'release_feed_invalid',
        })
      }
    })
  }
})

test('release assets reject untrusted redirects and require a server credential', async (t) => {
  const asset = { id: 2, name: 'CasePacket-1.2.3-macOS-arm64.dmg', size: 80 }
  delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.redirect('https://release-assets.githubusercontent.com.evil.example/asset'),
  )
  await assert.rejects(openReleaseAsset(asset), {
    code: 'DEPENDENCY_UNAVAILABLE',
    reason: 'release_token_missing',
  })
  assert.equal(request.mock.callCount(), 0)
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  await assert.rejects(openReleaseAsset(asset), {
    code: 'DEPENDENCY_UNAVAILABLE',
    reason: 'release_feed_invalid',
  })
  assert.equal(request.mock.callCount(), 1)
})

test('a missing feed reports no update only when the server can read the repository', async (t) => {
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  let canRead = true
  t.mock.method(globalThis, 'fetch', async (url) =>
    canRead && url === upstream + '/releases?per_page=1'
      ? Response.json([])
      : new Response(null, { status: 404 }),
  )
  assert.equal(await getDesktopUpdateManifest('stable', portal), null)
  canRead = false
  await assert.rejects(getDesktopUpdateManifest('stable', portal), {
    code: 'DEPENDENCY_UNAVAILABLE',
    reason: 'release_repo_inaccessible',
  })
})

test('an old release provides no CasePacket update', async (t) => {
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  const legacy = release('v1.2.3', 'MatterDraft-Studio')
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(legacy))
  assert.equal(await getDesktopUpdateManifest('stable', portal), null)
  assert.equal(request.mock.callCount(), 1)
})

for (const [scenario, reason, fetch] of [
  [
    'missing token',
    'release_token_missing',
    async () => assert.fail('Unexpected GitHub API request'),
  ],
  ['rejected token', 'release_token_rejected', async () => new Response(null, { status: 401 })],
  [
    'forbidden repository',
    'release_repo_inaccessible',
    async () => new Response(null, { status: 403 }),
  ],
  ['server error', 'github_unavailable', async () => new Response(null, { status: 502 })],
  [
    'network failure',
    'github_unavailable',
    async () => {
      throw new TypeError('fixture-token')
    },
  ],
  [
    'timeout',
    'github_unavailable',
    async () => {
      throw new DOMException('fixture', 'TimeoutError')
    },
  ],
  ['malformed JSON', 'release_feed_invalid', async () => new Response('{')],
  [
    'missing manifest asset',
    'release_feed_invalid',
    async () => {
      const candidate = release('v1.2.3')
      candidate.assets.shift()
      return Response.json(candidate)
    },
  ],
]) {
  test(`${scenario} is logged with its reason and preserves the 503 response`, async (t) => {
    t.mock.method(globalThis, 'fetch', fetch)
    t.mock.method(console, 'error', () => {})
    const previousToken = process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
    if (reason === 'release_token_missing') delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
    else process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
    t.after(() => {
      if (previousToken === undefined) delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
      else process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = previousToken
    })
    globalThis.defineEventHandler = (handler) => handler
    globalThis.setHeader = (event, key, value) => {
      event.headers[key] = value
    }
    globalThis.setResponseStatus = (event, status) => {
      event.status = status
    }
    const route = applicationRoute('/api/desktop/updates/[channel]', () =>
      getDesktopUpdateManifest('stable', portal, 'darwin-aarch64'),
    )
    const event = { headers: {} }
    const response = await route(event)
    assert.equal(event.status, 503)
    assert.equal(event.headers['Cache-Control'], 'private, no-store')
    assert.deepEqual(response, {
      error: {
        code: 'DEPENDENCY_UNAVAILABLE',
        message: 'This service is temporarily unavailable. Try again shortly.',
        requestId: event.headers['X-Request-Id'],
        retryable: true,
      },
    })
    const [[log]] = console.error.mock.calls.map((call) => call.arguments)
    assert.equal(JSON.parse(log).reason, reason)
    assert.doesNotMatch(log, /fixture-token/)
  })
}

test('the update verifier prints a version and no update for readable channels', async (t) => {
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN)
  const log = t.mock.method(console, 'log', () => {})
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/releases/latest'))
      return Response.json(release('v1.2.3', 'CasePacket', ['darwin-aarch64']))
    if (url.endsWith('/releases/assets/1'))
      return Response.json({
        version: '1.2.3',
        platforms: { 'darwin-aarch64': { signature: 'fixture' } },
      })
    if (url.endsWith('/releases?per_page=1')) return Response.json([])
    assert.match(url, /\/contents\//)
    return new Response(null, { status: 404 })
  })
  assert.equal(await verifyDesktopUpdates(), true)
  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments),
    [['unsigned: no update'], ['stable: 1.2.3']],
  )
})

test('the update verifier CLI exits non-zero and prints a safe fix for each failed channel', () => {
  const mock = 'globalThis.fetch = async () => new Response(null, { status: 404 })'
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          '--import',
          `data:text/javascript,${encodeURIComponent(mock)}`,
          'scripts/verify-updates.mjs',
        ],
        {
          cwd: new URL('../', import.meta.url),
          env: { ...process.env, CASEPACKET_RELEASES_GITHUB_TOKEN: 'fixture-token' },
          encoding: 'utf8',
          stdio: 'pipe',
        },
      ),
    (error) => {
      assert.equal(error.status, 1)
      assert.equal(error.stdout, '')
      const fix =
        'release_repo_inaccessible. The token cannot read Envsoftio/advocate_app. Give it Contents: Read-only on that repository.'
      assert.equal(error.stderr, `unsigned: ${fix}\nstable: ${fix}\n`)
      return true
    },
  )
})
