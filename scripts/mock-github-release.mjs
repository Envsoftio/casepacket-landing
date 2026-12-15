// Opt-in fixture for a disposable loopback portal. Load with node --import.
if (
  !/^file:\/(private\/)?tmp\/.+\.db$/.test(process.env.TURSO_DATABASE_URL || '') ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.BETTER_AUTH_URL || '')
) {
  throw new Error('Use the release fixture only with a disposable loopback portal.')
}

const tag = 'v0.1.1-unsigned.7'
const installerTag = process.env.CASEPACKET_PORTAL_CHECK_STABLE_INSTALLERS === '1' ? 'v0.1.2' : tag
const installerVersion = installerTag.slice(1).split('-')[0]
const api = 'https://api.github.com/repos/Envsoftio/advocate_app'
process.env.CASEPACKET_RELEASES_GITHUB_TOKEN = 'fixture-only'
const names = [
  'macOS-arm64.dmg',
  'macOS-x64.dmg',
  'Windows-x64.exe',
  'Linux-x64.deb',
  'Linux-x64.AppImage',
].map((name) => `CasePacket-${installerVersion}-${name}`)
const bytes = 'isolated GitHub release fixture'
const updateNames = {
  'darwin-aarch64': 'macOS-arm64.app.tar.gz',
  'darwin-x86_64': 'macOS-x64.app.tar.gz',
  'windows-x86_64': 'Windows-x64.exe',
  'linux-x86_64': 'Linux-x64.AppImage',
}
const manifest = {
  version: tag.slice(1),
  platforms: Object.fromEntries(
    Object.keys(updateNames).map((key) => [key, { signature: 'fixture-signature' }]),
  ),
}
const updates = Object.values(updateNames).map((name, index) => ({
  id: 10 + index,
  size: Buffer.byteLength(bytes),
  name: `CasePacket-0.1.1-${name}`,
}))
const metadata = { name: 'latest.json', id: 20, size: 200 }
const appleSiliconTag = 'v0.1.1-unsigned.8'
const appleSiliconManifest = {
  version: appleSiliconTag.slice(1),
  platforms: { 'darwin-aarch64': { signature: 'fixture-apple-silicon-signature' } },
}
const appleSiliconUpdate = { ...updates[0], id: 30 }
const appleSiliconMetadata = { ...metadata, id: 31 }
const release = {
  tag_name: installerTag,
  draft: false,
  prerelease: false,
  assets: names.map((name, index) => ({ name, size: Buffer.byteLength(bytes), id: index + 1 })),
}
const fetchNormally = globalThis.fetch
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.href.startsWith(api + '/') && options?.headers?.Authorization !== 'Bearer fixture-only')
    return new Response(null, { status: 404 })
  if (url.href === api + '/releases?per_page=30') {
    return Response.json([release])
  }
  if (
    url.href === api + '/contents/latest.json?ref=desktop-unsigned-updates' ||
    url.href === api + '/contents/latest-darwin-aarch64.json?ref=desktop-unsigned-updates'
  )
    return Response.json({
      encoding: 'base64',
      content: Buffer.from(
        JSON.stringify(url.pathname.endsWith('latest.json') ? manifest : appleSiliconManifest),
      ).toString('base64'),
    })
  if (url.href === api + '/releases/tags/' + tag)
    return Response.json({
      ...release,
      tag_name: tag,
      assets: [...release.assets, ...updates, metadata],
    })
  if (url.href === api + '/releases/tags/' + appleSiliconTag)
    return Response.json({
      ...release,
      tag_name: appleSiliconTag,
      assets: [appleSiliconUpdate, appleSiliconMetadata],
    })
  if (url.href.startsWith(api + '/releases/assets/')) {
    const asset = [
      ...release.assets,
      ...updates,
      metadata,
      appleSiliconUpdate,
      appleSiliconMetadata,
    ].find(({ id }) => id === Number(url.pathname.split('/').at(-1)))
    if (asset && options?.headers?.Accept === 'application/octet-stream') {
      if (asset.id === metadata.id) return Response.json(manifest)
      if (asset.id === appleSiliconMetadata.id) return Response.json(appleSiliconManifest)
      if (asset.id === 1) return new Response(bytes)
      const assetTag =
        asset.id === appleSiliconUpdate.id ? appleSiliconTag : asset.id < 10 ? installerTag : tag
      return Response.redirect(
        `https://release-assets.githubusercontent.com/${assetTag}/${asset.name}`,
      )
    }
    return new Response(null, { status: 404 })
  }
  return fetchNormally(input, options)
}
