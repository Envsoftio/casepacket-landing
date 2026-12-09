import { randomUUID } from 'node:crypto'
import type { Client, Row } from '@libsql/client'
import {
  artifactModelId,
  builtInAiModels,
  modelRegistryIds,
  type BuiltInModelTier,
} from './ai-models.ts'
import { applicationFailure } from './application-error.ts'

interface ModelArtifact {
  url: string
  revision: string
  bytes: number
  sha256: string
  license: string
}

export interface AdminAiModel {
  id: string
  artifactId: string
  name: string
  displayName: string
  mode: string
  tier: BuiltInModelTier | null
  artifact: ModelArtifact
  publishedArtifact?: ModelArtifact
  published: boolean
  hasDraft: boolean
  minimumRamGiB: number | null
  hostBudgetGiB: number | null
  downloads: boolean | null
  version: number
}

function builtInArtifact(model: (typeof builtInAiModels)[number]['model']): ModelArtifact {
  return {
    url: `${model.source}/resolve/${model.revision}/${model.filename}`,
    revision: model.revision,
    bytes: model.bytes,
    sha256: model.sha256,
    license: model.license,
  }
}

function storedArtifact(record: Row): ModelArtifact {
  return {
    url: String(record.artifact_url),
    revision: String(record.artifact_revision),
    bytes: Number(record.artifact_bytes),
    sha256: String(record.artifact_sha256),
    license: String(record.artifact_license),
  }
}

function releaseArtifact(record: Row): ModelArtifact {
  return {
    url: String(record.source_url),
    revision: String(record.revision),
    bytes: Number(record.bytes),
    sha256: String(record.sha256),
    license: String(record.license),
  }
}

const desktopReleases = `SELECT sha256, model_id, source_revision AS revision, bytes, source_url,
  license, desktop_tier, desktop_name, desktop_published_at, revoked,
  row_number() OVER (PARTITION BY model_id ORDER BY desktop_published_at DESC, rowid DESC) AS release_rank
  FROM ai_model
  WHERE record_type = 'release' AND desktop_published_at IS NOT NULL
    AND (desktop_tier = 'search' OR (desktop_tier IS NOT NULL
      AND replace(lower(source_url), '_', '-') GLOB '*[-.]q8-0.gguf'))`

export const desktopModelNames = {
  essential: 'CasePacket AI Lite',
  balanced: 'CasePacket AI Core',
  advanced: 'CasePacket AI Plus',
  professional: 'CasePacket AI Pro',
  search: 'CasePacket AI Search',
} satisfies Record<BuiltInModelTier, string>

export async function publishedModelCatalog(db: Client, includeModelIds = false) {
  const { rows } = await db.execute(`WITH releases AS (${desktopReleases})
    SELECT r.desktop_tier AS tier, r.revision, r.bytes, r.sha256,
      r.source_url AS url, r.release_rank = 1 AND coalesce(v.state, 'published') = 'published'
        AND coalesce(m.downloads_enabled, 0) = 1 AS download_enabled
    FROM releases r LEFT JOIN ai_model m ON m.id = r.model_id
    LEFT JOIN ai_catalog_variant v ON v.sha256 = r.sha256 AND v.platform = 'macos-arm64'
      AND v.channel = 'stable' AND v.backend = CASE WHEN r.desktop_tier = 'search' THEN 'cpu' ELSE 'metal' END
    WHERE r.revoked = 0
    ORDER BY r.desktop_published_at DESC, r.sha256`)
  return {
    version: 2,
    models: rows.flatMap(({ tier, revision, bytes, sha256, url, download_enabled }) => {
      if (!desktopTier(tier)) return []
      return [
        {
          tier,
          ...(includeModelIds ? { model_id: artifactModelId(String(url)) } : {}),
          name: desktopModelNames[tier],
          revision,
          bytes,
          sha256,
          url,
          download_enabled: download_enabled === 1,
        },
      ]
    }),
  }
}

export async function listAiModels(db: Client): Promise<AdminAiModel[]> {
  const [metadata, releases] = await db.batch(
    [
      `SELECT id, name, mode, revision, artifact_url, artifact_revision, artifact_bytes,
        artifact_sha256, artifact_license, downloads_enabled FROM ai_model
        WHERE record_type = 'model' ORDER BY name, id`,
      `SELECT * FROM (${desktopReleases}) WHERE release_rank = 1`,
    ],
    'read',
  )
  if (!metadata || !releases) throw new Error('Incomplete model registry query')
  const records = new Map(metadata.rows.map((row) => [String(row.id), row]))
  const published = new Map(releases.rows.map((row) => [String(row.model_id), row]))
  const models: AdminAiModel[] = builtInAiModels.map(({ tier, label, model }) => {
    const id = modelRegistryIds[tier]
    const modelRecord = records.get(id)
    const record = modelRecord?.revision === 0 ? undefined : modelRecord
    records.delete(id)
    const release = published.get(id)
    const approved = release ? releaseArtifact(release) : builtInArtifact(model)
    const artifact = record?.artifact_url ? storedArtifact(record) : approved
    const name = String(record?.name ?? release?.desktop_name ?? model.name)
    const editedArtifact = JSON.stringify(artifact) !== JSON.stringify(approved)
    return {
      id,
      artifactId: artifactModelId(artifact.url),
      name,
      displayName: desktopModelNames[tier],
      mode: String(record?.mode ?? label),
      tier,
      artifact,
      publishedArtifact: editedArtifact && release ? approved : undefined,
      published: !!release,
      hasDraft: !release || editedArtifact || name !== release.desktop_name,
      minimumRamGiB: model.minimumRamGiB,
      hostBudgetGiB: model.hostBudgetGiB,
      downloads:
        modelRecord?.downloads_enabled == null ? null : modelRecord.downloads_enabled === 1,
      version: Number(record?.revision ?? 0),
    }
  })
  for (const [id, record] of records) {
    if (record.revision === 0) continue
    const release = published.get(id)
    const artifact = storedArtifact(record)
    const approved = release ? releaseArtifact(release) : undefined
    const editedArtifact = JSON.stringify(artifact) !== JSON.stringify(approved)
    const tier = desktopTier(release?.desktop_tier) ? release.desktop_tier : null
    const name = String(record.name)
    models.push({
      id,
      artifactId: artifactModelId(artifact.url),
      name,
      displayName: tier ? desktopModelNames[tier] : name,
      mode: String(record.mode),
      tier,
      artifact,
      publishedArtifact: editedArtifact ? approved : undefined,
      published: !!release,
      hasDraft: editedArtifact || record.name !== release?.desktop_name,
      minimumRamGiB: null,
      hostBudgetGiB: null,
      downloads: record.downloads_enabled == null ? null : record.downloads_enabled === 1,
      version: Number(record.revision),
    })
  }
  return models
}

function field(value: unknown, max: number) {
  if (typeof value !== 'string') applicationFailure(422)
  const text = value.trim()
  if (!text || text.length > max || /[\p{Cc}\p{Cf}]/u.test(text)) applicationFailure(422)
  return text
}

function artifactFields(value: unknown): ModelArtifact {
  if (!value || typeof value !== 'object' || Array.isArray(value)) applicationFailure(422)
  const { url, revision, bytes, sha256, license } = value as Record<string, unknown>
  const source = URL.parse(field(url, 500))
  if (
    !source ||
    source.protocol !== 'https:' ||
    source.username ||
    source.password ||
    source.search ||
    source.hash ||
    !source.pathname.endsWith('.gguf') ||
    typeof bytes !== 'number' ||
    !Number.isSafeInteger(bytes) ||
    bytes <= 0
  )
    applicationFailure(422)
  const checksum = field(sha256, 64).toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(checksum)) applicationFailure(422)
  return {
    url: source.href,
    revision: field(revision, 100),
    bytes,
    sha256: checksum,
    license: field(license, 80),
  }
}

const gib = 2 ** 30
const maximumModelBytes = {
  essential: 2 * gib,
  balanced: 5 * gib,
  advanced: 10 * gib,
  professional: 30 * gib,
  search: gib / 2,
} satisfies Record<BuiltInModelTier, number>

export function desktopTier(value: unknown): value is BuiltInModelTier {
  return typeof value === 'string' && Object.hasOwn(maximumModelBytes, value)
}

export function validatePublication(artifact: ModelArtifact, tier: BuiltInModelTier) {
  const url = new URL(artifact.url)
  if (
    url.origin !== 'https://huggingface.co' ||
    !/^[a-f0-9]{40}$/.test(artifact.revision) ||
    !url.pathname.includes(`/resolve/${artifact.revision}/`) ||
    artifact.bytes < 4 ||
    artifact.bytes > maximumModelBytes[tier]
  ) {
    applicationFailure(422)
  }
}

export async function changeAiModel(db: Client, actor: string, input: Record<string, unknown>) {
  const id = field(input.id, 80)
  if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id)) applicationFailure(422)
  const builtInEntry = builtInAiModels.find(({ tier }) => modelRegistryIds[tier] === id)
  const builtIn = builtInEntry?.model
  const action = input.action
  if (action !== 'create' && action !== 'edit' && action !== 'downloads') applicationFailure(422)
  if (action === 'downloads' && typeof input.enabled !== 'boolean') applicationFailure(422)
  const now = Date.now()
  const tx = await db.transaction('write')
  try {
    const record = (await tx.execute({ sql: 'SELECT * FROM ai_model WHERE id = ?', args: [id] }))
      .rows[0]
    const existing = record?.revision === 0 ? undefined : record
    if (action === 'create' ? builtIn || existing : !builtIn && !existing) {
      applicationFailure(action === 'create' ? 409 : 404)
    }
    let event: string
    const eventDetail = '{}'
    if (action === 'downloads') {
      const enabled = Number(input.enabled)
      const result = await tx.execute({
        sql: `INSERT INTO ai_model
          (id, name, mode, revision, downloads_enabled, downloads_updated_at, downloads_updated_by_user_id)
          VALUES (?, '', '', 0, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
          downloads_enabled = excluded.downloads_enabled, downloads_updated_at = excluded.downloads_updated_at,
          downloads_updated_by_user_id = excluded.downloads_updated_by_user_id
          WHERE ai_model.downloads_enabled IS NOT excluded.downloads_enabled`,
        args: [id, enabled, now, actor],
      })
      if (!result.rowsAffected) {
        await tx.commit()
        return { id }
      }
      event = enabled ? 'ai_model.enable_downloads' : 'ai_model.disable_downloads'
    } else {
      const version = Number(existing?.revision ?? 0)
      if (action === 'edit' && input.version !== version) applicationFailure(409)
      const name = field(input.name, 80)
      const mode = field(input.mode, 40)
      let artifact = existing?.artifact_url ? storedArtifact(existing) : null
      if (!builtIn || Object.hasOwn(input, 'artifact')) {
        artifact = artifactFields(input.artifact)
      }
      await tx.execute({
        sql: `INSERT INTO ai_model (id, name, mode, artifact_url, artifact_revision, artifact_bytes,
          artifact_sha256, artifact_license, revision) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET name = excluded.name, mode = excluded.mode,
          artifact_url = excluded.artifact_url, artifact_revision = excluded.artifact_revision,
          artifact_bytes = excluded.artifact_bytes, artifact_sha256 = excluded.artifact_sha256,
          artifact_license = excluded.artifact_license, revision = excluded.revision`,
        args: [
          id,
          name,
          mode,
          artifact?.url ?? null,
          artifact?.revision ?? null,
          artifact?.bytes ?? null,
          artifact?.sha256 ?? null,
          artifact?.license ?? null,
          version + 1,
        ],
      })
      event = action === 'create' ? 'ai_model.create' : 'ai_model.edit'
    }
    await tx.execute({
      sql: `INSERT INTO audit_event (id, actor_user_id, event_type, subject_type, subject_id, event_detail, created_at)
        VALUES (?, ?, ?, 'ai_model', ?, ?, ?)`,
      args: [randomUUID(), actor, event, id, eventDetail, now],
    })
    await tx.commit()
    return { id }
  } catch (error) {
    await tx.rollback()
    throw error
  }
}
