import type { Client } from '@libsql/client'

const HOUR = 3_600_000
const baselineHours = 24
const minimumEvents = 10
const minimumAccounts = 5
const spikeRatio = 3
const alertMetrics = [
  'download_failures',
  'artifact_verification_failures',
  'runtime_self_test_failures',
  'resource_waits',
  'runtime_attempt_failures',
  'model_fallbacks',
  'delayed_reports',
  'gpu_check_failures',
] as const

type HealthMetric = (typeof alertMetrics)[number]
export interface AiHealthAlert {
  metric: HealthMetric
  windowStart: number
  count: number
}

type HealthAlertSink = (alert: AiHealthAlert) => Promise<void> | void

function isMetric(metric: unknown): metric is HealthMetric {
  return alertMetrics.some((entry) => entry === metric)
}

async function persistAiHealthAlert(db: Client, alert: AiHealthAlert) {
  await db.execute({
    sql: 'INSERT INTO ai_health_alert (metric, hour, event_count) VALUES (?, ?, ?) ON CONFLICT(metric, hour) DO NOTHING',
    args: [alert.metric, alert.windowStart / HOUR, alert.count],
  })
}

export async function runAiHealthAlerts(
  db: Client,
  now = Date.now(),
  sink: HealthAlertSink = (alert) => persistAiHealthAlert(db, alert),
) {
  // Use closed receipt windows, so retrying an hourly run never reads an unfinished hour.
  const windowEnd = Math.floor(now / HOUR) * HOUR
  const windowStart = windowEnd - HOUR
  const { rows } = await db.execute({
    sql: `WITH eligible AS (
      SELECT i.id,i.account_id,i.feature_activity,i.diagnostics FROM ai_reporting_installation i
      JOIN account_membership m ON m.account_id=i.account_id AND m.user_id=i.user_id
      WHERE i.enabled=1
    ), event_samples AS (
      SELECT i.account_id,e.received_at,e.hour,e.kind,e.fallback FROM ai_reporting_event e
      JOIN eligible i ON i.id=e.installation_id
      WHERE e.received_at>=?1 AND e.received_at<?2
        AND (e.kind NOT IN ('job_requested','job_terminal','review_counts') OR i.feature_activity=1)
    ), attempt_samples AS (
      SELECT i.account_id,a.received_at,a.hour,a.outcome FROM ai_reporting_model_attempt a
      JOIN eligible i ON i.id=a.installation_id AND i.feature_activity=1
      WHERE a.received_at>=?1 AND a.received_at<?2
    ), signals AS (
      SELECT account_id,received_at,CASE
        WHEN kind IN ('download_network','download_storage','download_source','download_policy','download_failed') THEN 'download_failures'
        WHEN kind='download_integrity' THEN 'artifact_verification_failures'
        WHEN kind='test_failed' THEN 'runtime_self_test_failures'
        WHEN kind='resource_wait' THEN 'resource_waits'
        WHEN kind='job_terminal' AND fallback=1 THEN 'model_fallbacks'
      END AS metric FROM event_samples
      UNION ALL SELECT i.account_id,g.received_at,'gpu_check_failures'
        FROM ai_reporting_gpu_check g JOIN eligible i ON i.id=g.installation_id AND i.diagnostics=1
        WHERE g.received_at>=?1 AND g.received_at<?2 AND (
          json_extract(g.report,'$.runtimeFailure') IS NOT NULL OR
          json_type(g.report,'$.integratedCheck.faster')='null' OR
          json_extract(g.report,'$.outcome') IN ('loader_missing','timeout','crashed','invalid_reply'))
      UNION ALL SELECT account_id,received_at,'runtime_attempt_failures' FROM attempt_samples
        WHERE outcome IN ('failed','timed_out')
      UNION ALL SELECT account_id,received_at,'delayed_reports' FROM event_samples
        WHERE received_at-hour*3600000>=7200000
      UNION ALL SELECT account_id,received_at,'delayed_reports' FROM attempt_samples
        WHERE received_at-hour*3600000>=7200000
    ) SELECT metric,
      COUNT(CASE WHEN received_at>=?3 THEN 1 END) AS event_count,
      COUNT(DISTINCT CASE WHEN received_at>=?3 THEN account_id END) AS account_count,
      COUNT(CASE WHEN received_at<?3 THEN 1 END) AS baseline_count
      FROM signals WHERE metric IS NOT NULL GROUP BY metric`,
    args: [windowStart - baselineHours * HOUR, windowEnd, windowStart],
  })
  for (const row of rows) {
    const count = Number(row.event_count)
    const baseline = Number(row.baseline_count) / baselineHours
    if (
      isMetric(row.metric) &&
      Number(row.account_count) >= minimumAccounts &&
      count >= minimumEvents &&
      count >= spikeRatio * Math.max(1, baseline)
    ) {
      await sink({ metric: row.metric, windowStart, count })
    }
  }
}

export async function readAiHealthAlerts(db: Client, firstHour: number): Promise<AiHealthAlert[]> {
  const { rows } = await db.execute({
    sql: 'SELECT metric, hour, event_count FROM ai_health_alert WHERE hour >= ? ORDER BY hour DESC, metric LIMIT 50',
    args: [firstHour],
  })
  return rows.flatMap((row) =>
    isMetric(row.metric)
      ? [
          {
            metric: row.metric,
            windowStart: Number(row.hour) * HOUR,
            count: Number(row.event_count),
          },
        ]
      : [],
  )
}
