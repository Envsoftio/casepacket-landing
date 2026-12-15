import assert from 'node:assert/strict'
import test from 'node:test'
import { detectDesktopOs, detectDesktopPlatform } from '../app/utils/detect-desktop-platform.ts'
import { verifyInstallerAvailability } from '../scripts/verify-installers.mjs'

const platforms = [
  'macOS-arm64.dmg',
  'macOS-x64.dmg',
  'Windows-x64.exe',
  'Linux-x64.deb',
  'Linux-x64.AppImage',
]

function release(run, prerelease, brand = 'CasePacket') {
  const tag = `v0.1.1-unsigned.${run}`
  const assets = platforms.map((platform, index) => {
    const suffix = prerelease ? platform.replace('.', '-unsigned.') : platform
    const name = `${brand}-0.1.1-${suffix}`
    return { name, size: 100, id: run * 10 + index }
  })
  return { tag_name: tag, draft: false, prerelease, assets }
}

function stableRelease(run, version) {
  const fixture = release(run, false)
  return {
    ...fixture,
    tag_name: `v${version}`,
    assets: fixture.assets.map((asset) => ({
      ...asset,
      name: asset.name.replace('0.1.1', version),
    })),
  }
}

test('Installer recommendation handles browser architecture hints and ambiguous devices', async () => {
  const windows = { userAgent: 'Windows NT 10.0; Win64; x64', platform: 'Win32' }
  const mac = { userAgent: 'Macintosh; Intel Mac OS X 10_15_7', platform: 'MacIntel' }
  const browser = (device, platform, architecture, bitness = '64') => ({
    ...device,
    userAgentData: {
      platform,
      getHighEntropyValues: async () => ({ architecture, bitness }),
    },
  })
  assert.equal(await detectDesktopPlatform(windows), 'windows-x64')
  assert.equal(await detectDesktopPlatform(browser(windows, 'Windows', 'arm')), undefined)
  assert.equal(await detectDesktopPlatform(browser(windows, 'Windows', 'x86', '32')), undefined)
  assert.equal(await detectDesktopPlatform(browser(mac, 'macOS', 'arm')), 'macos-arm64')
  assert.equal(await detectDesktopPlatform(browser(mac, 'macOS', 'x86')), 'macos-x64')
  assert.equal(detectDesktopOs(mac), 'macos')
  assert.equal(await detectDesktopPlatform(mac), undefined)
  assert.equal(detectDesktopOs({ ...mac, maxTouchPoints: 5 }), undefined)
  assert.equal(await detectDesktopPlatform({ userAgent: 'X11; Linux x86_64' }), 'linux-x64')
  assert.equal(detectDesktopOs({ userAgent: 'Linux; Android 14' }), undefined)
})

test('Desktop downloads prefer stable installers per platform and omit legacy packages', async (t) => {
  const token = process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => {
    if (token === undefined) delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
    else process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = token
  })
  const legacy = release(7, true, 'MatterDraft-Studio')
  const current = release(8, false)
  const incomplete = release(9, false)
  incomplete.assets.shift()
  const draft = { ...release(10, false), draft: true }
  const olderStable = stableRelease(11, '0.1.9')
  const stable = stableRelease(12, '0.1.10')
  stable.assets = stable.assets.filter(({ name }) => /macOS-arm64|Windows-x64/.test(name))
  const incompleteStable = stableRelease(13, '0.1.11')
  incompleteStable.assets.shift()
  const prerelease = { ...stableRelease(14, '0.1.12'), prerelease: true }
  const appleSiliconOnly = release(15, false)
  appleSiliconOnly.assets = appleSiliconOnly.assets.filter(({ name }) =>
    name.endsWith('macOS-arm64.dmg'),
  )
  const fixtures = [
    [
      stable,
      [legacy, incomplete, current, draft, olderStable, stable, incompleteStable, prerelease],
    ],
    [current, [legacy, incomplete, current, draft, incompleteStable]],
    [appleSiliconOnly, [current, appleSiliconOnly, incompleteStable]],
    [null, [legacy, incomplete, draft, incompleteStable]],
  ]
  for (const [chosen, releases] of fixtures) {
    const scenario = chosen?.tag_name || 'empty'
    await t.test(scenario, async (t) => {
      t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(
          url,
          'https://api.github.com/repos/Envsoftio/advocate_app/releases?per_page=30',
        )
        assert.equal(options.headers.Authorization, 'Bearer fixture-token')
        return Response.json(releases)
      })
      const { getDesktopInstallers } = await import(
        `../server/utils/desktop-installers.ts?${scenario}`
      )
      const installers = (await getDesktopInstallers()).filter(
        ({ platform }) => platform === 'macos-arm64',
      )
      assert.deepEqual(
        installers.map((installer) => installer.asset),
        chosen?.assets.filter(({ name }) => name.endsWith('macOS-arm64.dmg')) ?? [],
      )
      if (chosen) {
        const unsigned = chosen.tag_name.includes('-unsigned.')
        assert.ok(installers.every((installer) => installer.unsigned === unsigned))
        assert.equal(installers[0].macAppBundle, 'CasePacket.app')
        assert.equal(installers[0].notarized, !unsigned)
      }
      const { listDesktopInstallers } = await import(
        `../server/utils/desktop-installers.ts?${scenario}`
      )
      assert.ok((await listDesktopInstallers()).every((entry) => !Object.hasOwn(entry, 'asset')))
    })
  }

  const { getDesktopInstaller, getDesktopInstallers } =
    await import('../server/utils/desktop-installers.ts?partial-release')
  const windowsOnly = release(16, false)
  windowsOnly.assets = windowsOnly.assets.filter(({ name }) => name.endsWith('Windows-x64.exe'))
  t.mock.method(globalThis, 'fetch', async () => Response.json([appleSiliconOnly, windowsOnly]))
  assert.deepEqual(
    (await getDesktopInstallers()).map(({ platform, releaseTag }) => [platform, releaseTag]),
    [
      ['macos-arm64', appleSiliconOnly.tag_name],
      ['windows-x64', windowsOnly.tag_name],
    ],
  )
  assert.deepEqual((await getDesktopInstaller('windows-x64')).asset, windowsOnly.assets[0])
  await assert.rejects(getDesktopInstaller('linux-x64'), { code: 'NOT_FOUND' })

  const appImageOnly = stableRelease(21, '0.1.9')
  appImageOnly.assets = appImageOnly.assets.filter(({ name }) => name.endsWith('.AppImage'))
  t.mock.method(globalThis, 'fetch', async () => Response.json([appImageOnly, current]))
  const combined = await import('../server/utils/desktop-installers.ts?combined-release')
  assert.deepEqual(
    (await combined.getDesktopInstallers()).map(({ platform, extension, releaseTag }) => [
      platform,
      extension,
      releaseTag,
    ]),
    [
      ['macos-arm64', 'dmg', current.tag_name],
      ['macos-x64', 'dmg', current.tag_name],
      ['windows-x64', 'exe', current.tag_name],
      ['linux-x64', 'deb', current.tag_name],
      ['linux-x64', 'AppImage', appImageOnly.tag_name],
    ],
  )
  assert.equal(
    (await combined.getDesktopInstaller('linux-x64')).asset.name,
    'CasePacket-0.1.9-Linux-x64.AppImage',
  )
  assert.equal(
    (await combined.getDesktopInstaller('linux-x64', 'deb')).asset.name,
    'CasePacket-0.1.1-Linux-x64.deb',
  )
  const legacyLinux = await import('../server/utils/desktop-installers.ts?legacy-linux')
  t.mock.method(globalThis, 'fetch', async () => Response.json([appImageOnly]))
  assert.deepEqual(
    (await legacyLinux.listDesktopInstallers()).map(({ extension }) => extension),
    ['AppImage'],
  )
  await assert.rejects(legacyLinux.getDesktopInstaller('linux-x64', 'deb'), { code: 'NOT_FOUND' })
})

test('installer preflight requires the tested CasePacket release and reachable installers', async (t) => {
  const token = process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
  process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-token'
  t.after(() => {
    if (token === undefined) delete process.env.CASEPACKET_RELEASES_GITHUB_TOKEN
    else process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = token
  })
  const upstream = 'https://api.github.com/repos/Envsoftio/advocate_app'
  const cdn = 'https://release-assets.githubusercontent.com/fixture/'
  const published = stableRelease(24, '0.1.2')
  const tag = published.tag_name
  const probes = []
  let cdnStatus = 206
  let cdnSize = 100
  let directSize = 100
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === upstream + '/releases?per_page=30') return Response.json([published])
    const id = new URL(url).pathname.split('/').at(-1)
    if (url.startsWith(upstream + '/releases/assets/')) {
      assert.equal(options.headers.Authorization, 'Bearer fixture-token')
      if (id !== String(published.assets[0].id)) return Response.redirect(cdn + id)
      probes.push(id)
      return new Response(new Uint8Array(directSize ?? published.assets[0].size), {
        headers: {
          'Content-Type': 'application/octet-stream',
          ...(directSize !== null && { 'Content-Length': String(directSize) }),
        },
      })
    }
    assert.equal(url, cdn + id)
    assert.equal(options.headers.Range, 'bytes=0-0')
    assert.equal(new Headers(options.headers).has('authorization'), false)
    probes.push(id)
    return new Response('a', {
      status: cdnStatus,
      headers: { 'Content-Range': `bytes 0-0/${cdnSize}` },
    })
  })
  const { getDesktopInstallers } =
    await import('../server/utils/desktop-installers.ts?availability')
  const installers = await getDesktopInstallers()
  const previous = installers.map((installer) => ({
    ...installer,
    asset: {
      ...installer.asset,
      name: installer.asset.name.replace('CasePacket', 'MatterDraft-Studio'),
    },
  }))
  for (const [expectedTag, feed] of [
    [tag, []],
    [tag, installers.slice(1)],
    [tag, previous],
    [tag, installers.map((installer) => ({ ...installer, unsigned: true }))],
    ['v0.1.1-unsigned.25', installers],
  ]) {
    await assert.rejects(verifyInstallerAvailability(expectedTag, feed), /must select the tested/)
  }
  assert.deepEqual(probes, [])
  await verifyInstallerAvailability(tag, installers)
  assert.deepEqual(
    probes,
    published.assets.map((asset) => String(asset.id)),
  )
  const arm64Only = installers.filter(({ platform }) => platform === 'macos-arm64')
  await assert.rejects(verifyInstallerAvailability(tag, arm64Only), /required installers/)
  await assert.rejects(
    verifyInstallerAvailability(
      tag,
      installers.filter(({ extension }) => extension !== 'deb'),
    ),
    /required installers/,
  )
  const olderIntel = installers.map((installer) =>
    installer.platform === 'macos-x64' ? { ...installer, releaseTag: 'v0.1.1' } : installer,
  )
  assert.equal(await verifyInstallerAvailability(tag, olderIntel), 4)
  directSize = null
  await verifyInstallerAvailability(tag, installers)
  directSize = 7
  await assert.rejects(verifyInstallerAvailability(tag, installers), /installer for macos-arm64/)
  directSize = 100
  cdnSize = 1
  await assert.rejects(verifyInstallerAvailability(tag, installers), /installer for macos-x64/)
  cdnSize = 100
  cdnStatus = 403
  await assert.rejects(verifyInstallerAvailability(tag, installers), /installer for macos-x64/)
})
