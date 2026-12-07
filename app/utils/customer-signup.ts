export interface CustomerSignup {
  signupType: 'personal' | 'organisation' | 'unrecorded'
  teamSize: string | null
  mobile: string | null
}

export const signupTypeLabel = {
  personal: 'Just me',
  organisation: 'Chamber or firm',
  unrecorded: 'Not recorded',
}

export function signupTeamSizeLabel(size: string | null) {
  if (size === '2-3') return '2–3'
  if (size === '4-10') return '4–10'
  if (size === '11+') return 'More than 10'
  return '—'
}
