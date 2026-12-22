import type { LocationQuery } from 'vue-router'

export function authReturnTo(value: unknown) {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u0020]/.test(value)
  ) {
    return undefined
  }
  return value
}

// Signed desktop requests need the complete query through registration and verification.
export function authSwitchQuery(query: LocationQuery) {
  return query.sig ? query : { returnTo: authReturnTo(query.returnTo) }
}
