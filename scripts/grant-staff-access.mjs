import { createClient } from '@libsql/client'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { devDatabase, devDatabaseUrl } from './dev-portal.mjs'

const email = process.argv[2]?.trim().toLowerCase()
const reason = process.argv.slice(3).join(' ').trim()
if (!email || !reason) {
  console.error(
    'Usage: npm run staff:grant-access -- user@example.com "Reason for granting access"',
  )
  process.exit(2)
}
const databaseUrl = process.env.TURSO_DATABASE_URL || devDatabaseUrl
if (databaseUrl === devDatabaseUrl && !existsSync(devDatabase)) {
  console.error('Start the CasePacket dev portal before granting staff access.')
  process.exit(1)
}
const unverified = new Error('A verified account with that email is required')
const client = createClient({
  url: databaseUrl,
  authToken: process.env.TURSO_AUTH_TOKEN,
})
try {
  const tx = await client.transaction('write')
  try {
    const userResult = await tx.execute({
      sql: 'SELECT id, email_verified FROM user WHERE lower(email) = ? LIMIT 1',
      args: [email],
    })
    const user = userResult.rows[0]
    if (!user || !user.email_verified) throw unverified
    await tx.execute({ sql: 'DELETE FROM session WHERE user_id = ?', args: [user.id] })
    await tx.execute({
      sql: 'INSERT INTO staff_access (user_id, role, active, created_at) VALUES (?, ?, 1, ?) ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, active = 1',
      args: [user.id, 'super_admin', Date.now()],
    })
    await tx.execute({
      sql: 'INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?)',
      args: [randomUUID(), 'staff.bootstrap', 'user', user.id, reason, Date.now()],
    })
    await tx.commit()
  } catch (error) {
    await tx.rollback()
    throw error
  }
  console.log('Super-admin capability granted. Sign in again to use staff access.')
} catch (error) {
  console.error(error === unverified ? unverified.message : 'Staff grant failed')
  process.exitCode = 1
} finally {
  client.close()
}
