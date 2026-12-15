import type { DesktopDownloadPlatform } from '~~/lib/desktop-download-platforms'

type BrowserPlatformHints = {
  platform?: string
  mobile?: boolean
  getHighEntropyValues?: (
    hints: string[],
  ) => Promise<{ architecture?: string; bitness?: string; wow64?: boolean }>
}

type DesktopBrowser = Navigator & { userAgentData?: BrowserPlatformHints }

export function detectDesktopOs(browser: DesktopBrowser) {
  const { userAgent, platform, userAgentData } = browser
  if (
    userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod|CrOS/i.test(userAgent) ||
    (/^Mac/i.test(platform) && browser.maxTouchPoints > 1)
  )
    return

  const os = userAgentData?.platform || userAgent
  if (/macOS|Macintosh/i.test(os)) return 'macos'
  if (/Windows/i.test(os)) return 'windows'
  if (/Linux/i.test(os)) return 'linux'
}

export async function detectDesktopPlatform(
  browser: DesktopBrowser,
): Promise<DesktopDownloadPlatform | undefined> {
  const os = detectDesktopOs(browser)
  if (!os) return
  const { userAgent, userAgentData } = browser
  const hints = await userAgentData
    ?.getHighEntropyValues?.(['architecture', 'bitness', 'wow64'])
    .catch(() => undefined)
  const architecture = hints?.architecture?.toLowerCase()
  if (os === 'macos') {
    if (architecture === 'arm') return 'macos-arm64'
    if (architecture === 'x86') return 'macos-x64'
    if (/\b(?:arm64|aarch64)\b/i.test(userAgent)) return 'macos-arm64'
    // Safari and other browsers can report "Intel Mac" on Apple silicon.
    return
  }

  if (architecture === 'arm' || /\b(?:arm\w*|aarch64)\b/i.test(userAgent)) return
  const x64 =
    hints?.wow64 ||
    (architecture && hints?.bitness
      ? architecture === 'x86' && hints.bitness === '64'
      : /\b(?:x86_64|x64|amd64|WOW64|Win64)\b/i.test(userAgent))
  if (x64) return os === 'windows' ? 'windows-x64' : 'linux-x64'
}
