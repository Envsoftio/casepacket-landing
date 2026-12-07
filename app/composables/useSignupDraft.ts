export function useSignupDraft() {
  return useState('signup-draft', () => ({
    accountType: undefined as 'personal' | 'organisation' | undefined,
    firmName: '',
    teamSize: '',
    mobile: '',
    name: '',
    email: '',
    password: '',
  }))
}
