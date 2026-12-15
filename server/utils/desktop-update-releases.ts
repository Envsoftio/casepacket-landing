import { applicationFailure } from './application-error.ts'
import {
  findReleaseAsset,
  isPublishedRelease,
  isSelfSignedRelease,
  readGithubReleaseJson,
  readReleaseManifest,
  stableReleaseTag,
  unsignedReleaseTag,
  type GithubRelease,
} from './desktop-releases.ts'

const debianUpdatePlatform = 'linux-x86_64-deb'
const updatePackages = {
  'darwin-aarch64': 'macOS-arm64.app.tar.gz',
  'darwin-x86_64': 'macOS-x64.app.tar.gz',
  'windows-x86_64': 'Windows-x64.exe',
  'linux-x86_64': 'Linux-x64.AppImage',
  [debianUpdatePlatform]: 'Linux-x64.deb',
} as const

export function isDesktopUpdateChannel(channel: unknown): channel is 'stable' | 'unsigned' {
  return channel === 'stable' || channel === 'unsigned'
}
type UpdateChannel = 'stable' | 'unsigned'
type UpdatePlatform = keyof typeof updatePackages
const appleSilicon = 'darwin-aarch64'
const unsignedPlatformPointers: Partial<Record<UpdatePlatform, string>> = {
  [appleSilicon]: 'latest-darwin-aarch64.json',
  'windows-x86_64': 'latest-windows-x86_64.json',
  'linux-x86_64': 'latest-linux-x86_64.json',
  [debianUpdatePlatform]: 'latest-linux-x86_64-deb.json',
}

export function isDesktopUpdatePlatform(platform: unknown): platform is UpdatePlatform {
  return typeof platform === 'string' && Object.hasOwn(updatePackages, platform)
}

function updateAsset(release: GithubRelease, platform: UpdatePlatform) {
  const version = release.tag_name.slice(1).split('-')[0]
  const name = `CasePacket-${version}-${updatePackages[platform]}`
  if (platform === debianUpdatePlatform && !findReleaseAsset(release, `${name}.sig`)) return
  return findReleaseAsset(release, name)
}

function matchesChannel(channel: UpdateChannel, tag: string) {
  return stableReleaseTag.test(tag) || (channel === 'unsigned' && unsignedReleaseTag.test(tag))
}

async function releaseByTag(channel: UpdateChannel, tag: string) {
  if (!matchesChannel(channel, tag)) return null
  const release = await readGithubReleaseJson(`/releases/tags/${tag}`, true)
  return isPublishedRelease(release) &&
    !release.prerelease &&
    release.tag_name === tag &&
    isSelfSignedRelease(release) === (channel === 'unsigned')
    ? release
    : null
}

async function channelRelease(channel: UpdateChannel, requestedPlatform?: UpdatePlatform) {
  if (channel === 'stable') {
    const release = await readGithubReleaseJson('/releases/latest', true)
    return isPublishedRelease(release) &&
      !release.prerelease &&
      !isSelfSignedRelease(release) &&
      matchesChannel(channel, release.tag_name)
      ? release
      : null
  }
  const feedRef = '?ref=main'
  const pointerFile = requestedPlatform && unsignedPlatformPointers[requestedPlatform]
  const platformPointer = pointerFile
    ? await readGithubReleaseJson(`/contents/${pointerFile}${feedRef}`, true)
    : null
  const pointer =
    pointerFile && requestedPlatform !== appleSilicon
      ? platformPointer
      : (platformPointer ?? (await readGithubReleaseJson(`/contents/latest.json${feedRef}`, true)))
  if (pointer === null) return null
  const file = pointer as { encoding?: unknown; content?: unknown }
  if (
    file.encoding !== 'base64' ||
    typeof file.content !== 'string' ||
    file.content.length > 350_000
  )
    applicationFailure(503, 'release_feed_invalid')
  let version: unknown
  try {
    version = JSON.parse(Buffer.from(file.content, 'base64').toString()).version
  } catch {
    applicationFailure(503, 'release_feed_invalid')
  }
  if (typeof version !== 'string' || !matchesChannel(channel, `v${version}`))
    applicationFailure(503, 'release_feed_invalid')
  return releaseByTag(channel, `v${version}`)
}

export async function getDesktopUpdateManifest(
  channel: UpdateChannel,
  portalOrigin: string,
  requestedPlatform?: UpdatePlatform,
) {
  const release = await channelRelease(channel, requestedPlatform)
  if (
    !release?.assets.some(
      (asset) => typeof asset?.name === 'string' && asset.name.startsWith('CasePacket-'),
    )
  )
    return null
  const metadata = findReleaseAsset(release, 'latest.json')
  if (!metadata) applicationFailure(503, 'release_feed_invalid')
  const payload = (await readReleaseManifest(metadata)) as {
    version?: unknown
    notes?: unknown
    pub_date?: unknown
    platforms?: Partial<Record<UpdatePlatform, { signature?: unknown }>>
  } | null
  const version = release.tag_name.slice(1)
  if (payload?.version !== version) applicationFailure(503, 'release_feed_invalid')
  const requiredPlatform =
    channel === 'unsigned' && requestedPlatform && unsignedPlatformPointers[requestedPlatform]
      ? requestedPlatform
      : appleSilicon
  const platforms = Object.fromEntries(
    (Object.keys(updatePackages) as UpdatePlatform[]).flatMap((platform) => {
      const entry = payload.platforms?.[platform]
      // Previously published releases may contain a Debian installer with no updater entry.
      if (platform === debianUpdatePlatform && entry === undefined) return []
      const asset = updateAsset(release, platform)
      if (entry === undefined && !asset && platform !== requiredPlatform) return []
      const signature = entry?.signature
      if (typeof signature !== 'string' || !signature.trim() || !asset)
        applicationFailure(503, 'release_feed_invalid')
      const path = `/api/desktop/updates/${channel}/${release.tag_name}/${platform}`
      return [[platform, { signature, url: new URL(path, portalOrigin).href }]]
    }),
  )
  if (requestedPlatform && !platforms[requestedPlatform]) return null
  return {
    version,
    ...(typeof payload.notes === 'string' ? { notes: payload.notes } : {}),
    ...(typeof payload.pub_date === 'string' ? { pub_date: payload.pub_date } : {}),
    platforms: requestedPlatform
      ? { [requestedPlatform]: platforms[requestedPlatform] }
      : platforms,
  }
}

export async function getDesktopUpdateAsset(
  channel: UpdateChannel,
  tag: string,
  platform: UpdatePlatform,
) {
  const release = await releaseByTag(channel, tag)
  if (!release) applicationFailure(404)
  const asset = updateAsset(release, platform)
  if (!asset) applicationFailure(404, 'release_feed_invalid')
  return asset
}
