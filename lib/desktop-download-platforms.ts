export const windowsStoreUrl = 'https://apps.microsoft.com/detail/9p1xshmh49cg?hl=en-US'

export const desktopDownloadPlatforms = {
  'macos-arm64': { label: 'Mac with Apple silicon', extension: 'dmg' },
  'macos-x64': { label: 'Mac with Intel', extension: 'dmg' },
  'windows-x64': { label: 'Windows 64-bit', extension: 'exe' },
  'linux-x64': { label: 'Linux 64-bit', extension: 'AppImage' },
} as const

export type DesktopDownloadPlatform = keyof typeof desktopDownloadPlatforms

export function isDesktopDownloadPlatform(value: unknown): value is DesktopDownloadPlatform {
  return typeof value === 'string' && Object.hasOwn(desktopDownloadPlatforms, value)
}

export function parseDesktopDownloadPlatforms(
  value: string | undefined,
): DesktopDownloadPlatform[] {
  if (value === undefined) return ['macos-arm64', 'windows-x64']
  return [
    ...new Set(
      value
        .split(',')
        .map((platform) => platform.trim())
        .filter(isDesktopDownloadPlatform),
    ),
  ]
}
