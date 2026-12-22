import { randomUUID } from 'node:crypto'
import type { Client, Transaction } from '@libsql/client'
import { readAiHealthAlerts } from '../../lib/ai-health-alerts.ts'
import {
  clearInventorySnapshot,
  configuredAggregateRetention,
  firstReportingDay,
  indiaDay,
  reportingRetention,
  reportingRetentionWrites,
} from '../../lib/ai-reporting-retention.ts'
import { gpuCheckEvent } from './gpu-check-report.ts'
import { ApplicationError, applicationFailure } from './application-error.ts'
import {
  aiBalancedModel,
  aiModel,
  aiSearchModel,
  artifactModelId,
  builtInAiModels,
  canonicalModelRegistryId,
  modelRegistryIds as modelsByTier,
} from './ai-models.ts'

const HOUR = 3_600_000
export const REPORT_BYTES = 8192
const EVENTS_PER_BATCH = 32
// The desktop sends up to eight batches per cycle with at least 60 seconds between cycles.
const REPORT_BATCHES_PER_HOUR = 480
export { reportingRetention }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const digest = /^[0-9a-f]{64}$/
const transferSignals = [
  'download_started',
  'download_cancelled',
  'download_network',
  'download_storage',
  'download_integrity',
  'download_source',
  'download_policy',
  'download_failed',
]
const kinds = new Set([
  'installed',
  'removed',
  'test_passed',
  'test_failed',
  'resource_wait',
  'reporting_gap',
  'app_foreground',
  'app_feature',
  ...transferSignals,
])
const failureReasons = new Set([
  'too_large',
  'password_protected',
  'damaged',
  'unsupported',
  'no_space',
  'crashed',
  'other',
])
export const appActions = new Set([
  'matter_created',
  'document_imported',
  'bundle_submitted',
  'preflight_submitted',
  'ocr_submitted',
  'compression_submitted',
  'ocr_review_saved',
  'app_started',
  'workspace_created',
  'matter_restored',
  'matter_deleted',
  'bundle_completed',
  'bundle_failed',
  'ocr_completed',
  'ocr_failed',
  'import_failed',
  'bundle_saved',
  'backup_saved',
  'document_printed',
  'pages_edited',
  'chronology_edited',
])
const factsFeatures = [
  'AIQ-40',
  'AIQ-41',
  'AIQ-42',
  'AIQ-43',
  'synopsis',
  'later_filings',
  'AIQ-48-directions',
  'AIQ-facts-and-chronology',
]
const modelFeatures = new Set([
  'AI-01',
  'AI-02',
  'AI-04',
  'AI-05',
  'AI-07',
  'AI-08',
  'AI-14',
  'AI-16',
  ...factsFeatures,
])
const localFeatures = new Set([
  'AI-06',
  'AI-11',
  'AI-12',
  'AI-13',
  'AI-15',
  'AI-16',
  'later_filings',
])
export const features = new Set([...modelFeatures, ...localFeatures])
const reviewFeatures = new Set(['AI-01', 'AI-02', 'AI-03', 'AI-04', 'AI-05', 'AI-08', 'AI-14'])
const outcomes = new Set(['completed', 'partial', 'cancelled', 'deferred', 'failed'])
const attemptOutcomes = new Set([
  'completed',
  'failed',
  'cancelled',
  'resource_pressure',
  'timed_out',
])
const platforms = new Set(['macos-arm64', 'macos-x64', 'windows-x64', 'linux-x64'])
const modelReleases: Partial<Record<keyof typeof modelsByTier, string>> = {
  essential: aiModel.sha256,
  balanced: aiBalancedModel.sha256,
  search: aiSearchModel.sha256,
}

function reportedArtifactId(sha256: unknown, sourceUrl: unknown) {
  if (typeof sourceUrl === 'string') return artifactModelId(sourceUrl)
  return builtInAiModels.find(({ model }) => model.sha256 === sha256)?.model.id ?? null
}

function modelTier(value: unknown): value is keyof typeof modelsByTier {
  return typeof value === 'string' && Object.hasOwn(modelsByTier, value)
}

async function approvedRelease(tx: Transaction, release: string, modelId: string) {
  const tier = Object.entries(modelsByTier).find(([, id]) => id === modelId)?.[0] ?? null
  const persisted = await tx.execute({
    sql: `SELECT 1 FROM ai_model WHERE sha256 = ? AND first_published_at IS NOT NULL
      AND (model_id = ? OR desktop_tier = ?)`,
    args: [release, modelId, tier],
  })
  return persisted.rows.length > 0
}

function exact(input: unknown, keys: string[]): Record<string, unknown> {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(input, key))
  )
    applicationFailure(422)
  return input as Record<string, unknown>
}

function duration(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 86_400_000
  )
}

function attemptData(record: unknown, currentHour: number, cutoff: number) {
  const { id, model, hour, schema_version, attempt } = exact(record, [
    'id',
    'kind',
    'hour',
    'schema_version',
    'model',
    'attempt',
  ])
  if (
    (schema_version !== 1 && schema_version !== 2) ||
    typeof id !== 'string' ||
    !uuid.test(id) ||
    !modelTier(model) ||
    typeof hour !== 'number' ||
    !Number.isSafeInteger(hour) ||
    hour > currentHour + 1 ||
    hour < Math.floor(cutoff / HOUR)
  )
    applicationFailure(422)
  const {
    jobId,
    feature,
    releaseSha256,
    backend,
    outcome,
    durationMs,
    loadMs,
    loaded,
    inferenceMs,
    tokens,
  } = exact(attempt, [
    'jobId',
    'feature',
    'releaseSha256',
    'backend',
    'outcome',
    'durationMs',
    'loadMs',
    'loaded',
    'inferenceMs',
    ...(schema_version === 2 ? ['tokens'] : []),
  ])
  let promptTokens: number | null = null
  let generatedTokens: number | null = null
  if (schema_version === 2) {
    const { prompt, generated } = exact(tokens, ['prompt', 'generated'])
    const valid = (n: unknown): n is number =>
      typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000
    if (!valid(prompt) || !valid(generated) || inferenceMs === null || model === 'search')
      applicationFailure(422)
    promptTokens = prompt
    generatedTokens = generated
  }
  if (
    typeof jobId !== 'string' ||
    !uuid.test(jobId) ||
    typeof feature !== 'string' ||
    (!modelFeatures.has(feature) && feature !== 'background_facts') ||
    typeof releaseSha256 !== 'string' ||
    !digest.test(releaseSha256) ||
    (backend !== 'cpu' && backend !== 'metal' && backend !== 'vulkan') ||
    (model === 'search' && backend !== 'cpu') ||
    typeof outcome !== 'string' ||
    !attemptOutcomes.has(outcome) ||
    !duration(durationMs) ||
    (loadMs !== null && (!duration(loadMs) || loadMs > durationMs)) ||
    (inferenceMs !== null && (!duration(inferenceMs) || inferenceMs > durationMs)) ||
    (loadMs === null ? loaded !== null : typeof loaded !== 'boolean') ||
    (loaded === false && (inferenceMs !== null || outcome === 'completed'))
  )
    applicationFailure(422)
  return {
    attempt: true as const,
    id,
    hour,
    jobId,
    feature,
    modelId: modelsByTier[model],
    releaseSha256,
    baselineRelease: releaseSha256 === modelReleases[model],
    backend,
    outcome,
    durationMs,
    loadMs,
    loaded: loaded === null ? null : Number(loaded),
    inferenceMs,
    promptTokens,
    generatedTokens,
  }
}

function inventoryData(record: unknown, currentHour: number, cutoff: number) {
  const { id, hour, schema_version, inventory } = exact(record, [
    'id',
    'kind',
    'hour',
    'schema_version',
    'inventory',
  ])
  if (
    schema_version !== 1 ||
    typeof id !== 'string' ||
    !uuid.test(id) ||
    typeof hour !== 'number' ||
    !Number.isSafeInteger(hour) ||
    hour > currentHour + 1 ||
    hour < Math.floor(cutoff / HOUR)
  )
    applicationFailure(422)
  const { sequence, aiEnabled, platform, releases } = exact(inventory, [
    'sequence',
    'aiEnabled',
    'platform',
    'releases',
  ])
  if (
    typeof sequence !== 'number' ||
    !Number.isSafeInteger(sequence) ||
    sequence < 1 ||
    typeof aiEnabled !== 'boolean' ||
    typeof platform !== 'string' ||
    !platforms.has(platform) ||
    !Array.isArray(releases) ||
    releases.length > 17
  )
    applicationFailure(422)
  const seen = new Set<string>()
  const verifiedShape = releases.map((entry) => {
    const { model, releaseSha256 } = exact(entry, ['model', 'releaseSha256'])
    if (
      !modelTier(model) ||
      typeof releaseSha256 !== 'string' ||
      !digest.test(releaseSha256) ||
      seen.has(releaseSha256)
    )
      applicationFailure(422)
    seen.add(releaseSha256)
    return { model, modelId: modelsByTier[model], releaseSha256 }
  })
  return {
    inventory: true as const,
    id,
    hour,
    sequence,
    aiEnabled,
    platform,
    releases: verifiedShape,
  }
}

function eventData(record: unknown, currentHour: number, cutoff: number) {
  const kind = (record as { kind?: unknown } | null)?.kind
  if (kind === 'app_state') {
    const { id, hour, schema_version, state } = exact(record, [
      'id',
      'hour',
      'schema_version',
      'kind',
      'state',
    ])
    const { sequence, appVersion, platform, firstOpenedHour, totals } = exact(state, [
      'sequence',
      'appVersion',
      'platform',
      'firstOpenedHour',
      'totals',
    ])
    const uint = (v: unknown): v is number =>
      typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
    if (
      typeof id !== 'string' ||
      !uuid.test(id) ||
      schema_version !== 1 ||
      !uint(hour) ||
      hour > currentHour + 1 ||
      hour < Math.floor(cutoff / HOUR) ||
      !uint(sequence) ||
      !sequence ||
      typeof appVersion !== 'string' ||
      !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(appVersion) ||
      typeof platform !== 'string' ||
      !platforms.has(platform) ||
      (firstOpenedHour !== null && (!uint(firstOpenedHour) || firstOpenedHour > hour))
    )
      applicationFailure(422)
    const names = [
      'matters',
      'mattersArchived',
      'mattersEverCreated',
      'documents',
      'pages',
      'bundles',
    ]
    const values =
      totals === null
        ? names.map(() => null)
        : names.map((k) => {
            const v = exact(totals, names)[k]
            if (!uint(v) || v > 2147483647) applicationFailure(422)
            return v
          })
    return {
      kind,
      id,
      hour,
      stateValues: [
        sequence,
        appVersion,
        platform,
        firstOpenedHour === null ? null : firstOpenedHour * HOUR,
        ...values,
      ],
    }
  }
  if (kind === 'gpu_check') return gpuCheckEvent(record, currentHour, Math.floor(cutoff / HOUR))
  if (kind === 'model_attempt') return attemptData(record, currentHour, cutoff)
  if (kind === 'model_inventory') return inventoryData(record, currentHour, cutoff)
  if (kind === 'review_counts') {
    const { id, hour, schema_version, review } = exact(record, [
      'id',
      'hour',
      'kind',
      'schema_version',
      'review',
    ])
    if (
      schema_version !== 1 ||
      typeof id !== 'string' ||
      !uuid.test(id) ||
      typeof hour !== 'number' ||
      !Number.isSafeInteger(hour) ||
      hour > currentHour + 1 ||
      hour < Math.floor(cutoff / HOUR)
    )
      applicationFailure(422)
    const { feature, accepted, edited, rejected } = exact(review, [
      'feature',
      'accepted',
      'edited',
      'rejected',
    ])
    const isCount = (value: unknown): value is number =>
      typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 300
    if (
      typeof feature !== 'string' ||
      !reviewFeatures.has(feature) ||
      !isCount(accepted) ||
      !isCount(edited) ||
      !isCount(rejected) ||
      accepted + edited + rejected === 0
    )
      applicationFailure(422)
    return {
      id,
      kind,
      hour,
      feature,
      modelId: modelsByTier.essential,
      jobId: null,
      outcome: null,
      durationMs: null,
      executed: null,
      usedModels: null,
      fallback: null,
      executionKind: null,
      review: { accepted, edited, rejected },
    }
  }
  const jobEvent = kind === 'job_requested' || kind === 'job_terminal'
  const hasModel = !!record && typeof record === 'object' && Object.hasOwn(record, 'model')
  const keys = ['id', 'kind', 'hour']
  if (jobEvent) keys.push('job')
  if (kind === 'app_feature') keys.push('action')
  const timed =
    kind === 'app_foreground' &&
    !!record &&
    typeof record === 'object' &&
    Object.hasOwn(record, 'seconds')
  if (timed) keys.push('seconds', 'indiaDay')
  if (kind === 'reporting_gap') keys.push('count')
  if (hasModel) keys.push('model')
  const failed =
    kind === 'app_feature' &&
    ['bundle_failed', 'ocr_failed', 'import_failed'].includes((record as { action: string }).action)
  if (failed) keys.push('reason')
  const item = exact(record, keys)
  if (failed && (typeof item.reason !== 'string' || !failureReasons.has(item.reason)))
    applicationFailure(422)
  const { id, hour } = item
  if (
    typeof id !== 'string' ||
    !uuid.test(id) ||
    typeof kind !== 'string' ||
    (!jobEvent && !kinds.has(kind)) ||
    typeof hour !== 'number' ||
    !Number.isSafeInteger(hour) ||
    hour > currentHour + 1 ||
    hour < Math.floor(cutoff / HOUR)
  )
    applicationFailure(422)
  const model = item.model
  if (
    hasModel &&
    (kind === 'job_requested' ||
      kind === 'reporting_gap' ||
      kind === 'app_foreground' ||
      kind === 'app_feature' ||
      !modelTier(model))
  )
    applicationFailure(422)
  const droppedEvents = item.count
  if (
    kind === 'reporting_gap' &&
    (typeof droppedEvents !== 'number' ||
      !Number.isInteger(droppedEvents) ||
      droppedEvents < 1 ||
      droppedEvents > 4_294_967_295)
  )
    applicationFailure(422)
  const modelId = modelTier(model) ? modelsByTier[model] : modelsByTier.essential
  const base = {
    id,
    kind,
    hour,
    modelId,
    usedModels: null,
    fallback: null,
    executionKind: null,
    droppedEvents: typeof droppedEvents === 'number' ? droppedEvents : null,
  }
  if (kind === 'app_feature') {
    if (typeof item.action !== 'string' || !appActions.has(item.action)) applicationFailure(422)
    return {
      ...base,
      modelId: 'app',
      jobId: null,
      feature: item.action,
      reason: typeof item.reason === 'string' ? item.reason : null,
      outcome: null,
      durationMs: null,
      executed: null,
    }
  }
  if (timed) {
    const seconds = item.seconds
    const day = item.indiaDay
    // 18:00 UTC straddles midnight in India. Keep the day without collecting precise timestamps.
    if (
      typeof seconds !== 'number' ||
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > 63 ||
      typeof day !== 'number' ||
      (day !== indiaDay(hour * HOUR) && day !== indiaDay((hour + 1) * HOUR - 1))
    )
      applicationFailure(422)
    return {
      ...base,
      jobId: null,
      feature: null,
      outcome: null,
      durationMs: seconds * 1000,
      executed: null,
      foregroundSeconds: seconds,
      day,
    }
  }
  if (!jobEvent)
    return { ...base, jobId: null, feature: null, outcome: null, durationMs: null, executed: null }
  const terminal = kind === 'job_terminal'
  const fields = terminal
    ? ['jobId', 'feature', 'outcome', 'durationMs', 'executed']
    : ['jobId', 'feature']
  if (terminal && item.job && typeof item.job === 'object') {
    for (const field of ['usedModels', 'fallback', 'executionKind']) {
      if (Object.hasOwn(item.job, field)) fields.push(field)
    }
  }
  const { jobId, feature, outcome, durationMs, executed, usedModels, fallback, executionKind } =
    exact(item.job, fields)
  if (
    typeof jobId !== 'string' ||
    !uuid.test(jobId) ||
    typeof feature !== 'string' ||
    !features.has(feature)
  )
    applicationFailure(422)
  if (!terminal) return { ...base, jobId, feature, outcome: null, durationMs: null, executed: null }
  const local = executionKind === 'deterministic' || executionKind === 'cached'
  if (
    typeof outcome !== 'string' ||
    !outcomes.has(outcome) ||
    typeof durationMs !== 'number' ||
    !Number.isSafeInteger(durationMs) ||
    durationMs < 0 ||
    durationMs > 86_400_000 ||
    typeof executed !== 'boolean' ||
    (outcome === 'deferred' && executed) ||
    (fallback !== undefined && typeof fallback !== 'boolean') ||
    (executionKind !== undefined && !local) ||
    (!local && !modelFeatures.has(feature)) ||
    (local &&
      (!(
        localFeatures.has(feature) ||
        (executionKind === 'cached' && factsFeatures.includes(feature))
      ) ||
        executed ||
        hasModel ||
        usedModels !== undefined ||
        fallback !== undefined))
  )
    applicationFailure(422)
  let confirmedModels: string | null = null
  if (usedModels !== undefined) {
    if (
      !executed ||
      !Array.isArray(usedModels) ||
      !usedModels.length ||
      usedModels.length > Object.keys(modelsByTier).length ||
      !usedModels.every(modelTier) ||
      new Set(usedModels).size !== usedModels.length ||
      !hasModel ||
      !modelTier(model) ||
      !usedModels.includes(model)
    )
      applicationFailure(422)
    confirmedModels = JSON.stringify(
      usedModels.map((tier) => modelsByTier[tier as keyof typeof modelsByTier]),
    )
  }
  return {
    ...base,
    jobId,
    feature,
    outcome,
    durationMs,
    executed: Number(executed),
    executionKind: local ? executionKind : null,
    usedModels: confirmedModels,
    fallback: typeof fallback === 'boolean' ? Number(fallback) : null,
  }
}

export async function updateAiReporting(
  db: Client,
  userId: string,
  accountId: string,
  data: Record<string, unknown>,
  fromAccountPortal = false,
) {
  const now = Date.now()
  const cutoff = now - reportingRetention
  const currentHour = Math.floor(now / HOUR)
  const account = (
    await db.execute({
      sql: 'SELECT 1 FROM account_membership WHERE account_id = ? AND user_id = ?',
      args: [accountId, userId],
    })
  ).rows[0]
  if (!account) applicationFailure(403)
  if (data.action === 'delete' || (fromAccountPortal && data.action === 'withdraw')) {
    exact(data, ['action', 'accountId'])
    const deleting = data.action === 'delete'
    const scopedInstallations =
      'SELECT id FROM ai_reporting_installation WHERE account_id = ? AND user_id = ?'
    await db.batch(
      [
        {
          sql: `INSERT INTO ai_reporting_opt_out (account_id,user_id,updated_at) VALUES (?,?,?)
            ON CONFLICT(account_id,user_id) DO UPDATE SET updated_at=excluded.updated_at`,
          args: [accountId, userId, now],
        },
        ...(deleting
          ? [
              ...['day', 'total'].map((t) => ({
                sql: `DELETE FROM desktop_activity_${t} WHERE installation_id IN (${scopedInstallations})`,
                args: [accountId, userId],
              })),
              {
                sql: 'UPDATE ai_reporting_installation SET first_reported_at=NULL,first_opened_at=NULL,app_version=NULL,app_platform=NULL,state_sequence=NULL,state_received_at=NULL,first_matter_seen_at=NULL,matters=NULL,matters_archived=NULL,matters_ever_created=NULL,documents=NULL,pages=NULL,bundles=NULL WHERE account_id=? AND user_id=?',
                args: [accountId, userId],
              },
              ...['daily_usage', 'model_attempt', 'event', 'gpu_check'].map((table) => ({
                sql: `DELETE FROM ai_reporting_${table} WHERE installation_id IN (${scopedInstallations})`,
                args: [accountId, userId],
              })),
              {
                sql: `${clearInventorySnapshot} WHERE account_id=? AND user_id=? AND inventory_received_at IS NOT NULL`,
                args: [accountId, userId],
              },
            ]
          : []),
        {
          sql: `UPDATE ai_reporting_installation SET enabled=0,diagnostics=0,feature_activity=0,
            consent_version=consent_version+1,updated_at=?,ingest_hour=0,ingest_batches=0,rejected_events=0,
            last_reported_at=CASE WHEN ? THEN NULL ELSE last_reported_at END WHERE account_id=? AND user_id=?`,
          args: [now, Number(deleting), accountId, userId],
        },
        ...(fromAccountPortal
          ? [
              {
                sql: `INSERT INTO audit_event (id,account_id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
            VALUES (?,?,?,?,'ai_reporting',?,'{}',?)`,
                args: [
                  randomUUID(),
                  accountId,
                  userId,
                  deleting ? 'ai_reporting.deleted' : 'ai_reporting.withdrawn',
                  userId,
                  now,
                ],
              },
            ]
          : []),
      ],
      'write',
    )
    return deleting ? { deleted: true } : { withdrawn: true }
  }
  if (fromAccountPortal) applicationFailure(422)
  if (typeof data.installationId !== 'string' || !uuid.test(data.installationId))
    applicationFailure(422)
  const installation = data.installationId
  if (data.action === 'enroll_usage') {
    exact(data, ['action', 'accountId', 'installationId'])
    const {
      rows: [state],
    } = await db.execute({
      sql: `INSERT INTO ai_reporting_installation
          (id,account_id,user_id,enabled,diagnostics,feature_activity,consent_version,updated_at,enrollment_source)
        SELECT ?1,?2,?3,1,1,1,
          CASE WHEN EXISTS(SELECT 1 FROM ai_reporting_opt_out WHERE account_id=?2 AND user_id=?3) THEN 2 ELSE 1 END,
          ?4,'required'
        WHERE EXISTS (SELECT 1 FROM account_membership WHERE account_id=?2 AND user_id=?3)
        ON CONFLICT(id) DO UPDATE SET enabled=1,diagnostics=1,feature_activity=1,
          consent_version=consent_version+CASE WHEN enabled=1 AND diagnostics=1 AND feature_activity=1 THEN 0 ELSE 1 END,
          updated_at=excluded.updated_at,enrollment_source='required'
        WHERE account_id=excluded.account_id AND user_id=excluded.user_id
        RETURNING consent_version`,
      args: [installation, accountId, userId, now],
    })
    if (!state) applicationFailure(403)
    return {
      enabled: true,
      diagnostics: true,
      featureActivity: true,
      consentVersion: Number(state.consent_version),
    }
  }
  if (data.action === 'enroll') {
    exact(data, ['action', 'accountId', 'installationId'])
    await db.execute({
      sql: `WITH choices AS (
          SELECT COALESCE(MIN(CASE WHEN enabled=1 THEN diagnostics ELSE 0 END),1) AS diagnostics,
                 COALESCE(MIN(CASE WHEN enabled=1 THEN feature_activity ELSE 0 END),1) AS feature_activity
          FROM ai_reporting_installation WHERE account_id=?2 AND user_id=?3
        ) INSERT INTO ai_reporting_installation
          (id,account_id,user_id,enabled,diagnostics,feature_activity,consent_version,updated_at,enrollment_source)
        SELECT ?1,?2,?3,1,diagnostics,feature_activity,1,?4,'default' FROM choices
        WHERE (diagnostics=1 OR feature_activity=1)
          AND NOT EXISTS (SELECT 1 FROM ai_reporting_opt_out WHERE account_id=?2 AND user_id=?3)
          AND EXISTS (SELECT 1 FROM account_membership WHERE account_id=?2 AND user_id=?3)
        ON CONFLICT(id) DO NOTHING`,
      args: [installation, accountId, userId, now],
    })
    // The installation ID is stable across retries, including a lost first response.
    const {
      rows: [state],
    } = await db.execute({
      sql: `SELECT i.enabled,i.diagnostics,i.feature_activity,i.consent_version,i.enrollment_source
        FROM ai_reporting_installation i JOIN account_membership m
          ON m.account_id=i.account_id AND m.user_id=i.user_id
        WHERE i.id=? AND i.account_id=? AND i.user_id=?`,
      args: [installation, accountId, userId],
    })
    const enabled = state?.enabled === 1
    return {
      enabled,
      diagnostics: enabled && state?.diagnostics === 1,
      featureActivity: enabled && state?.feature_activity === 1,
      consentVersion: enabled ? Number(state?.consent_version) : 0,
      defaultEnrollment: enabled && state?.enrollment_source === 'default',
    }
  }
  if (data.action === 'consent') {
    const declaresFeatureActivity = Object.hasOwn(data, 'featureActivity')
    const declaresDiagnostics = Object.hasOwn(data, 'diagnostics')
    const checksVersion = Object.hasOwn(data, 'expectedConsentVersion')
    const explicitChoice = Object.hasOwn(data, 'explicitChoice')
    const keys = ['action', 'accountId', 'installationId', 'enabled']
    if (declaresFeatureActivity) keys.push('featureActivity')
    if (declaresDiagnostics) keys.push('diagnostics')
    if (checksVersion) keys.push('expectedConsentVersion')
    if (explicitChoice) keys.push('explicitChoice')
    exact(data, keys)
    const diagnostics = declaresDiagnostics ? data.diagnostics : data.enabled
    const expected = data.expectedConsentVersion
    if (
      typeof data.enabled !== 'boolean' ||
      (declaresFeatureActivity && typeof data.featureActivity !== 'boolean') ||
      typeof diagnostics !== 'boolean' ||
      data.enabled !== (diagnostics || data.featureActivity === true) ||
      (explicitChoice && (data.explicitChoice !== true || !data.enabled || checksVersion)) ||
      (checksVersion &&
        (typeof expected !== 'number' || !Number.isSafeInteger(expected) || expected < 1))
    )
      applicationFailure(422)
    const result = await db.execute({
      sql: `INSERT INTO ai_reporting_installation (id, account_id, user_id, enabled, diagnostics, feature_activity, consent_version, updated_at, enrollment_source)
      SELECT ?1,?2,?3,?4,?5,?6,1,?7,CASE WHEN ?4=1 THEN 'explicit' ELSE 'legacy' END WHERE
        (?8 IS NULL AND (?4=0 OR ?9=1 OR NOT EXISTS (
          SELECT 1 FROM ai_reporting_opt_out WHERE account_id=?2 AND user_id=?3
        ))) OR (?8 IS NOT NULL AND EXISTS (
          SELECT 1 FROM ai_reporting_installation WHERE id=?1 AND account_id=?2 AND user_id=?3 AND
            ((consent_version=?8 AND enabled>=?4 AND diagnostics>=?5 AND feature_activity>=?6)
              OR (enabled=?4 AND diagnostics=?5 AND feature_activity=?6))
        )) ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled,
        diagnostics = excluded.diagnostics, feature_activity = excluded.feature_activity,
        consent_version = consent_version + CASE WHEN enabled = excluded.enabled AND
          diagnostics = excluded.diagnostics AND feature_activity = excluded.feature_activity THEN 0 ELSE 1 END,
        enrollment_source = CASE WHEN ?9=1 THEN 'explicit' ELSE enrollment_source END,
        updated_at = excluded.updated_at
      WHERE account_id = excluded.account_id AND user_id = excluded.user_id
        AND enrollment_source <> 'required'
      RETURNING enabled, diagnostics, feature_activity, consent_version`,
      args: [
        installation,
        accountId,
        userId,
        Number(data.enabled),
        Number(diagnostics),
        Number(data.featureActivity === true),
        now,
        typeof expected === 'number' ? expected : null,
        Number(explicitChoice),
      ],
    })
    if (!result.rows[0]) applicationFailure(403)
    return {
      enabled: result.rows[0].enabled === 1,
      consentVersion: Number(result.rows[0].consent_version),
      ...(declaresDiagnostics ? { diagnostics: result.rows[0].diagnostics === 1 } : {}),
      ...(declaresFeatureActivity
        ? { featureActivity: result.rows[0].feature_activity === 1 }
        : {}),
    }
  }
  const partialAck = data.partialAck === true
  const reportKeys = ['action', 'accountId', 'installationId', 'consentVersion', 'events']
  exact(data, partialAck ? [...reportKeys, 'partialAck'] : reportKeys)
  if (
    data.action !== 'report' ||
    typeof data.consentVersion !== 'number' ||
    !Number.isSafeInteger(data.consentVersion) ||
    data.consentVersion < 1 ||
    !Array.isArray(data.events) ||
    data.events.length < 1 ||
    data.events.length > EVENTS_PER_BATCH
  )
    applicationFailure(422)
  const version = data.consentVersion
  const charge = await db.execute({
    sql: `UPDATE ai_reporting_installation AS i SET
        ingest_batches=CASE WHEN ingest_hour=?1 THEN MIN(ingest_batches+1,?2+1) ELSE 1 END,
        rejected_events=CASE WHEN ingest_hour=?1 THEN rejected_events ELSE 0 END,
        ingest_hour=?1
      WHERE i.id=?3 AND i.account_id=?4 AND i.user_id=?5 AND i.consent_version=?6 AND i.enabled=1
        AND EXISTS (SELECT 1 FROM account_membership m WHERE m.account_id=i.account_id AND m.user_id=i.user_id)
      RETURNING ingest_batches`,
    args: [currentHour, REPORT_BATCHES_PER_HOUR, installation, accountId, userId, version],
  })
  if (!charge.rows[0]) applicationFailure(403)
  if (Number(charge.rows[0].ingest_batches) > REPORT_BATCHES_PER_HOUR) applicationFailure(429)
  const events: ReturnType<typeof eventData>[] = []
  const rejected = new Set<string>()
  for (const record of data.events) {
    try {
      events.push(eventData(record, currentHour, cutoff))
    } catch (error) {
      const id = (record as { id?: unknown } | null)?.id
      if (
        !partialAck ||
        !(error instanceof ApplicationError) ||
        error.code !== 'INVALID_INPUT' ||
        typeof id !== 'string' ||
        !uuid.test(id)
      )
        throw error
      rejected.add(id)
    }
  }
  const tx = await db.transaction('write')
  const accepted: string[] = []
  try {
    const consent = await tx.execute({
      sql: `SELECT i.feature_activity,i.diagnostics FROM ai_reporting_installation i
        JOIN account_membership m ON m.account_id=i.account_id AND m.user_id=i.user_id
        WHERE i.id = ? AND i.account_id = ? AND i.user_id = ? AND i.consent_version = ? AND i.enabled = 1`,
      args: [installation, accountId, userId, version],
    })
    const currentConsent = consent.rows[0]
    if (
      !currentConsent ||
      data.events.some((event) => {
        if (event?.kind === 'reporting_gap') return false
        const isFeature = [
          'app_feature',
          'app_state',
          'job_requested',
          'job_terminal',
          'model_attempt',
          'review_counts',
        ].includes(event?.kind)
        return isFeature ? currentConsent.feature_activity !== 1 : currentConsent.diagnostics !== 1
      })
    )
      applicationFailure(403)
    const aggregateDays = configuredAggregateRetention()
    await tx.batch(reportingRetentionWrites(now, aggregateDays))
    for (const item of events) {
      if ('stateValues' in item && item.stateValues) {
        await tx.execute({
          sql: `UPDATE ai_reporting_installation SET state_received_at=?1,state_sequence=?2,app_version=?3,app_platform=?4,first_opened_at=coalesce(first_opened_at,case when not exists(
            select 1 from ai_reporting_opt_out o where o.user_id=ai_reporting_installation.user_id
            and o.account_id=ai_reporting_installation.account_id and o.updated_at>=?5) then ?5 end),
 first_matter_seen_at=coalesce(first_matter_seen_at,case when ?6>0 or ?7>0 or ?8>0 then ?1 end),
 matters=coalesce(?6,matters),matters_archived=coalesce(?7,matters_archived),matters_ever_created=coalesce(?8,matters_ever_created),documents=coalesce(?9,documents),pages=coalesce(?10,pages),bundles=coalesce(?11,bundles) WHERE id=?12 AND (state_sequence IS NULL OR state_sequence<?2)`,
          args: [now, ...item.stateValues, installation],
        })
        accepted.push(item.id)
        continue
      }
      if ('gpuCheck' in item) {
        await tx.execute({
          sql: `INSERT INTO ai_reporting_gpu_check (installation_id,id,hour,received_at,report)
            VALUES (?,?,?,?,?) ON CONFLICT(installation_id,id) DO NOTHING`,
          args: [installation, item.id, item.hour, now, JSON.stringify(item.report)],
        })
        accepted.push(item.id)
        continue
      }
      if ('inventory' in item) {
        let allowedInventory = true
        for (const release of item.releases) {
          if (
            release.releaseSha256 !== modelReleases[release.model] &&
            !(await approvedRelease(tx, release.releaseSha256, release.modelId))
          ) {
            allowedInventory = false
            break
          }
        }
        if (!allowedInventory) {
          if (!partialAck) applicationFailure(422)
          rejected.add(item.id)
          continue
        }
        await tx.execute({
          sql: `UPDATE ai_reporting_installation SET inventory_consent_version=?2,
              inventory_sequence=?3, inventory_hour=?4, inventory_received_at=?5,
              inventory_ai_enabled=?6, inventory_platform=?7, inventory_releases=?8
            WHERE id=?1 AND (inventory_consent_version IS NULL OR ?2 > inventory_consent_version OR
              (?2 = inventory_consent_version AND ?3 > inventory_sequence AND ?4 >= inventory_hour))`,
          args: [
            installation,
            version,
            item.sequence,
            item.hour,
            now,
            Number(item.aiEnabled),
            item.platform,
            JSON.stringify(
              item.releases.map(({ modelId, releaseSha256 }) => ({ modelId, releaseSha256 })),
            ),
          ],
        })
        accepted.push(item.id)
        continue
      }
      if ('attempt' in item) {
        if (!item.baselineRelease) {
          if (!(await approvedRelease(tx, item.releaseSha256, item.modelId))) {
            if (!partialAck) applicationFailure(422)
            rejected.add(item.id)
            continue
          }
        }
        await tx.execute({
          sql: `INSERT OR IGNORE INTO ai_reporting_model_attempt
            (installation_id,id,job_id,feature,model_id,release_sha256,backend,outcome,
             hour,received_at,duration_ms,load_ms,loaded,inference_ms,prompt_tokens,generated_tokens)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            installation,
            item.id,
            item.jobId,
            item.feature,
            item.modelId,
            item.releaseSha256,
            item.backend,
            item.outcome,
            item.hour,
            now,
            item.durationMs,
            item.loadMs,
            item.loaded,
            item.inferenceMs,
            item.promptTokens,
            item.generatedTokens,
          ],
        })
        accepted.push(item.id)
        continue
      }
      const saved = await tx.execute({
        sql: `INSERT OR IGNORE INTO ai_reporting_event
          (installation_id, id, model_id, kind, hour, received_at, job_id, feature, outcome, duration_ms, executed, used_models, fallback, execution_kind,
           review_accepted, review_edited, review_rejected, dropped_events,reason)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          installation,
          item.id,
          item.modelId,
          item.kind,
          item.hour,
          now,
          item.jobId,
          item.feature,
          item.outcome,
          item.durationMs,
          item.executed,
          item.usedModels,
          item.fallback,
          item.executionKind,
          'review' in item ? (item.review?.accepted ?? null) : null,
          'review' in item ? (item.review?.edited ?? null) : null,
          'review' in item ? (item.review?.rejected ?? null) : null,
          'droppedEvents' in item ? item.droppedEvents : null,
          'reason' in item ? item.reason : null,
        ],
      })
      accepted.push(item.id)
      const action =
        item.kind === 'app_feature'
          ? item.feature
          : item.kind === 'app_foreground'
            ? 'foregroundSeconds' in item
              ? 'foreground_seconds'
              : 'active_hour'
            : item.kind === 'job_requested'
              ? 'ai_requested'
              : item.kind === 'job_terminal' && item.outcome === 'failed'
                ? 'ai_failed'
                : null
      if (saved.rowsAffected === 1 && action) {
        const amount = 'foregroundSeconds' in item ? item.foregroundSeconds : 1
        const activityDay = 'foregroundSeconds' in item ? item.day : indiaDay(item.hour * HOUR)
        await tx.execute({
          sql: 'INSERT INTO desktop_activity_day(installation_id,action,count,day) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET count=count+excluded.count',
          args: [installation, action, amount, activityDay],
        })
        await tx.execute({
          sql: 'INSERT INTO desktop_activity_total(installation_id,action,count,first_at,last_at) VALUES (?,?,?,?4,?4) ON CONFLICT DO UPDATE SET count=count+excluded.count,first_at=min(first_at,excluded.first_at),last_at=max(last_at,excluded.last_at)',
          args: [installation, action, amount, item.hour * HOUR],
        })
      }
      const day = Math.floor(item.hour / 24)
      if (
        saved.rowsAffected === 1 &&
        item.kind !== 'app_feature' &&
        item.feature &&
        day >= firstReportingDay(now, aggregateDays)
      ) {
        await tx.execute({
          sql: `INSERT INTO ai_reporting_daily_usage
            (installation_id,day,feature,requested,terminal,executed,completed,partial,cancelled,deferred,failed,fallback,deterministic,cached,
             review_accepted,review_edited,review_rejected)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(installation_id,day,feature) DO UPDATE SET
              requested=requested+excluded.requested, terminal=terminal+excluded.terminal,
              executed=executed+excluded.executed, completed=completed+excluded.completed,
              partial=partial+excluded.partial, cancelled=cancelled+excluded.cancelled,
              deferred=deferred+excluded.deferred, failed=failed+excluded.failed,
              fallback=fallback+excluded.fallback, deterministic=deterministic+excluded.deterministic, cached=cached+excluded.cached,
              review_accepted=review_accepted+excluded.review_accepted, review_edited=review_edited+excluded.review_edited,
              review_rejected=review_rejected+excluded.review_rejected`,
          args: [
            installation,
            day,
            item.feature,
            Number(item.kind === 'job_requested'),
            Number(item.kind === 'job_terminal'),
            item.executed ?? 0,
            Number(item.outcome === 'completed'),
            Number(item.outcome === 'partial'),
            Number(item.outcome === 'cancelled'),
            Number(item.outcome === 'deferred'),
            Number(item.outcome === 'failed'),
            item.fallback ?? 0,
            Number(item.outcome === 'completed' && item.executionKind === 'deterministic'),
            Number(item.outcome === 'completed' && item.executionKind === 'cached'),
            'review' in item ? (item.review?.accepted ?? 0) : 0,
            'review' in item ? (item.review?.edited ?? 0) : 0,
            'review' in item ? (item.review?.rejected ?? 0) : 0,
          ],
        })
      }
    }
    for (const id of accepted) rejected.delete(id)
    if (accepted.length) {
      await tx.execute({
        sql: 'UPDATE ai_reporting_installation SET last_reported_at=?1,first_reported_at=coalesce(first_reported_at,?1) WHERE id=?2',
        args: [now, installation],
      })
    }
    if (rejected.size) {
      await tx.execute({
        sql: 'UPDATE ai_reporting_installation SET rejected_events=rejected_events+? WHERE id=? AND ingest_hour=?',
        args: [rejected.size, installation, currentHour],
      })
    }
    await tx.commit()
  } catch (error) {
    await tx.rollback()
    throw error
  }
  return { accepted, ...(rejected.size ? { rejected: [...rejected] } : {}) }
}

export async function readOwnAiReporting(db: Client, userId: string, accountId: string) {
  const { rows } = await db.execute({
    sql: `SELECT i.id, i.enabled, i.diagnostics, i.feature_activity, i.enrollment_source, i.last_reported_at
      FROM ai_reporting_installation i JOIN account_membership m
        ON m.account_id=i.account_id AND m.user_id=i.user_id
      WHERE i.account_id=? AND i.user_id=? ORDER BY i.last_reported_at DESC, i.id`,
    args: [accountId, userId],
  })
  return rows.map((row) => ({
    id: String(row.id),
    enabled: row.enabled === 1,
    diagnostics: row.enabled === 1 && row.diagnostics === 1,
    featureActivity: row.enabled === 1 && row.feature_activity === 1,
    enrollmentSource: String(row.enrollment_source),
    lastReport: row.last_reported_at === null ? null : Number(row.last_reported_at),
  }))
}

export async function hasAiReportingOptOut(db: Client, userId: string, accountId: string) {
  const { rows } = await db.execute({
    sql: 'SELECT 1 FROM ai_reporting_opt_out WHERE account_id=? AND user_id=?',
    args: [accountId, userId],
  })
  return rows.length > 0
}

const customerComputers =
  '(SELECT * FROM ai_reporting_installation WHERE user_id NOT IN (SELECT user_id FROM staff_access))'
async function readAttemptMetrics(
  db: Client,
  boundary: number,
  cutoff: number,
  installationId: string | null = null,
) {
  const attempts = await db.execute({
    sql: `WITH recent AS (
        SELECT t.* FROM ai_reporting_model_attempt t
        JOIN ${customerComputers} i ON i.id=t.installation_id
        WHERE i.enabled=1 AND i.feature_activity=1 AND t.hour>=?1 AND t.received_at>=?2
          AND (?3 IS NULL OR t.installation_id=?3)
      ), durations AS (
        SELECT model_id,release_sha256,backend,'load' AS phase,load_ms AS duration
        FROM recent WHERE loaded=1
        UNION ALL
        SELECT model_id,release_sha256,backend,'inference' AS phase,inference_ms AS duration
        FROM recent WHERE outcome='completed' AND inference_ms IS NOT NULL
      ), ranked AS (
        SELECT *,ROW_NUMBER() OVER (PARTITION BY model_id,release_sha256,backend,phase ORDER BY duration) AS position,
          COUNT(*) OVER (PARTITION BY model_id,release_sha256,backend,phase) AS samples
        FROM durations
      ), latency AS (
        SELECT model_id,release_sha256,backend,
          COUNT(CASE WHEN phase='load' THEN 1 END) AS load_samples,
          MAX(CASE WHEN phase='load' AND samples>=5 AND position=(50*samples+99)/100 THEN duration END) AS load_p50,
          MAX(CASE WHEN phase='load' AND samples>=5 AND position=(95*samples+99)/100 THEN duration END) AS load_p95,
          COUNT(CASE WHEN phase='inference' THEN 1 END) AS inference_samples,
          MAX(CASE WHEN phase='inference' AND samples>=5 AND position=(50*samples+99)/100 THEN duration END) AS inference_p50,
          MAX(CASE WHEN phase='inference' AND samples>=5 AND position=(95*samples+99)/100 THEN duration END) AS inference_p95
        FROM ranked GROUP BY model_id,release_sha256,backend
      ), counts AS (
        SELECT model_id,release_sha256,backend,COUNT(*) AS attempts,
          COUNT(load_ms) AS cold_loads, COUNT(CASE WHEN loaded=1 THEN 1 END) AS loaded,
          COUNT(inference_ms) AS executed, COUNT(CASE WHEN outcome='completed' THEN 1 END) AS completed,
          COUNT(CASE WHEN outcome='failed' THEN 1 END) AS failed,
          COUNT(CASE WHEN outcome='cancelled' THEN 1 END) AS cancelled,
          COUNT(CASE WHEN outcome='resource_pressure' THEN 1 END) AS pressure,
          COUNT(CASE WHEN outcome='timed_out' THEN 1 END) AS timed_out
        FROM recent GROUP BY model_id,release_sha256,backend
      ), metrics AS (SELECT * FROM counts LEFT JOIN latency USING (model_id,release_sha256,backend))
      SELECT metrics.*, release.source_url FROM metrics
      LEFT JOIN ai_model release ON release.sha256=metrics.release_sha256
      ORDER BY metrics.model_id,metrics.release_sha256,metrics.backend`,
    args: [boundary, cutoff, installationId],
  })
  return attempts.rows.map((row) => ({
    model: String(row.model_id),
    artifactId: reportedArtifactId(row.release_sha256, row.source_url),
    release: String(row.release_sha256),
    backend: String(row.backend),
    attempts: Number(row.attempts),
    coldLoads: Number(row.cold_loads),
    loaded: Number(row.loaded),
    executed: Number(row.executed),
    completed: Number(row.completed),
    failed: Number(row.failed),
    cancelled: Number(row.cancelled),
    pressure: Number(row.pressure),
    timedOut: Number(row.timed_out),
    loadSamples: Number(row.load_samples ?? 0),
    loadP50: row.load_p50 === null ? null : Number(row.load_p50),
    loadP95: row.load_p95 === null ? null : Number(row.load_p95),
    inferenceSamples: Number(row.inference_samples ?? 0),
    inferenceP50: row.inference_p50 === null ? null : Number(row.inference_p50),
    inferenceP95: row.inference_p95 === null ? null : Number(row.inference_p95),
  }))
}

async function readDesktopUsage(
  db: Client,
  boundary: number,
  now: number,
  identity?: { accountId: string; userId: string },
) {
  const {
    rows: [row],
  } = await db.execute({
    sql: `SELECT COUNT(DISTINCT i.user_id) AS users,
        COUNT(DISTINCT e.hour) AS foreground_hours,
        COUNT(DISTINCT e.hour / 24) AS active_days,
        MAX(e.hour) AS last_hour
      FROM ai_reporting_event e JOIN ${customerComputers} i ON i.id=e.installation_id
      JOIN account_membership m ON m.account_id=i.account_id AND m.user_id=i.user_id
      WHERE e.kind='app_foreground' AND i.enabled=1 AND e.hour>=? AND e.received_at>=?
        AND e.hour<=? AND (? IS NULL OR (i.account_id=? AND i.user_id=?))`,
    args: [
      boundary,
      now - reportingRetention,
      Math.floor(now / HOUR),
      identity?.accountId ?? null,
      identity?.accountId ?? null,
      identity?.userId ?? null,
    ],
  })
  return {
    users: Number(row?.users ?? 0),
    foregroundHours: Number(row?.foreground_hours ?? 0),
    activeDays: Number(row?.active_days ?? 0),
    lastActivity: row?.last_hour == null ? null : Number(row.last_hour) * HOUR,
  }
}

export async function readAiReportUsage(db: Client, days: number) {
  const now = Date.now()
  const day = firstReportingDay(now, days)
  const boundary = day * 24
  const today = firstReportingDay(now, 1)
  const featureStart = Math.max(day, firstReportingDay(now, configuredAggregateRetention()))
  const report = await db.execute({
    sql: `SELECT d.feature,
           SUM(d.requested) AS requested, SUM(d.terminal) AS terminal,
           SUM(d.executed) AS executed,
           COUNT(DISTINCT CASE WHEN d.requested>0 OR d.terminal>0 THEN i.user_id END) AS users,
           COUNT(DISTINCT CASE WHEN d.executed>0 THEN i.user_id END) AS model_users,
           COUNT(DISTINCT CASE WHEN d.executed>0 THEN i.account_id END) AS active_accounts,
           SUM(d.completed) AS completed, SUM(d.partial) AS partial,
           SUM(d.cancelled) AS cancelled, SUM(d.deferred) AS deferred,
           SUM(d.failed) AS failed, SUM(d.fallback) AS fallback,
           SUM(d.deterministic) AS deterministic, SUM(d.cached) AS cached,
           SUM(d.review_accepted) AS review_accepted, SUM(d.review_edited) AS review_edited,
           SUM(d.review_rejected) AS review_rejected
      FROM ai_reporting_daily_usage d JOIN ${customerComputers} i ON i.id=d.installation_id
     WHERE i.enabled=1 AND i.feature_activity=1 AND d.day>=?
     GROUP BY feature ORDER BY feature`,
    args: [featureStart],
  })
  // Count people once across devices. Keep app actions out of AI job totals.
  const actions = await db.execute({
    sql: `SELECT e.feature, COUNT(*) AS actions, COUNT(DISTINCT i.user_id) AS users
      FROM ai_reporting_event e JOIN ${customerComputers} i ON i.id=e.installation_id
      WHERE e.kind='app_feature' AND i.enabled=1 AND i.feature_activity=1
        AND e.hour BETWEEN ? AND ? AND e.received_at>=?
      GROUP BY e.feature ORDER BY actions DESC,e.feature`,
    args: [boundary, Math.floor(now / HOUR), now - reportingRetention],
  })
  // Never join attempts to daily totals. One job can have several model attempts.
  const tokenUsage = await db.execute({
    sql: `SELECT a.feature, a.model_id, COUNT(*) AS attempts, COUNT(a.prompt_tokens) AS measured,
        SUM(a.prompt_tokens) AS prompt, SUM(a.generated_tokens) AS generated
      FROM ai_reporting_model_attempt a JOIN ${customerComputers} i ON i.id=a.installation_id
      WHERE i.enabled=1 AND i.feature_activity=1 AND a.inference_ms IS NOT NULL
        AND a.model_id<>? AND a.hour BETWEEN ? AND ? AND a.received_at>=?
      GROUP BY a.feature,a.model_id ORDER BY SUM(a.prompt_tokens+a.generated_tokens) DESC,a.feature,a.model_id`,
    args: [modelsByTier.search, boundary, Math.floor(now / HOUR), now - reportingRetention],
  })
  const models = await db.execute({
    sql: `WITH recent AS (
        SELECT e.*,i.account_id,i.feature_activity FROM ai_reporting_event e
          JOIN ${customerComputers} i ON i.id=e.installation_id
         WHERE i.enabled=1 AND e.received_at>=?2
      ), snapshots AS (
        SELECT id AS installation_id,account_id,inventory_releases AS releases
        FROM ${customerComputers}
        WHERE enabled=1 AND inventory_received_at>=?2 AND inventory_hour>=?3
      ), legacy_inventory AS (
        SELECT installation_id,model_id, account_id, kind, ROW_NUMBER() OVER
         (PARTITION BY installation_id,model_id ORDER BY hour DESC,received_at DESC,rowid DESC) AS position
        FROM (SELECT r.*,e.rowid FROM recent r JOIN ai_reporting_event e
                    ON e.installation_id=r.installation_id AND e.id=r.id)
        WHERE kind IN ('installed','removed')
          AND installation_id NOT IN (SELECT installation_id FROM snapshots)
      ), inventory AS (
        SELECT snapshots.installation_id,snapshots.account_id,json_extract(release.value,'$.modelId') AS model_id
          FROM snapshots JOIN json_each(snapshots.releases) release
        UNION SELECT installation_id, account_id, model_id FROM legacy_inventory WHERE position=1 AND kind='installed'
      ), participation AS (
        SELECT recent.*,model.value AS used_model
        FROM recent JOIN json_each(COALESCE(recent.used_models,json_array(recent.model_id))) model
        WHERE recent.feature_activity=1 AND recent.executed=1 AND recent.hour>=?1
      ), usage AS (
        SELECT used_model AS model_id,COUNT(*) AS jobs,COUNT(DISTINCT account_id) AS accounts,
          COUNT(CASE WHEN outcome='completed' THEN 1 END) AS completed
        FROM participation GROUP BY used_model
      ), timing AS (
        SELECT model_id,duration_ms,
          ROW_NUMBER() OVER (PARTITION BY model_id ORDER BY duration_ms) AS position,
          COUNT(*) OVER (PARTITION BY model_id) AS samples
        FROM recent WHERE feature_activity=1 AND executed=1 AND hour>=?1 AND duration_ms IS NOT NULL
          AND (used_models IS NULL OR json_array_length(used_models)=1)
      ), latency AS (
        SELECT model_id,MAX(samples) AS samples,
          MAX(CASE WHEN samples>=5 AND position=(50*samples+99)/100 THEN duration_ms END) AS p50,
          MAX(CASE WHEN samples>=5 AND position=(95*samples+99)/100 THEN duration_ms END) AS p95
        FROM timing GROUP BY model_id
      ), known AS (
        SELECT DISTINCT model_id FROM recent WHERE kind NOT IN ('job_requested','review_counts','reporting_gap','app_foreground','app_feature') AND execution_kind IS NULL
        UNION SELECT used_model AS model_id FROM participation
        UNION SELECT model_id FROM inventory
      )
      SELECT known.model_id,
        (SELECT COUNT(*) FROM inventory WHERE model_id=known.model_id) AS installations,
        (SELECT COUNT(DISTINCT account_id) FROM inventory WHERE model_id=known.model_id) AS installed_accounts,
        (SELECT COUNT(*) FROM recent WHERE kind='test_passed' AND hour>=?1 AND model_id=known.model_id) AS passed,
        (SELECT COUNT(*) FROM recent WHERE kind='test_failed' AND hour>=?1 AND model_id=known.model_id) AS failed,
        (SELECT COUNT(*) FROM recent WHERE kind='resource_wait' AND hour>=?1 AND model_id=known.model_id) AS deferred,
        COALESCE(usage.jobs,0) AS jobs,COALESCE(usage.accounts,0) AS accounts,COALESCE(usage.completed,0) AS completed,
        COALESCE(latency.samples,0) AS samples, latency.p50, latency.p95
      FROM known LEFT JOIN usage ON usage.model_id=known.model_id
                 LEFT JOIN latency ON latency.model_id=known.model_id
      ORDER BY known.model_id`,
    args: [boundary, now - reportingRetention, Math.floor((now - reportingRetention) / HOUR)],
  })
  const releases = await db.execute({
    sql: `WITH inventory AS (SELECT json_extract(release.value,'$.modelId') AS model_id,
          json_extract(release.value,'$.releaseSha256') AS sha256,
          COUNT(*) AS installations, COUNT(DISTINCT i.account_id) AS accounts
       FROM ${customerComputers} i JOIN json_each(i.inventory_releases) release
       WHERE i.enabled=1 AND i.inventory_received_at>=? AND i.inventory_hour>=?
       GROUP BY model_id,sha256)
       SELECT inventory.*, r.source_url FROM inventory
       LEFT JOIN ai_model r ON r.sha256=inventory.sha256
       ORDER BY inventory.model_id,inventory.sha256`,
    args: [now - reportingRetention, Math.floor((now - reportingRetention) / HOUR)],
  })
  const coverage = (
    await db.execute({
      sql: `WITH states AS (
        SELECT account_id, MAX(enabled) AS enabled,
          MAX(CASE WHEN enabled=1 THEN last_reported_at END) AS last_report
        FROM ${customerComputers} GROUP BY account_id
      ), activity AS (
        SELECT i.account_id,i.user_id,MAX(e.hour) AS last_hour FROM ai_reporting_event e
        JOIN ${customerComputers} i ON i.id=e.installation_id
        WHERE i.enabled=1 AND i.feature_activity=1 AND e.executed=1 AND e.received_at>=?1
          AND e.hour>=MIN(?2,?3,?4) GROUP BY i.account_id,i.user_id
      ) SELECT
      (SELECT COUNT(*) FROM customer_account) AS accounts,
      (SELECT COUNT(*) FROM states WHERE enabled=1) AS enabled,
      (SELECT COUNT(*) FROM states WHERE enabled=0) AS disabled,
      (SELECT COUNT(*) FROM states WHERE last_report>=?1) AS reported,
      (SELECT COUNT(*) FROM states WHERE last_report>=?5) AS reporting,
      (SELECT COUNT(*) FROM states WHERE last_report<?5) AS offline,
      (SELECT COUNT(*) FROM customer_account a LEFT JOIN states s ON s.account_id=a.id
        WHERE s.account_id IS NULL OR (s.enabled=1 AND s.last_report IS NULL)) AS never_reported,
      (SELECT COUNT(DISTINCT account_id) FROM ${customerComputers}
        WHERE enabled=1 AND diagnostics=1 AND inventory_ai_enabled=1 AND inventory_received_at>=?1) AS ai_enabled,
      (SELECT COUNT(DISTINCT account_id) FROM activity WHERE last_hour>=?2) AS active,
      (SELECT COUNT(DISTINCT user_id) FROM activity WHERE last_hour>=?2) AS active_users,
      (SELECT COUNT(DISTINCT account_id) FROM activity WHERE last_hour>=?3) AS active_seven_days,
      (SELECT COUNT(DISTINCT account_id) FROM activity WHERE last_hour>=?4) AS active_thirty_days`,
      args: [
        now - reportingRetention,
        boundary,
        firstReportingDay(now, 7) * 24,
        firstReportingDay(now, 30) * 24,
        now - 7 * 24 * HOUR,
      ],
    })
  ).rows[0]
  const health = await db.execute({
    sql: `WITH recent AS (
          SELECT e.kind,e.hour,e.received_at,e.dropped_events FROM ai_reporting_event e
          JOIN ${customerComputers} i ON i.id=e.installation_id
          WHERE i.enabled=1 AND e.hour>=?1 AND e.received_at>=?2
          ), receipt AS (
            SELECT hour,received_at FROM recent
            UNION ALL SELECT a.hour,a.received_at FROM ai_reporting_model_attempt a
              JOIN ${customerComputers} i ON i.id=a.installation_id
              WHERE i.enabled=1 AND i.feature_activity=1 AND a.hour>=?1 AND a.received_at>=?2
            UNION ALL SELECT inventory_hour,inventory_received_at FROM ${customerComputers}
              WHERE enabled=1 AND inventory_hour>=?1 AND inventory_received_at>=?2
          )
          SELECT kind AS signal,COUNT(*) AS count FROM recent
          WHERE kind IN (SELECT value FROM json_each(?3)) GROUP BY kind
          UNION ALL SELECT 'reporting_gap',COALESCE(SUM(dropped_events),0) FROM recent WHERE kind='reporting_gap'
          UNION ALL SELECT 'received_delayed',COUNT(*) FROM receipt WHERE received_at-hour*3600000>=7200000
          UNION ALL SELECT 'rejected_current_hour',COALESCE(SUM(rejected_events),0)
            FROM ${customerComputers} WHERE enabled=1 AND ingest_hour=?4`,
    args: [
      boundary,
      now - reportingRetention,
      JSON.stringify(['installed', 'test_failed', 'resource_wait', ...transferSignals]),
      Math.floor(now / HOUR),
    ],
  })
  const [dailyFeatures, dailyHealth] = await db.batch(
    [
      {
        sql: `SELECT d.day, d.feature, SUM(d.requested) AS requested, SUM(d.terminal) AS terminal,
            SUM(d.failed) AS failed
          FROM ai_reporting_daily_usage d
          JOIN ${customerComputers} i ON i.id=d.installation_id
          WHERE i.enabled=1 AND i.feature_activity=1 AND d.day BETWEEN ?1 AND ?2
          GROUP BY d.day, d.feature`,
        args: [featureStart, today],
      },
      {
        sql: `WITH failures AS (
          SELECT e.hour, CASE WHEN e.kind='test_failed' THEN 'self_test' ELSE 'download' END AS source
          FROM ai_reporting_event e JOIN ${customerComputers} i ON i.id=e.installation_id
          WHERE i.enabled=1 AND e.received_at>=?1 AND e.hour BETWEEN ?2 AND ?3
            AND e.kind IN ('test_failed','download_network','download_storage','download_integrity',
              'download_source','download_policy','download_failed')
          UNION ALL
          SELECT a.hour, 'runtime' FROM ai_reporting_model_attempt a
          JOIN ${customerComputers} i ON i.id=a.installation_id
          WHERE i.enabled=1 AND i.feature_activity=1 AND a.received_at>=?1 AND a.hour BETWEEN ?2 AND ?3
            AND a.outcome IN ('failed','timed_out')
        )
        SELECT CAST(hour / 24 AS INTEGER) AS day,
          SUM(source='download') AS download, SUM(source='self_test') AS self_test,
          SUM(source='runtime') AS runtime
        FROM failures GROUP BY CAST(hour / 24 AS INTEGER)`,
        args: [now - reportingRetention, boundary, Math.floor(now / HOUR)],
      },
    ],
    'read',
  )
  if (!dailyFeatures || !dailyHealth)
    throw new Error('AI trend queries returned incomplete results')
  const featureBreakdown = dailyFeatures.rows.map((row) => ({
    date: Number(row.day) * 24 * HOUR,
    feature: String(row.feature),
    requests: Number(row.requested),
    outcomes: Number(row.terminal),
    failures: Number(row.failed),
  }))
  const totalsByDate = new Map<number, { requests: number; outcomes: number; failures: number }>()
  for (const row of featureBreakdown) {
    const totals = totalsByDate.get(row.date) ?? { requests: 0, outcomes: 0, failures: 0 }
    totals.requests += row.requests
    totals.outcomes += row.outcomes
    totals.failures += row.failures
    totalsByDate.set(row.date, totals)
  }
  const healthByDay = new Map(dailyHealth.rows.map((row) => [Number(row.day), row]))

  return {
    days,
    refreshedAt: now,
    trends: {
      featureBreakdown,
      featureDays: Array.from({ length: today - featureStart + 1 }, (_, index) => {
        const date = (featureStart + index) * 24 * HOUR
        return { date, ...(totalsByDate.get(date) ?? { requests: 0, outcomes: 0, failures: 0 }) }
      }),
      healthDays: Array.from({ length: today - day + 1 }, (_, index) => {
        const date = day + index
        const row = healthByDay.get(date)
        return {
          date: date * 24 * HOUR,
          downloadFailures: Number(row?.download ?? 0),
          selfTestFailures: Number(row?.self_test ?? 0),
          runtimeFailures: Number(row?.runtime ?? 0),
        }
      }),
    },
    desktop: await readDesktopUsage(db, boundary, now),
    appActions: actions.rows.map((row) => ({
      feature: String(row.feature),
      actions: Number(row.actions),
      users: Number(row.users),
    })),
    tokenUsage: tokenUsage.rows.map((row) => ({
      feature: String(row.feature),
      model: String(row.model_id),
      attempts: Number(row.attempts),
      measured: Number(row.measured),
      prompt: row.prompt === null ? null : Number(row.prompt),
      generated: row.generated === null ? null : Number(row.generated),
    })),
    health: health.rows.map((row) => ({ signal: String(row.signal), count: Number(row.count) })),
    healthAlerts: await readAiHealthAlerts(db, boundary),
    releases: releases.rows.map((row) => ({
      model: String(row.model_id),
      artifactId: reportedArtifactId(row.sha256, row.source_url),
      sha256: String(row.sha256),
      installations: Number(row.installations),
      accounts: Number(row.accounts),
    })),
    attempts: await readAttemptMetrics(db, boundary, now - reportingRetention),
    coverage: {
      accounts: Number(coverage?.accounts ?? 0),
      enabled: Number(coverage?.enabled ?? 0),
      reported: Number(coverage?.reported ?? 0),
      active: Number(coverage?.active ?? 0),
      activeUsers: Number(coverage?.active_users ?? 0),
      aiEnabled: Number(coverage?.ai_enabled ?? 0),
      reporting: Number(coverage?.reporting ?? 0),
      disabled: Number(coverage?.disabled ?? 0),
      neverReported: Number(coverage?.never_reported ?? 0),
      offline: Number(coverage?.offline ?? 0),
      activeSevenDays: Number(coverage?.active_seven_days ?? 0),
      activeThirtyDays: Number(coverage?.active_thirty_days ?? 0),
      droppedEvents: Number(health.rows.find((row) => row.signal === 'reporting_gap')?.count ?? 0),
    },
    models: models.rows.map((row) => ({
      model: String(row.model_id),
      installations: Number(row.installations),
      installedAccounts: Number(row.installed_accounts),
      passed: Number(row.passed),
      failed: Number(row.failed),
      deferred: Number(row.deferred),
      jobs: Number(row.jobs),
      accounts: Number(row.accounts),
      completed: Number(row.completed),
      samples: Number(row.samples),
      p50: row.p50 === null ? null : Number(row.p50),
      p95: row.p95 === null ? null : Number(row.p95),
    })),
    features: report.rows.map((row) => ({
      feature: String(row.feature),
      requested: Number(row.requested),
      terminal: Number(row.terminal),
      executed: Number(row.executed),
      fallback: Number(row.fallback),
      deterministic: Number(row.deterministic),
      cached: Number(row.cached),
      reviewAccepted: Number(row.review_accepted),
      reviewEdited: Number(row.review_edited),
      reviewRejected: Number(row.review_rejected),
      activeAccounts: Number(row.active_accounts),
      users: Number(row.users),
      modelUsers: Number(row.model_users),
      completed: Number(row.completed),
      partial: Number(row.partial),
      cancelled: Number(row.cancelled),
      deferred: Number(row.deferred),
      failed: Number(row.failed),
    })),
  }
}

export function aiReportingFilters(query: Record<string, unknown>) {
  const select = (value: unknown, allowed: (value: string) => boolean) => {
    if (value === undefined || value === '') return null
    if (typeof value !== 'string' || !allowed(value)) applicationFailure(422)
    return value
  }
  const model =
    typeof query.model === 'string' ? canonicalModelRegistryId(query.model) : query.model
  return {
    accountId: select(query.account, (value) => /^[A-Za-z0-9_-]{1,72}$/.test(value)),
    feature: select(
      query.feature,
      (value) => features.has(value) || reviewFeatures.has(value) || value === 'background_facts',
    ),
    model: select(model, (value) => Object.values(modelsByTier).some((id) => id === value)),
    release: select(query.release, (value) => digest.test(value)),
    platform: select(query.platform, (value) => platforms.has(value)),
    state: select(query.state, (value) => ['enabled', 'disabled', 'never'].includes(value)),
  }
}

export async function readAiReports(
  db: Client,
  actor: string,
  page = 1,
  days = 30,
  filters = aiReportingFilters({}),
) {
  const now = Date.now()
  await db.execute({
    sql: `INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
    VALUES (?, ?, 'ai_reporting.read', 'ai_reporting', 'installations', '{}', ?)`,
    args: [randomUUID(), actor, now],
  })
  const rows = await db.execute({
    sql: `SELECT i.id, i.account_id, i.enabled, u.name AS advocate, a.name AS account,
    NULLIF(MAX(COALESCE(MAX(e.received_at),0),CASE WHEN i.inventory_received_at>=?1 THEN i.inventory_received_at ELSE 0 END,COALESCE((
      SELECT MAX(recent.received_at) FROM ai_reporting_model_attempt recent
        WHERE recent.installation_id=i.id AND recent.received_at >= ?1),0)),0) AS last_report,
    (SELECT latest.kind FROM ai_reporting_event latest WHERE latest.installation_id = i.id
      AND latest.kind IN ('installed', 'removed') AND latest.received_at >= ?1 ORDER BY latest.hour DESC, latest.received_at DESC, latest.rowid DESC LIMIT 1) AS setup,
    (SELECT latest.kind FROM ai_reporting_event latest WHERE latest.installation_id = i.id
      AND latest.kind IN ('test_passed', 'test_failed', 'resource_wait') AND latest.received_at >= ?1 ORDER BY latest.hour DESC, latest.received_at DESC, latest.rowid DESC LIMIT 1) AS diagnostic
    FROM ai_reporting_installation i JOIN user u ON i.user_id = u.id JOIN customer_account a ON i.account_id = a.id
    LEFT JOIN ai_reporting_event e ON e.installation_id = i.id AND e.received_at >= ?1
    WHERE (?3 IS NULL OR i.account_id=?3)
      AND (?4 IS NULL OR (i.inventory_received_at>=?1 AND i.inventory_platform=?4))
      AND (?5 IS NULL OR EXISTS (SELECT 1 FROM ai_reporting_event f
        WHERE f.installation_id=i.id AND f.feature=?5 AND f.received_at>=?1 AND f.hour>=?8)
        OR EXISTS (SELECT 1 FROM ai_reporting_model_attempt m
          WHERE m.installation_id=i.id AND m.feature=?5 AND m.received_at>=?1 AND m.hour>=?8))
      AND (?6 IS NULL OR EXISTS (SELECT 1 FROM json_each(i.inventory_releases) r
        WHERE i.inventory_received_at>=?1 AND json_extract(r.value,'$.modelId')=?6)
        OR EXISTS (SELECT 1 FROM ai_reporting_model_attempt m WHERE m.installation_id=i.id AND m.model_id=?6 AND m.hour>=?8 AND m.received_at>=?1)
        OR EXISTS (SELECT 1 FROM ai_reporting_event m WHERE m.installation_id=i.id AND m.model_id=?6
          AND m.kind IN ('installed','removed') AND m.received_at>=?1))
      AND (?7 IS NULL OR EXISTS (SELECT 1 FROM json_each(i.inventory_releases) r
        WHERE i.inventory_received_at>=?1 AND json_extract(r.value,'$.releaseSha256')=?7)
        OR EXISTS (SELECT 1 FROM ai_reporting_model_attempt m WHERE m.installation_id=i.id AND m.release_sha256=?7 AND m.hour>=?8 AND m.received_at>=?1))
    GROUP BY i.id HAVING (i.enabled = 1 OR last_report IS NOT NULL)
      AND (?9 IS NULL OR (?9='enabled' AND i.enabled=1)
           OR (?9='disabled' AND i.enabled=0) OR (?9='never' AND i.enabled=1 AND last_report IS NULL))
    ORDER BY last_report DESC, i.id LIMIT 100 OFFSET ?2`,
    args: [
      now - reportingRetention,
      (page - 1) * 100,
      filters.accountId,
      filters.platform,
      filters.feature,
      filters.model,
      filters.release,
      firstReportingDay(now, days) * 24,
      filters.state,
    ],
  })
  return rows.rows.map((row) => ({
    id: String(row.id),
    accountId: String(row.account_id),
    enabled: row.enabled === 1,
    advocate: String(row.advocate),
    account: String(row.account),
    lastReport: row.last_report === null ? null : Number(row.last_report),
    setup: row.setup === null ? null : String(row.setup),
    diagnostic: row.diagnostic === null ? null : String(row.diagnostic),
  }))
}

export async function readAiInstallation(db: Client, actor: string, id: string, days: number) {
  if (!uuid.test(id)) applicationFailure(404)
  const now = Date.now()
  const cutoff = now - reportingRetention
  const installation = (
    await db.execute({
      sql: `SELECT i.enabled,i.account_id,i.user_id,u.name AS advocate,a.name AS account
          FROM ai_reporting_installation i JOIN user u ON u.id=i.user_id
          JOIN customer_account a ON a.id=i.account_id
          WHERE i.id=?1 AND (i.enabled=1
            OR EXISTS (SELECT 1 FROM ai_reporting_event e WHERE e.installation_id=i.id AND e.received_at>=?2)
            OR i.inventory_received_at>=?2
            OR EXISTS (SELECT 1 FROM ai_reporting_model_attempt m WHERE m.installation_id=i.id AND m.received_at>=?2))`,
      args: [id, cutoff],
    })
  ).rows[0]
  if (!installation) applicationFailure(404)
  await db.execute({
    sql: `INSERT INTO audit_event
          (id,actor_user_id,event_type,subject_type,subject_id,event_detail,created_at)
         VALUES (?,?,'ai_reporting.read','ai_reporting_installation',?,'{}',?)`,
    args: [randomUUID(), actor, id, now],
  })
  const rows = await db.execute({
    sql: `SELECT (hour/24)*24 AS day,model_id,feature,kind,outcome,execution_kind,COUNT(*) AS count,
           SUM(review_accepted) AS review_accepted, SUM(review_edited) AS review_edited, SUM(review_rejected) AS review_rejected
          FROM ai_reporting_event WHERE installation_id=? AND hour>=? AND received_at>=? AND kind NOT IN ('app_foreground','app_feature')
          GROUP BY day,model_id,feature,kind,outcome,execution_kind ORDER BY day DESC LIMIT 500`,
    args: [id, Math.floor((now - days * 24 * HOUR) / HOUR), cutoff],
  })
  const { rows: inventory } = await db.execute({
    sql: `SELECT i.inventory_hour AS hour,i.inventory_received_at AS received_at,
        i.inventory_ai_enabled AS ai_enabled,i.inventory_platform AS platform,r.source_url,
        json_extract(release.value,'$.modelId') AS model_id,
        json_extract(release.value,'$.releaseSha256') AS sha256
      FROM ai_reporting_installation i LEFT JOIN json_each(i.inventory_releases) release ON 1
      LEFT JOIN ai_model r ON r.sha256=json_extract(release.value,'$.releaseSha256')
      WHERE i.id=? AND i.inventory_received_at>=? AND i.inventory_hour>=? ORDER BY release.key`,
    args: [id, cutoff, Math.floor(cutoff / HOUR)],
  })
  const accountId = String(installation.account_id)
  const userId = String(installation.user_id)
  const boundary = firstReportingDay(now, days)
  const desktop = await readDesktopUsage(db, boundary * 24, now, { accountId, userId })
  const { rows: features } = await db.execute({
    sql: `SELECT d.feature, SUM(d.requested) AS requested, SUM(d.terminal) AS terminal,
        SUM(d.executed) AS executed, SUM(d.completed) AS completed, SUM(d.failed) AS failed
      FROM ai_reporting_daily_usage d JOIN ai_reporting_installation i ON i.id=d.installation_id
      WHERE i.account_id=? AND i.user_id=? AND i.enabled=1 AND i.feature_activity=1 AND d.day>=?
      GROUP BY d.feature ORDER BY requested DESC, d.feature`,
    args: [
      accountId,
      userId,
      Math.max(boundary, firstReportingDay(now, configuredAggregateRetention())),
    ],
  })
  const snapshot = inventory[0]
  return {
    desktop,
    features: features.map((row) => ({
      feature: String(row.feature),
      requested: Number(row.requested),
      terminal: Number(row.terminal),
      executed: Number(row.executed),
      completed: Number(row.completed),
      failed: Number(row.failed),
    })),
    advocate: String(installation.advocate),
    account: String(installation.account),
    enabled: installation.enabled === 1,
    inventory: snapshot
      ? {
          reportedAt: Number(snapshot.hour) * HOUR,
          receivedAt: Number(snapshot.received_at),
          aiEnabled: snapshot.ai_enabled === 1,
          platform: String(snapshot.platform),
          releases: inventory
            .filter((row) => row.sha256 !== null)
            .map((row) => ({
              modelId: String(row.model_id),
              releaseSha256: String(row.sha256),
              artifactId: reportedArtifactId(row.sha256, row.source_url),
            })),
        }
      : null,
    attempts: await readAttemptMetrics(db, Math.floor((now - days * 24 * HOUR) / HOUR), cutoff, id),
    activity: rows.rows.map((row) => ({
      day: Number(row.day) * HOUR,
      model: String(row.model_id),
      feature: row.feature === null ? null : String(row.feature),
      kind: String(row.kind),
      outcome: row.outcome === null ? null : String(row.outcome),
      executionKind: row.execution_kind === null ? null : String(row.execution_kind),
      review:
        row.kind === 'review_counts'
          ? {
              accepted: Number(row.review_accepted),
              edited: Number(row.review_edited),
              rejected: Number(row.review_rejected),
            }
          : null,
      count: Number(row.count),
    })),
  }
}
