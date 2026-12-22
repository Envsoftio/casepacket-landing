import { acquisitionSource, signupAttribution, type TrialLocation } from '~~/shared/acquisition'

const key = 'casepacket.signupOrigin'
const lifetime = 30 * 60 * 1000
export function clearAcquisition() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* Storage is optional. */
  }
}
function read() {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (
      Number.isFinite(value?.expires) &&
      value.expires > Date.now() &&
      value.expires <= Date.now() + lifetime
    )
      return value
  } catch {
    /* Continue without attribution. */
  }
  clearAcquisition()
}
export function signupOrigin() {
  return signupAttribution(read() || {})
}
export function rememberEntry() {
  try {
    if (read()) return
    const url = new URL(location.href)
    const path = url.pathname.replace(/\/$/, '')
    const signupEntry = !path
      ? 'home'
      : path === '/guides'
        ? 'guides'
        : path.startsWith('/guides/')
          ? 'guide'
          : ['/privacy', '/terms', '/refund-policy'].includes(path)
            ? 'policy'
            : 'feature'
    sessionStorage.setItem(
      key,
      JSON.stringify({
        signupEntry,
        signupSource: acquisitionSource(url, document.referrer),
        expires: Date.now() + lifetime,
      }),
    )
  } catch {
    /* Storage is optional. */
  }
}
export function rememberTrial(signupCta: TrialLocation) {
  try {
    const entry = read()
    if (entry) sessionStorage.setItem(key, JSON.stringify({ ...entry, signupCta }))
  } catch {
    /* Never block navigation. */
  }
}
