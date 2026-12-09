import { randomUUID } from 'node:crypto'

const origin = 'https://casepacket.legal'
const email = `release-probe-${randomUUID()}@example.invalid`
const probes = [
  {
    path: 'sign-up/email',
    body: {
      name: 'Release probe',
      email,
      password: 'x',
      signupAccountType: 'personal',
      callbackURL: '/sign-in',
    },
    status: 400,
    codes: ['UNDELIVERABLE_EMAIL', 'PASSWORD_TOO_SHORT'],
  },
  {
    path: 'sign-in/email',
    body: { email, password: 'x', callbackURL: '/portal' },
    status: 401,
    codes: ['INVALID_EMAIL_OR_PASSWORD'],
  },
]

for (const { path, body, status, codes } of probes) {
  const response = await fetch(`${origin}/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  })
  const { code } = (await response.json().catch(() => null)) ?? {}
  if (response.status !== status || !codes.includes(code)) {
    throw new Error(
      `Live ${path} returned HTTP ${response.status}. Netlify request ID: ${response.headers.get('x-nf-request-id') ?? 'unavailable'}.`,
    )
  }
  console.log(`Live ${path} reached the expected validation response (HTTP ${status}).`)
}
