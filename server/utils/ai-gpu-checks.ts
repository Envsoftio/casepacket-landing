import { reportPage } from './report-query.ts'
import type { Client } from '@libsql/client'
import { randomUUID } from 'node:crypto'
import { reportingRetention } from '../../lib/ai-reporting-retention.ts'
import { applicationFailure } from './application-error.ts'
import { gpuCheckOutcomes, type GpuCheckReport } from './gpu-check-report.ts'

const hour = 3_600_000
const day = 24 * hour
const pageSize = 50
const idPattern = /^[0-9a-f-]{36}$/

function filterText(value: unknown, pattern: RegExp) {
  if (value === undefined || value === '') return null
  if (
    typeof value !== 'string' ||
    value.length > 80 ||
    !pattern.test(value) ||
    /[\r\n]/.test(value)
  )
    applicationFailure(422)
  return value
}

function filterDate(value: unknown) {
  const date = filterText(value, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
  if (date === null) return null
  const epoch = Date.parse(date)
  if (!Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0, 10) !== date)
    applicationFailure(422)
  return epoch
}

function checkNumber(value: unknown) {
  const parsed = filterText(value, /^(?:[0-9]{1,10}|0x[0-9a-fA-F]{1,8})$/)
  if (parsed === null) return null
  const amount = Number(parsed)
  if (amount > 0xffff_ffff) applicationFailure(422)
  return amount
}

export async function readAiGpuChecks(
  db: Client,
  actorId: string,
  query: Record<string, unknown>,
  now = Date.now(),
) {
  const outcome = filterText(query.outcome, /^[a-z_]+$/)
  if (outcome !== null && !gpuCheckOutcomes.some((item) => item === outcome))
    applicationFailure(422)
  const vendor = checkNumber(query.vendor)
  const driver = checkNumber(query.driver)
  const model = filterText(query.model, /^[A-Za-z0-9 +.-]+$/)
  const app = filterText(query.appVersion, /^[0-9a-z.-]+$/)
  const osBuild = filterText(query.osBuild, /^[0-9a-zA-Z.]+$/)
  const from = filterDate(query.from)
  const to = filterDate(query.to)
  if (from !== null && to !== null && from > to) applicationFailure(422)
  const page = reportPage(query.page)
  const detailId = filterText(query.report, idPattern)
  const detailInstallation = filterText(query.installation, idPattern)
  if ((detailId === null) !== (detailInstallation === null)) applicationFailure(422)

  await db.execute({
    sql: `INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
      VALUES (?, ?, 'ai_reporting.gpu_check_read', 'ai_reporting', ?, '{}', ?)`,
    args: [randomUUID(), actorId, detailId ?? 'gpu_checks', now],
  })

  const scope = `FROM ai_reporting_gpu_check g
    JOIN ai_reporting_installation i ON i.id=g.installation_id
    JOIN account_membership m ON m.account_id=i.account_id AND m.user_id=i.user_id
    JOIN customer_account a ON a.id=i.account_id`
  const cutoff = now - reportingRetention
  const adapterMatch = `(?5 IS NULL OR json_extract(adapter.value,'$.vendorId')=?5)
    AND (?6 IS NULL OR json_extract(adapter.value,'$.driverVersion')=?6)
    AND (?7 IS NULL OR json_extract(adapter.value,'$.name')=?7 COLLATE NOCASE)`
  const match = `WHERE g.received_at>=?1 AND g.hour>=?2 AND g.hour<=?3
    AND (?4 IS NULL OR json_extract(g.report,'$.outcome')=?4)
    AND ((?5 IS NULL AND ?6 IS NULL AND ?7 IS NULL) OR EXISTS (
      SELECT 1 FROM json_each(g.report,'$.adapters') adapter WHERE ${adapterMatch}
    ))
    AND (?8 IS NULL OR json_extract(g.report,'$.appVersion')=?8)
    AND (?9 IS NULL OR json_extract(g.report,'$.osBuild')=?9 COLLATE NOCASE)`
  const filters = [
    cutoff,
    Math.max(Math.floor(cutoff / hour), Math.floor((from ?? cutoff) / hour)),
    Math.floor((to === null ? now + hour : to + day - 1) / hour),
    outcome,
    vendor,
    driver,
    model,
    app,
    osBuild,
  ]
  const fields =
    'g.id,g.installation_id,g.hour,g.report,i.account_id,i.user_id,a.name,a.account_type'
  const [list, grouped, detail] = await Promise.all([
    db.execute({
      sql: `SELECT ${fields} ${scope} ${match}
        ORDER BY g.received_at DESC,g.installation_id,g.id LIMIT ?10 OFFSET ?11`,
      args: [...filters, pageSize + 1, (page - 1) * pageSize],
    }),
    db.execute({
      sql: `WITH matched AS (
        SELECT g.id,g.installation_id,g.report ${scope} ${match}
      ), adapters AS (
        SELECT DISTINCT g.id,g.installation_id,json_extract(adapter.value,'$.name') model,
          json_extract(adapter.value,'$.vendorId') vendor,
          CASE WHEN json_extract(adapter.value,'$.name') IS NULL THEN json_extract(adapter.value,'$.deviceId') END device,
          json_extract(adapter.value,'$.driverVersion') driver,
          json_extract(g.report,'$.outcome') outcome
        FROM matched g LEFT JOIN json_each(g.report,'$.adapters') adapter WHERE ${adapterMatch}
      ) SELECT model,vendor,device,driver,outcome,COUNT(*) count FROM adapters
        GROUP BY model,vendor,device,driver,outcome ORDER BY count DESC,model,vendor,device,driver,outcome LIMIT 50`,
      args: filters,
    }),
    detailId
      ? db.execute({
          sql: `SELECT ${fields} ${scope}
        WHERE g.received_at>=? AND g.hour>=? AND g.installation_id=? AND g.id=?`,
          args: [cutoff, Math.floor(cutoff / hour), detailInstallation, detailId],
        })
      : null,
  ])
  const summarize = (row: (typeof list.rows)[number]) => ({
    id: String(row.id),
    installation: String(row.installation_id),
    at: Number(row.hour) * hour,
    account: String(row.name),
    accountHref:
      row.account_type === 'organisation'
        ? `/internal/organisations/${encodeURIComponent(String(row.account_id))}`
        : `/internal/customers/${encodeURIComponent(String(row.user_id))}`,
    report: JSON.parse(String(row.report)) as GpuCheckReport,
  })
  const summarizeList = (row: (typeof list.rows)[number]) => {
    const entry = summarize(row)
    const { report } = entry
    return {
      ...entry,
      report: {
        appVersion: report.appVersion,
        os: report.os,
        osBuild: report.osBuild,
        outcome: report.outcome,
        adapterNames: report.adapters.map(
          (adapter) =>
            adapter.name ??
            (adapter.vendorId === null || adapter.deviceId === null
              ? 'Unknown adapter'
              : `PCI ${adapter.vendorId.toString(16)}:${adapter.deviceId.toString(16)}`),
        ),
        selectedBackend: report.selectedBackend,
        reason: report.reason,
        failure: report.runtimeFailure?.code ?? null,
      },
    }
  }
  return {
    page,
    hasNext: page < 1000 && list.rows.length > pageSize,
    rows: list.rows.slice(0, pageSize).map(summarizeList),
    groups: grouped.rows.map((row) => ({
      model: row.model === null ? null : String(row.model),
      vendor: row.vendor === null ? null : Number(row.vendor),
      device: row.device === null ? null : Number(row.device),
      driver: row.driver === null ? null : Number(row.driver),
      outcome: row.outcome === null ? null : String(row.outcome),
      count: Number(row.count),
    })),
    detail: detail?.rows[0] ? summarize(detail.rows[0]) : null,
  }
}
