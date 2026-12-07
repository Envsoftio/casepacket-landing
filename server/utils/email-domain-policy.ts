import { randomUUID } from 'node:crypto'
import { Resolver } from 'node:dns/promises'
import type { Client } from '@libsql/client'
import { normaliseEmail } from '../../lib/email-address.ts'

const hour = 60 * 60 * 1000
const retention = 90 * 24 * hour
const dnsTimeout = 2000
const dns = new Resolver({ timeout: dnsTimeout, tries: 1 })
const cached = new Map<string, { until: number; deliverable: boolean }>()
let list: Promise<Set<string>> | undefined

async function disposableDomains() {
  return (list ??= (async () => {
    const { useStorage } = await import('nitropack/runtime')
    const text = await useStorage('assets:server').getItem<string>(
      'email-domains/disposable-email-domains.txt',
    )
    if (!text) throw new Error('Disposable email domains are missing')
    return new Set(
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#')),
    )
  })())
}

export async function isTemporaryDomain(db: Client, domain: string, domains?: Set<string>) {
  const labels = domain.split('.')
  const parents = labels.slice(0, -1).map((_, index) => labels.slice(index).join('.'))
  const { rows } = await db.execute({
    sql: `SELECT rule FROM email_domain_rule WHERE domain IN (${parents.map(() => '?').join(',')})`,
    args: parents,
  })
  if (rows.some((row) => row.rule === 'allow')) return false
  if (rows.some((row) => row.rule === 'block')) return true
  const blocked = domains ?? (await disposableDomains())
  return parents.some((parent) => blocked.has(parent))
}

type DnsResolver = Pick<Resolver, 'resolveMx' | 'resolve4' | 'resolve6'>

function dnsError(error: unknown) {
  return (error as NodeJS.ErrnoException)?.code
}

export async function checkMailDns(domain: string, resolver: DnsResolver = dns) {
  let timer: ReturnType<typeof setTimeout> | undefined
  async function records() {
    try {
      const mx = await resolver.resolveMx(domain)
      if (mx.length) return mx.some(({ exchange }) => exchange && exchange !== '.')
    } catch (error) {
      if (dnsError(error) === 'ENOTFOUND') return false
      if (dnsError(error) !== 'ENODATA') throw error
    }
    const addresses = await Promise.allSettled([
      resolver.resolve4(domain),
      resolver.resolve6(domain),
    ])
    if (addresses.some((answer) => answer.status === 'fulfilled' && answer.value.length > 0))
      return true
    for (const answer of addresses) {
      if (
        answer.status === 'rejected' &&
        !['ENODATA', 'ENOTFOUND'].includes(dnsError(answer.reason) || '')
      )
        throw answer.reason
    }
    return false
  }
  try {
    return await Promise.race([
      records(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('DNS timeout')), dnsTimeout)
      }),
    ])
  } catch {
    console.warn('Could not verify email domain DNS', { domain })
    return true
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function canReceiveMail(domain: string) {
  const now = Date.now()
  const previous = cached.get(domain)
  if (previous && previous.until > now) return previous.deliverable
  const deliverable = await checkMailDns(domain)
  if (cached.size >= 4096) cached.delete(cached.keys().next().value!)
  cached.set(domain, { until: now + hour, deliverable })
  return deliverable
}

export async function recordEmailDomainRefusal(
  db: Client,
  domain: string,
  reason: 'temporary' | 'undeliverable',
  now = Date.now(),
) {
  await db.batch(
    [
      { sql: 'DELETE FROM email_domain_refusal WHERE created_at < ?', args: [now - retention] },
      {
        sql: 'INSERT INTO email_domain_refusal (id, domain, reason, created_at) VALUES (?, ?, ?, ?)',
        args: [randomUUID(), domain, reason, now],
      },
    ],
    'write',
  )
}

export async function checkEmailAddress(db: Client, address: ReturnType<typeof normaliseEmail>) {
  if (!address) return 'invalid'
  const { domain } = address
  const reason = (await isTemporaryDomain(db, domain))
    ? 'temporary'
    : (await canReceiveMail(domain))
      ? null
      : 'undeliverable'
  if (reason) await recordEmailDomainRefusal(db, domain, reason)
  return reason
}

export async function refusesTemporarySignIn(db: Client, email: string, domains?: Set<string>) {
  const address = normaliseEmail(email)
  if (!address || !(await isTemporaryDomain(db, address.domain, domains))) return false
  const paid = await db.execute({
    sql: `SELECT 1 FROM user u JOIN account_membership m ON m.user_id = u.id
      JOIN licence_term t ON t.account_id = m.account_id
      WHERE u.email = ? AND t.source = 'purchase' AND t.revoked_at IS NULL AND t.ends_at > ? LIMIT 1`,
    args: [address.email, Date.now()],
  })
  if (paid.rows.length) return false
  await recordEmailDomainRefusal(db, address.domain, 'temporary')
  return true
}
