import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { casePacketEnv } from '../lib/casepacket-env.mjs'
import { isDesktopDownloadPlatform } from '../lib/desktop-download-platforms.ts'
import {
  getDesktopInstallers,
  enabledInstallerPlatforms,
} from '../server/utils/desktop-installers.ts'
import {
  openReleaseAsset,
  stableReleaseTag,
  unsignedReleaseTag,
} from '../server/utils/desktop-releases.ts'

export async function verifyInstallerAvailability(
  tag,
  installers,
  { selfSigned = unsignedReleaseTag.test(tag) } = {},
) {
  const legacy = unsignedReleaseTag.test(tag)
  if ((!legacy && !stableReleaseTag.test(tag)) || (legacy && !selfSigned))
    throw new Error('Provide the tested CasePacket release tag.')
  const platforms = new Set(installers.map((installer) => installer.platform))
  const enabled = enabledInstallerPlatforms()
  if (
    !enabled.length ||
    platforms.size !== enabled.length ||
    platforms.size !== installers.length ||
    enabled.some((platform) => !platforms.has(platform)) ||
    installers.some(
      (installer) =>
        !isDesktopDownloadPlatform(installer.platform) ||
        installer.releaseTag !== tag ||
        installer.unsigned !== selfSigned ||
        !installer.asset.name.startsWith('CasePacket-'),
    )
  ) {
    throw new Error(
      'The portal must select the tested CasePacket release for the required installers.',
    )
  }

  for (const { platform, asset } of installers) {
    try {
      const download = await openReleaseAsset(asset, 10_000)
      // Ask the trusted release CDN for one byte. Large responses from either
      // endpoint are cancelled after reading their first chunk.
      const response =
        download.response ??
        (await fetch(download.location, {
          headers: { Range: 'bytes=0-0' },
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        }))
      const contentType = response.headers.get('content-type') || ''
      const expectedSize = String(asset.size)
      const contentLength = response.headers.get('content-length')
      const matchesAsset =
        (response.status === 200 && (contentLength === null || contentLength === expectedSize)) ||
        (response.status === 206 &&
          response.headers.get('content-range') === `bytes 0-0/${expectedSize}`)
      if (!matchesAsset || !response.body || /json|html/i.test(contentType)) {
        await response.body?.cancel()
        throw new Error('Installer bytes are unavailable.')
      }
      const reader = response.body.getReader()
      try {
        const { value } = await reader.read()
        if (!value?.byteLength) throw new Error('Installer download was empty.')
      } finally {
        await reader.cancel()
      }
    } catch (cause) {
      throw new Error(`Could not read the published CasePacket installer for ${platform}.`, {
        cause,
      })
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [tag, ...extra] = process.argv.slice(2)
    if ((!stableReleaseTag.test(tag) && !unsignedReleaseTag.test(tag)) || extra.length) {
      throw new Error('Usage: npm run desktop:verify-installers -- <release-tag>')
    }
    const envFile = fileURLToPath(new URL('../.env', import.meta.url))
    if (existsSync(envFile)) process.loadEnvFile(envFile)
    if (!casePacketEnv('RELEASES_GITHUB_TOKEN')?.trim()) {
      throw new Error(
        'Set CASEPACKET_RELEASES_GITHUB_TOKEN to read the configured release repository.',
      )
    }
    const installers = await getDesktopInstallers().catch((cause) => {
      throw new Error('Could not read the configured GitHub release repository.', { cause })
    })
    await verifyInstallerAvailability(tag, installers, { selfSigned: installers[0]?.unsigned })
    console.log(
      `The configured release repository supplies ${installers.length} CasePacket installers for ${tag}.`,
    )
  } catch (error) {
    console.error(`Installer availability check failed. ${error.message}`)
    process.exitCode = 1
  }
}
