import {
  desktopDownloadFormats,
  desktopDownloadPlatforms,
  desktopReleasePlatforms,
  isDesktopDownloadPlatform,
  isLinuxDownloadFormat,
  linuxDownloadFormats,
  type DesktopDownloadFormat,
  type DesktopDownloadPlatform,
} from '../../lib/desktop-download-platforms.ts'
import { applicationFailure } from './application-error.ts'
import {
  findReleaseAsset,
  isPublishedRelease,
  isSelfSignedRelease,
  readGithubReleaseJson,
  stableReleaseTag,
  type GithubAsset,
  type GithubRelease,
} from './desktop-releases.ts'

type Installer = {
  platform: DesktopDownloadPlatform
  version: string
  requirements: string
  notarized: boolean | null
  extension: DesktopDownloadFormat
  filename: string
  unsigned: boolean
  releaseTag: string
  macAppBundle?: 'CasePacket.app'
  asset: GithubAsset
}

const installerPackages = {
  'macos-arm64': {
    label: 'macOS-arm64',
    requirements: 'macOS 14 or later',
  },
  'macos-x64': {
    label: 'macOS-x64',
    requirements: 'macOS 14 or later',
  },
  'windows-x64': {
    label: 'Windows-x64',
    requirements: '64-bit Windows',
  },
  'linux-x64': {
    label: 'Linux-x64',
    requirements: linuxDownloadFormats.AppImage.requirements,
  },
} as const
let cached: { expires: number; installers: Installer[] } | undefined

function installerFromRelease(
  platform: DesktopDownloadPlatform,
  extension: DesktopDownloadFormat,
  release: GithubRelease,
): Installer | undefined {
  const version = release.tag_name.slice(1).split('-')[0]
  if (!version) return
  const unsigned = isSelfSignedRelease(release)
  const suffix = release.prerelease ? '-unsigned' : ''
  const name = `CasePacket-${version}-${installerPackages[platform].label}${suffix}.${extension}`
  const asset = findReleaseAsset(release, name)
  if (!asset) return
  const mac = platform.startsWith('macos-')
  return {
    platform,
    version,
    requirements: isLinuxDownloadFormat(extension)
      ? linuxDownloadFormats[extension].requirements
      : installerPackages[platform].requirements,
    notarized: mac ? !unsigned : null,
    extension,
    filename: asset.name,
    unsigned,
    releaseTag: release.tag_name,
    ...(mac && { macAppBundle: 'CasePacket.app' }),
    asset,
  }
}

export async function getDesktopInstallers(): Promise<Installer[]> {
  if (cached && cached.expires > Date.now()) return cached.installers

  const releases = await readGithubReleaseJson('/releases?per_page=30')
  if (!Array.isArray(releases)) applicationFailure(503, 'release_feed_invalid')

  const published = releases.filter(isPublishedRelease)
  const stable = published
    .filter(
      (release) =>
        !release.prerelease &&
        stableReleaseTag.test(release.tag_name) &&
        !isSelfSignedRelease(release),
    )
    .sort((a, b) => b.tag_name.localeCompare(a.tag_name, 'en', { numeric: true }))
  const unsigned = published.filter(isSelfSignedRelease).sort((a, b) => {
    const [left = a.tag_name, leftSeries] = a.tag_name.split('-unsigned.')
    const [right = b.tag_name, rightSeries] = b.tag_name.split('-unsigned.')
    const baseOrder = right.localeCompare(left, 'en', { numeric: true })
    if (baseOrder || leftSeries === rightSeries) return baseOrder
    if (!leftSeries || !rightSeries) return leftSeries ? 1 : -1
    return rightSeries.localeCompare(leftSeries, 'en', { numeric: true })
  })

  const rankedReleases = [...stable, ...unsigned]
  const formats = Object.keys(desktopDownloadPlatforms)
    .filter(isDesktopDownloadPlatform)
    .flatMap((platform) =>
      desktopDownloadFormats(platform).map((extension) => ({ platform, extension })),
    )
  const installers = formats.flatMap(({ platform, extension }) => {
    for (const release of rankedReleases) {
      const installer = installerFromRelease(platform, extension, release)
      if (installer) return [installer]
    }
    return []
  })
  const complete = desktopReleasePlatforms.every((platform) =>
    desktopDownloadFormats(platform).every((extension) =>
      installers.some((entry) => entry.platform === platform && entry.extension === extension),
    ),
  )
  cached = { expires: Date.now() + (complete ? 5 : 1) * 60_000, installers }
  return installers
}

export async function listDesktopInstallers() {
  const installers = await getDesktopInstallers()
  return installers.map(({ asset, ...entry }) => entry)
}

export async function getDesktopInstaller(
  platform: DesktopDownloadPlatform,
  extension: DesktopDownloadFormat = desktopDownloadPlatforms[platform].extension,
) {
  const installer = (await getDesktopInstallers()).find(
    (entry) => entry.platform === platform && entry.extension === extension,
  )
  if (!installer) applicationFailure(404)
  return installer
}
