import { listDesktopInstallers } from '../../../../utils/desktop-installers'
import { randomUUID } from 'node:crypto'
import { applicationRoute, applicationFailure } from '../../../../utils/application-error'
import { client } from '../../../../../lib/db'
import { requireStaff } from '../../../../utils/customer-account'
import { readUsage } from '../../../../utils/customer-usage'
export default applicationRoute('/api/internal/customers/[userId]/usage', async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  const actor = await requireStaff(event, 'super_admin')
  const id = getRouterParam(event, 'userId') ?? ''
  const q = getQuery(event)
  const days = q.days ?? '30'
  if (
    Object.keys(q).some((k) => k !== 'days') ||
    typeof days !== 'string' ||
    !['7', '30', '90', '365'].includes(days)
  )
    applicationFailure(422)
  if (
    !/^[A-Za-z0-9_-]{16,128}$/.test(id) ||
    !(
      await client.execute({
        sql: 'SELECT 1 FROM user WHERE id=? AND NOT EXISTS(SELECT 1 FROM staff_access WHERE user_id=user.id)',
        args: [id],
      })
    ).rows.length
  )
    applicationFailure(404)
  await client.execute({
    sql: "INSERT INTO audit_event(id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at) VALUES(?,?,'staff.customer_usage_viewed','user',?,'{}',?)",
    args: [randomUUID(), actor.id, id, Date.now()],
  })
  const result = await readUsage(client, id, Number(days))
  if (!result) applicationFailure(404)
  const releases = result.computers.some((c) => c.version)
    ? await listDesktopInstallers().catch(() => [])
    : []
  return {
    ...result,
    computers: result.computers.map((c) => ({
      ...c,
      update: releases.some(
        (r) =>
          r.platform === c.platform &&
          c.version &&
          r.version.localeCompare(c.version, 'en', { numeric: true }) > 0,
      ),
    })),
  }
})
