import { domainToASCII } from 'node:url'

export function emailDomain(value: string) {
  const raw = value.trim().toLowerCase()
  if (/[\s@/:?#%\\]/.test(raw)) return null
  const domain = domainToASCII(raw)
  if (
    domain.length > 253 ||
    !domain.includes('.') ||
    !domain.split('.').every((label) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(label))
  )
    return null
  return domain
}

export function normaliseEmail(value: string) {
  const parts = value.trim().toLowerCase().split('@')
  if (parts.length !== 2 || !parts[0] || /\s/.test(parts[0])) return null
  const domain = emailDomain(parts[1]!)
  return domain ? { email: parts[0] + '@' + domain, local: parts[0]!, domain } : null
}

export function canonicalEmail(value: string) {
  const address = normaliseEmail(value)
  if (!address) return null
  const local = address.local.split('+')[0]!
  if (address.domain === 'gmail.com' || address.domain === 'googlemail.com') {
    return local.replaceAll('.', '') + '@gmail.com'
  }
  return local + '@' + address.domain
}
