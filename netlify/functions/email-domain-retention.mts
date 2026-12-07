export const config = { schedule: '@daily' }

export default async function emailDomainRetention() {
  try {
    const { client } = await import('../../lib/db.ts')
    await client.execute({
      sql: 'DELETE FROM email_domain_refusal WHERE created_at < ?',
      args: [Date.now() - 90 * 24 * 60 * 60_000],
    })
  } catch {
    throw new Error('Email-domain retention could not run.')
  }
}
