export const windowsStoreUrl = 'https://apps.microsoft.com/detail/9p1xshmh49cg?hl=en-US'

export const desktopDownloadPlatforms = {
  'macos-arm64': { label: 'Mac with Apple silicon', extension: 'dmg' },
  'macos-x64': { label: 'Mac with Intel', extension: 'dmg' },
  'windows-x64': { label: 'Windows 64-bit', extension: 'exe' },
  'linux-x64': { label: 'Linux 64-bit', extension: 'AppImage' },
} as const

export type DesktopDownloadPlatform = keyof typeof desktopDownloadPlatforms
export const desktopReleasePlatforms = ['macos-arm64', 'windows-x64', 'linux-x64'] as const

export const linuxDownloadFormats = {
  deb: { label: 'Linux .deb', requirements: '64-bit Debian or Ubuntu with WebKitGTK 4.1' },
  AppImage: { label: 'Linux AppImage', requirements: '64-bit Linux with AppImage support' },
} as const

type LinuxDownloadFormat = keyof typeof linuxDownloadFormats
export type DesktopDownloadFormat = 'dmg' | 'exe' | LinuxDownloadFormat

export function isLinuxDownloadFormat(value: unknown): value is LinuxDownloadFormat {
  return typeof value === 'string' && Object.hasOwn(linuxDownloadFormats, value)
}

export function desktopDownloadFormats(platform: DesktopDownloadPlatform): DesktopDownloadFormat[] {
  return platform === 'linux-x64'
    ? ['deb', 'AppImage']
    : [desktopDownloadPlatforms[platform].extension]
}

export function isDesktopDownloadFormat(
  platform: DesktopDownloadPlatform,
  value: unknown,
): value is DesktopDownloadFormat {
  return desktopDownloadFormats(platform).some((format) => format === value)
}

export function isDesktopDownloadPlatform(value: unknown): value is DesktopDownloadPlatform {
  return typeof value === 'string' && Object.hasOwn(desktopDownloadPlatforms, value)
}
