import type { Client } from '@libsql/client'
import { casePacketEnv } from './casepacket-env.mjs'

const HOUR = 3_600_000
export const activityDays = 365
export const indiaDay = (time: number) => Math.floor((time + 5.5 * HOUR) / DAY)
const DAY = 24 * HOUR
export const reportingRetention = 90 * DAY

export const clearInventorySnapshot = `UPDATE ai_reporting_installation SET
  inventory_consent_version=NULL,inventory_sequence=NULL,inventory_hour=NULL,
  inventory_received_at=NULL,inventory_ai_enabled=NULL,inventory_platform=NULL,inventory_releases=NULL`

export function firstReportingDay(now: number, days: number) {
  return Math.floor(now / DAY) - days + 1
}

export function reportingRetentionWrites(now: number, aggregateDays: number) {
  const cutoff = now - reportingRetention
  const earliestHour = Math.floor(cutoff / HOUR)
  return [
    {
      sql: 'DELETE FROM desktop_activity_day WHERE day < ?',
      args: [indiaDay(now) - activityDays + 1],
    },
    {
      sql: 'DELETE FROM ai_reporting_event WHERE received_at < ? OR hour < ?',
      args: [cutoff, earliestHour],
    },
    {
      sql: 'DELETE FROM ai_reporting_gpu_check WHERE received_at < ? OR hour < ?',
      args: [cutoff, earliestHour],
    },
    {
      sql: 'DELETE FROM ai_reporting_model_attempt WHERE received_at < ? OR hour < ?',
      args: [cutoff, earliestHour],
    },
    {
      sql: `${clearInventorySnapshot} WHERE inventory_received_at IS NOT NULL
        AND (inventory_received_at < ? OR inventory_hour < ?)`,
      args: [cutoff, earliestHour],
    },
    {
      sql: 'DELETE FROM ai_reporting_daily_usage WHERE day < ?',
      args: [firstReportingDay(now, aggregateDays)],
    },
  ]
}

export function configuredAggregateRetention() {
  const configured = Number(casePacketEnv('AI_AGGREGATE_RETENTION_DAYS'))
  return Number.isInteger(configured) && configured >= 1 && configured <= 365 ? configured : 90
}

export async function expireAiReports(
  db: Client,
  now = Date.now(),
  aggregateDays = configuredAggregateRetention(),
) {
  await db.batch(
    [
      ...reportingRetentionWrites(now, aggregateDays),
      {
        sql: 'DELETE FROM ai_health_alert WHERE hour < ?',
        args: [Math.floor((now - reportingRetention) / HOUR)],
      },
    ],
    'write',
  )
}
