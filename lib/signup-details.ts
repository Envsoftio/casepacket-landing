export const teamSizes = ['2-3', '4-10', '11+'] as const

export function organisationName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : ''
  return name.length >= 2 && name.length <= 100 ? name : undefined
}

export function signupDetails(body: Record<string, unknown>) {
  const { signupAccountType, signupOrganisationName, signupTeamSize, contactMobile } = body
  if (
    signupAccountType !== undefined &&
    signupAccountType !== 'personal' &&
    signupAccountType !== 'organisation'
  ) {
    throw new Error('Choose who CasePacket is for.')
  }

  const name = organisationName(signupOrganisationName)
  const teamSize = teamSizes.find((size) => size === signupTeamSize)
  if (signupAccountType === 'organisation') {
    if (!name) throw new Error('Enter a chamber or firm name of 2 to 100 characters.')
    if (!teamSize) throw new Error('Choose how many people will use CasePacket.')
  } else if (signupOrganisationName !== undefined || signupTeamSize !== undefined) {
    throw new Error('Choose a chamber or firm workspace to enter team details.')
  }

  let mobile: string | undefined
  if (contactMobile !== undefined && contactMobile !== '') {
    const number = typeof contactMobile === 'string' ? contactMobile.trim() : ''
    if (/^[6-9]\d{9}$/.test(number)) mobile = '+91' + number
    else if (/^\+[1-9]\d{6,14}$/.test(number)) mobile = number
    else throw new Error('Enter an Indian mobile number or include the international country code.')
  }

  return {
    signupAccountType,
    signupOrganisationName: name,
    signupTeamSize: teamSize,
    contactMobile: mobile,
  }
}
