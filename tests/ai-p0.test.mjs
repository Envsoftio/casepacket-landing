import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import {
  aiBalancedModel,
  aiModel,
  aiSearchModel,
  builtInAiModels,
  modelAvailability,
  modelCatalog,
  modelRegistryIds,
} from '../server/utils/ai-models.ts'
import { changeCatalogVariant, publishedVariantCatalog } from '../server/utils/ai-catalog.ts'
import { runAiHealthAlerts } from '../lib/ai-health-alerts.ts'
import { fetchAiArtifactMetadata } from '../server/utils/ai-artifact-metadata.ts'
import {
  changeAiModel,
  listAiModels,
  publishedModelCatalog,
} from '../server/utils/ai-model-registry.ts'
import { expireAiReports } from '../lib/ai-reporting-retention.ts'
import {
  aiReportingFilters,
  hasAiReportingOptOut,
  readAiReports,
  readAiInstallation,
  readAiReportUsage,
  readOwnAiReporting,
  reportingRetention,
  updateAiReporting,
} from '../server/utils/ai-reporting.ts'

const essentialQ4 = {
  id: 'qwen3.5-2b-q4-k-m',
  sha256: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
}

async function database(t, migrationsFolder = './drizzle') {
  const db = createClient({ url: 'file::memory:' })
  t.after(() => db.close())
  await migrate(drizzle(db), { migrationsFolder })
  await db.batch(
    [
      "INSERT INTO user (id,email,name) VALUES ('u','u@example.test','Verified advocate'), ('other','other@example.test','Other advocate')",
      "INSERT INTO customer_account (id,name,account_type,created_at) VALUES ('a','Account A','personal',1), ('b','Account B','personal',1)",
      "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES ('a','u','owner',1), ('b','other','owner',1)",
    ],
    'write',
  )
  return db
}

test('model registry preserves built-in pins and audits draft edits and download controls', async (t) => {
  const db = await database(t)
  const catalog = await modelCatalog(db)
  const defaults = await listAiModels(db)
  assert.deepEqual(
    defaults.map(({ tier }) => tier),
    ['essential', 'balanced', 'advanced', 'professional', 'search'],
  )
  assert.deepEqual(
    defaults.map(({ displayName }) => displayName),
    [
      'CasePacket AI Lite',
      'CasePacket AI Core',
      'CasePacket AI Plus',
      'CasePacket AI Pro',
      'CasePacket AI Search',
    ],
  )
  const [essential] = defaults
  assert.equal(essential.id, 'qwen3.5-2b')
  assert.equal(essential.artifactId, 'qwen3.5-2b-q8-0')
  assert.deepEqual(
    defaults.map(({ artifactId }) => artifactId),
    builtInAiModels.map(({ model }) => model.id),
  )
  const edit = { action: 'edit', id: essential.id, version: 0, name: 'Qwen 2B', mode: 'Essential' }
  const replacement = {
    url: 'https://huggingface.co/test/model/resolve/replacement/model-Q8_0.gguf',
    revision: 'replacement',
    bytes: 150_000_000,
    sha256: 'f'.repeat(64),
    license: 'MIT',
  }
  await changeAiModel(db, 'u', { ...edit, artifact: replacement })
  await assert.rejects(changeAiModel(db, 'other', edit), { code: 'CONFLICT' })
  const [saved] = await listAiModels(db)
  assert.equal(saved.name, 'Qwen 2B')
  assert.equal(saved.displayName, essential.displayName)
  assert.equal(saved.artifactId, 'model-q8-0')
  assert.deepEqual(saved.artifact, replacement)
  assert.deepEqual(saved.publishedArtifact, essential.artifact)
  assert.deepEqual(await modelCatalog(db), catalog)
  await changeAiModel(db, 'u', { ...edit, version: saved.version, mode: 'Quick review' })
  const [renamed] = await listAiModels(db)
  assert.equal(renamed.mode, 'Quick review')
  assert.deepEqual(renamed.artifact, replacement)
  await changeAiModel(db, 'u', { ...edit, version: renamed.version, artifact: essential.artifact })
  const [restored] = await listAiModels(db)
  assert.equal(restored.publishedArtifact, undefined)
  assert.deepEqual(restored.artifact, essential.artifact)

  const draft = {
    action: 'create',
    id: 'test-gguf',
    name: 'Test model',
    mode: 'Review',
    artifact: { ...essential.artifact, url: 'https://models.example.test/test.gguf' },
  }
  await assert.rejects(
    changeAiModel(db, 'u', {
      ...draft,
      artifact: { ...draft.artifact, url: `${draft.artifact.url}?token=secret` },
    }),
    { code: 'INVALID_INPUT' },
  )
  await changeAiModel(db, 'u', draft)
  await assert.rejects(changeAiModel(db, 'other', draft), { code: 'CONFLICT' })
  const draftEdit = { ...draft, action: 'edit', name: 'Renamed draft', version: 1 }
  await changeAiModel(db, 'u', draftEdit)
  const control = { action: 'downloads', id: draft.id, enabled: false }
  await changeAiModel(db, 'u', control)
  await changeAiModel(db, 'u', control)
  const updated = (await listAiModels(db)).find(({ id }) => id === draft.id)
  assert.equal(updated.name, 'Renamed draft')
  assert.equal(updated.downloads, false)
  assert.equal(updated.tier, null)
  assert.equal(updated.version, 2)
  await changeAiModel(db, 'other', { ...control, enabled: true })
  assert.equal((await listAiModels(db)).find(({ id }) => id === draft.id).downloads, true)
  const { rows } = await db.execute({
    sql: 'SELECT event_type FROM audit_event WHERE subject_id = ? ORDER BY rowid',
    args: [draft.id],
  })
  assert.deepEqual(
    rows.map(({ event_type }) => event_type),
    ['ai_model.create', 'ai_model.edit', 'ai_model.disable_downloads', 'ai_model.enable_downloads'],
  )
})

test('GGUF metadata pins a Hugging Face link without downloading the file', async (t) => {
  const revision = 'a'.repeat(40)
  const sha256 = 'b'.repeat(64)
  const source = 'https://huggingface.co/test/model'
  const request = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(null, {
        status: 302,
        headers: {
          'x-repo-commit': revision,
          'x-linked-size': '1280835840',
          'x-linked-etag': `"${sha256}"`,
          'content-length': '123',
          location: 'https://cdn.example.test/model.gguf',
        },
      }),
  )

  assert.deepEqual(
    await fetchAiArtifactMetadata(`${source}/blob/main/q4/model.gguf?download=true`),
    {
      url: `${source}/resolve/${revision}/q4/model.gguf`,
      revision,
      bytes: 1_280_835_840,
      sha256,
    },
  )
  assert.equal(request.mock.callCount(), 1)
  const [url, options] = request.mock.calls[0].arguments
  assert.equal(url, `${source}/resolve/main/q4/model.gguf`)
  assert.equal(options.method, 'HEAD')
  assert.equal(options.redirect, 'manual')

  for (const invalid of [
    'https://huggingface.co.invalid/test/model/resolve/main/model.gguf',
    'https://huggingface.co@another.example/test/model/resolve/main/model.gguf',
    'https://huggingface.co:1234/test/model/resolve/main/model.gguf',
    `${source}/resolve/main/model.gguf?token=secret`,
    `${source}/resolve/main/config.json`,
  ]) {
    await assert.rejects(fetchAiArtifactMetadata(invalid), { code: 'INVALID_INPUT' })
  }
  assert.equal(request.mock.callCount(), 1)

  request.mock.mockImplementation(
    async () =>
      new Response(null, {
        status: 307,
        headers: { 'x-repo-commit': revision, 'content-length': '10' },
      }),
  )
  await assert.rejects(fetchAiArtifactMetadata(`${source}/resolve/main/model.gguf`), {
    code: 'NOT_FOUND',
  })

  request.mock.mockImplementation(
    async () =>
      new Response(null, {
        headers: { 'x-repo-commit': revision, 'content-length': '1024', etag: `"${revision}"` },
      }),
  )
  assert.deepEqual(await fetchAiArtifactMetadata(`${source}/resolve/main/model.gguf`), {
    url: `${source}/resolve/${revision}/model.gguf`,
    revision,
    bytes: 1024,
    sha256: undefined,
  })
})

test('desktop model metadata follows the built-in download controls', async (t) => {
  const db = await database(t)
  const initial = await modelCatalog(db)
  assert.ok(initial.models.every(({ url }) => /-q8_0\.gguf$/i.test(url)))
  const legacy = await modelCatalog(db, { legacySearch: true })
  assert.deepEqual(
    legacy.models.filter(({ tier }) => tier !== 'search'),
    initial.models.filter(({ tier }) => tier !== 'search'),
  )
  assert.match(
    legacy.models.find(({ tier }) => tier === 'search').url,
    /multilingual-e5-small\.gguf$/,
  )
  assert.deepEqual(
    initial.models.map(({ tier, download_enabled }) => [tier, download_enabled]),
    builtInAiModels.map(({ tier }) => [tier, false]),
  )
  const action = { action: 'downloads', id: modelRegistryIds.balanced, enabled: true }
  await changeAiModel(db, 'u', action)
  const { models } = await modelCatalog(db)
  assert.deepEqual(
    (await modelCatalog(db, { legacySearch: true })).models
      .filter(({ download_enabled }) => download_enabled)
      .map(({ tier }) => tier),
    ['balanced'],
  )
  assert.deepEqual(
    models.filter(({ download_enabled }) => download_enabled),
    [
      {
        tier: 'balanced',
        revision: aiBalancedModel.revision,
        bytes: aiBalancedModel.bytes,
        sha256: aiBalancedModel.sha256,
        url: `${aiBalancedModel.source}/resolve/${aiBalancedModel.revision}/${aiBalancedModel.filename}`,
        download_enabled: true,
      },
    ],
  )
  await changeAiModel(db, 'u', { ...action, enabled: false })
  assert.deepEqual(await modelCatalog(db), initial)

  await changeAiModel(db, 'u', { ...action, id: modelRegistryIds.search })
  const search = (await modelCatalog(db)).models.filter(({ tier }) => tier === 'search')
  assert.deepEqual(search, [
    {
      tier: 'search',
      revision: aiSearchModel.revision,
      bytes: aiSearchModel.bytes,
      sha256: aiSearchModel.sha256,
      url: `${aiSearchModel.source}/resolve/${aiSearchModel.revision}/multilingual-e5-small-q8_0.gguf`,
      download_enabled: true,
    },
  ])

  await changeAiModel(db, 'u', { ...action, id: modelRegistryIds.essential })
  const currentOffer = await modelAvailability(db)
  assert.equal(currentOffer.enabled, true)
  assert.equal(currentOffer.model.id, 'qwen3.5-2b-q8-0')
  const withIds = await publishedModelCatalog(db, true)
  assert.deepEqual(Object.fromEntries(withIds.models.map(({ tier, name }) => [tier, name])), {
    essential: 'CasePacket AI Lite',
    balanced: 'CasePacket AI Core',
    advanced: 'CasePacket AI Plus',
    professional: 'CasePacket AI Pro',
    search: 'CasePacket AI Search',
  })
  assert.deepEqual(
    withIds.models
      .filter(({ tier }) => tier === 'essential')
      .map(({ model_id, sha256, download_enabled }) => [model_id, sha256, download_enabled]),
    [[currentOffer.model.id, currentOffer.model.sha256, true]],
  )
  assert.ok((await publishedModelCatalog(db)).models.every((model) => !('model_id' in model)))
})

test('Q8 cutover preserves existing tier settings and release-level reporting', async (t) => {
  const before = mkdtempSync(join(tmpdir(), 'casepacket-qwen-cutover-'))
  t.after(() => rmSync(before, { recursive: true }))
  cpSync('drizzle', before, { recursive: true })
  const journalPath = join(before, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
  journal.entries = journal.entries.filter(({ idx }) => idx < 44)
  writeFileSync(journalPath, JSON.stringify(journal))
  const db = await database(t, before)
  const qwen = builtInAiModels.filter(({ tier }) => tier !== 'search')
  const controls = qwen.map(({ tier }, index) => [modelRegistryIds[tier], Number(index < 2)])
  for (const [id, enabled] of controls) {
    await db.execute({
      sql: 'INSERT INTO ai_model_availability VALUES (?, ?, 23, ?)',
      args: [`${id}-q4-k-m`, enabled, 'u'],
    })
  }
  await db.batch(
    [
      `INSERT INTO ai_model (id, name, mode, revision) VALUES
        ('qwen3.5-2b-q4-k-m', 'Configured Essential', 'Review', 3)`,
      `INSERT INTO ai_model (id,name,mode,artifact_url,artifact_revision,artifact_bytes,artifact_sha256,artifact_license,revision)
        VALUES ('qwen3.5-2b','Separate draft','Review','https://huggingface.co/test/model-Q8_0.gguf',
          'fixture',8,'${'b'.repeat(64)}','MIT',1)`,
      "INSERT INTO ai_model_availability VALUES ('qwen3.5-2b', 0, 42, 'other')",
    ],
    'write',
  )
  const professional = qwen.find(({ tier }) => tier === 'professional').model
  await db.execute({
    sql: `UPDATE ai_model_release SET model_id = ?, desktop_tier = NULL, desktop_name = NULL,
      desktop_published_at = NULL WHERE sha256 = ?`,
    args: [professional.id, professional.sha256],
  })
  const now = Date.now()
  const hour = Math.floor(now / 3_600_000)
  const jobId = randomUUID()
  await db.batch(
    [
      {
        sql: `INSERT INTO ai_reporting_installation
          (id,account_id,user_id,enabled,feature_activity,consent_version,updated_at)
          VALUES ('previous-install','a','u',1,1,1,?)`,
        args: [now],
      },
      {
        sql: `INSERT INTO ai_reporting_event
          (installation_id,id,model_id,kind,hour,received_at,job_id,feature,outcome,duration_ms,executed,used_models)
          VALUES ('previous-install','event',?,'job_terminal',?,?,?,'AI-01','completed',20,1,?)`,
        args: [
          essentialQ4.id,
          hour,
          now,
          jobId,
          JSON.stringify([essentialQ4.id, `${modelRegistryIds.balanced}-q4-k-m`]),
        ],
      },
      {
        sql: `INSERT INTO ai_reporting_model_attempt
          (installation_id,id,job_id,feature,model_id,release_sha256,backend,outcome,hour,received_at,duration_ms)
          VALUES ('previous-install','attempt',?,'AI-01',?,?,'cpu','completed',?,?,20)`,
        args: [jobId, essentialQ4.id, essentialQ4.sha256, hour, now],
      },
      {
        sql: `INSERT INTO ai_reporting_inventory
          VALUES ('previous-install',1,7,?,?,1,'macos-arm64',?)`,
        args: [
          hour,
          now,
          JSON.stringify([{ modelId: essentialQ4.id, releaseSha256: essentialQ4.sha256 }]),
        ],
      },
    ],
    'write',
  )
  const migrationsFolder = './drizzle'
  await migrate(drizzle(db), { migrationsFolder })
  await migrate(drizzle(db), { migrationsFolder })

  const registry = await listAiModels(db)
  assert.equal(registry[0].name, 'Configured Essential')
  assert.equal(registry[0].version, 3)
  assert.equal(registry[0].downloads, true)
  const separate = registry.find(({ name }) => name === 'Separate draft')
  assert.match(separate.id, /^qwen3\.5-2b-custom-/)
  assert.equal(separate.downloads, false)
  assert.deepEqual(
    (
      await db.execute(
        `SELECT id AS model_id, downloads_enabled AS enabled, downloads_updated_at AS updated_at,
          downloads_updated_by_user_id AS updated_by_user_id FROM ai_model
          WHERE downloads_enabled IS NOT NULL ORDER BY id`,
      )
    ).rows.filter(
      ({ model_id }) => model_id !== separate.id && model_id !== 'ocr:paddleocr-vl-1.6',
    ),
    controls
      .map(([model_id, enabled]) => ({
        model_id,
        enabled,
        updated_at: 23,
        updated_by_user_id: 'u',
      }))
      .sort((a, b) => a.model_id.localeCompare(b.model_id)),
  )
  const { models } = await publishedModelCatalog(db, true)
  for (const { tier, model } of qwen) {
    const releases = models.filter((release) => release.tier === tier)
    assert.deepEqual(
      releases.map(({ model_id, sha256, download_enabled }) => [
        model_id,
        sha256,
        download_enabled,
      ]),
      [
        [
          model.id,
          model.sha256,
          Boolean(controls.find(([id]) => id === modelRegistryIds[tier])[1]),
        ],
      ],
    )
  }
  const usage = await readAiReportUsage(db, 30)
  assert.deepEqual(
    usage.models.map(({ model, jobs }) => [model, jobs]),
    [
      [modelRegistryIds.essential, 1],
      [modelRegistryIds.balanced, 1],
    ],
  )
  assert.deepEqual(
    usage.attempts.map(({ model, artifactId, release }) => [model, artifactId, release]),
    [[modelRegistryIds.essential, essentialQ4.id, essentialQ4.sha256]],
  )
  assert.deepEqual(
    usage.releases.map(({ model, artifactId, sha256 }) => [model, artifactId, sha256]),
    [[modelRegistryIds.essential, essentialQ4.id, essentialQ4.sha256]],
  )
  assert.equal(aiReportingFilters({ model: essentialQ4.id }).model, modelRegistryIds.essential)
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
})

test('variant metadata migration keeps Q8 publications and their compatibility routes', async (t) => {
  const before = mkdtempSync(join(tmpdir(), 'casepacket-variant-migration-'))
  t.after(() => rmSync(before, { recursive: true }))
  cpSync('drizzle', before, { recursive: true })
  const journalPath = join(before, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
  journal.entries = journal.entries.filter(({ idx }) => idx < 51)
  writeFileSync(journalPath, JSON.stringify(journal))
  const db = await database(t, before)
  const core = aiBalancedModel
  const variant = (
    await db.execute({
      sql: 'SELECT id, name, profile FROM ai_catalog_variant WHERE sha256 = ?',
      args: [core.sha256],
    })
  ).rows[0]
  const head = (await db.execute('SELECT sequence FROM ai_catalog_head WHERE id = 1')).rows[0]
  await migrate(drizzle(db), { migrationsFolder: './drizzle' })
  const published = (await publishedModelCatalog(db)).models.find(({ tier }) => tier === 'balanced')
  assert.equal(published.sha256, core.sha256)
  assert.equal(published.download_enabled, false)
  const catalog = await publishedVariantCatalog(db)
  assert.equal(catalog.sequence, head.sequence + 1)
  const migrated = catalog.releases.find(({ sha256 }) => sha256 === core.sha256)
  assert.equal(migrated.variantId, variant.id)
  assert.equal(migrated.brand, 'core')
  assert.equal(migrated.engineLabel, variant.name)
  assert.equal(migrated.contextTokens, JSON.parse(variant.profile).contextProfiles.default)
  assert.equal(migrated.quantization, 'Q8_0')
  assert.equal(migrated.legacy, true)
  assert.equal(migrated.kvBytesPerToken, null)
  assert.equal(migrated.minAvailableBytes, null)
  assert.equal(migrated.evalRunId, null)
  assert.equal(migrated.gateResults, null)
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
})

test('table consolidation guards retired data and preserves revocations and download controls', async (t) => {
  const before = mkdtempSync(join(tmpdir(), 'casepacket-ai-consolidation-'))
  t.after(() => rmSync(before, { recursive: true }))
  cpSync('drizzle', before, { recursive: true })
  const journalPath = join(before, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
  journal.entries = journal.entries.filter(({ idx }) => idx < 57)
  writeFileSync(journalPath, JSON.stringify(journal))
  const db = await database(t, before)
  await db.batch(
    [
      "INSERT INTO ai_runtime_release VALUES ('retired-digest', 'engine', 'macos-arm64', 'cpu', '13', 1)",
      "INSERT INTO ai_model_availability VALUES ('qwen3.5-2b', 1, 42, 'u')",
      {
        sql: 'INSERT INTO ai_catalog_revocation VALUES (?, ?)',
        args: [aiBalancedModel.sha256, `${aiModel.sha256}-macos-arm64`],
      },
      {
        sql: "UPDATE ai_catalog_variant SET state = 'revoked' WHERE sha256 = ?",
        args: [aiBalancedModel.sha256],
      },
    ],
    'write',
  )
  const initialHead = (await db.execute('SELECT sequence, issued_at FROM ai_catalog_head')).rows[0]
  const migrationsFolder = './drizzle'
  await assert.rejects(
    migrate(drizzle(db), { migrationsFolder }),
    /ai_runtime_release_must_be_empty/,
  )
  const runtime = (await db.execute('SELECT sha256 FROM ai_runtime_release')).rows[0]
  assert.equal(runtime.sha256, 'retired-digest')
  await db.execute('DELETE FROM ai_runtime_release')
  await migrate(drizzle(db), { migrationsFolder })
  await migrate(drizzle(db), { migrationsFolder })

  const { rows: tables } = await db.execute(
    "SELECT name FROM sqlite_schema WHERE type = 'table' AND name GLOB 'ai_*'",
  )
  assert.equal(tables.length, 10)
  assert.ok(tables.some(({ name }) => name === 'ai_reporting_gpu_check'))
  const catalog = await publishedVariantCatalog(db)
  assert.equal(catalog.sequence, initialHead.sequence)
  assert.equal(catalog.issuedAt, initialHead.issued_at)
  assert.deepEqual(catalog.revoked, [
    { sha256: aiBalancedModel.sha256, replacement: aiModel.sha256 },
  ])
  assert.ok(!catalog.releases.some(({ sha256 }) => sha256 === aiBalancedModel.sha256))
  for (const offer of [await modelCatalog(db), await publishedModelCatalog(db)]) {
    assert.ok(!offer.models.some(({ sha256 }) => sha256 === aiBalancedModel.sha256))
    assert.equal(offer.models.find(({ tier }) => tier === 'essential').download_enabled, true)
  }
  assert.ok((await modelAvailability(db)).enabled)
  const [essential] = await listAiModels(db)
  assert.equal(essential.version, 0)
  assert.equal(essential.downloads, true)

  const pause = { action: 'downloads', id: essential.id, enabled: false }
  await changeAiModel(db, 'u', pause)
  await changeAiModel(db, 'u', pause)
  const paused = await publishedVariantCatalog(db)
  assert.equal(paused.sequence, initialHead.sequence + 1)
  assert.equal(paused.releases.find(({ tier }) => tier === 'essential').download_enabled, false)
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
})

test('merging the model tables preserves complete release history and catalogue variant references', async (t) => {
  const before = mkdtempSync(join(tmpdir(), 'casepacket-ai-model-merge-'))
  t.after(() => rmSync(before, { recursive: true }))
  cpSync('drizzle', before, { recursive: true })
  const journalPath = join(before, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
  journal.entries = journal.entries.filter(({ idx }) => idx < 59)
  writeFileSync(journalPath, JSON.stringify(journal))
  const db = await database(t, before)
  await db.batch(
    [
      `INSERT INTO ai_model (id,name,mode,revision,downloads_enabled,downloads_updated_at,downloads_updated_by_user_id)
        VALUES ('qwen3.5-2b','Staff draft name','Review',3,0,123,'u')`,
      {
        sql: `INSERT INTO ai_model_release (sha256,model_id,revision,bytes,source_url,license)
          VALUES (?,'historical-id','unpublished',42,'https://example.test/draft.gguf','MIT')`,
        args: ['f'.repeat(64)],
      },
      {
        sql: 'UPDATE ai_model_release SET revoked=1,replacement_variant_id=? WHERE sha256=?',
        args: [`${aiModel.sha256}-macos-arm64`, aiBalancedModel.sha256],
      },
      {
        sql: "UPDATE ai_catalog_variant SET state='revoked' WHERE sha256=?",
        args: [aiBalancedModel.sha256],
      },
    ],
    'write',
  )
  const variants = async () =>
    (await db.execute('SELECT * FROM ai_catalog_variant ORDER BY id')).rows
  const beforeVariants = await variants()
  const beforeHistory = (await db.execute('SELECT * FROM ai_model_release ORDER BY rowid')).rows
  const {
    rows: [head],
  } = await db.execute('SELECT sequence,issued_at FROM ai_catalog_head')

  await migrate(drizzle(db), { migrationsFolder: './drizzle' })

  const { rows: history } = await db.execute(`SELECT sha256,model_id,source_revision AS revision,
    bytes,source_url,license,first_published_at,desktop_tier,desktop_name,desktop_published_at,
    revoked,replacement_variant_id FROM ai_model WHERE record_type='release' ORDER BY rowid`)
  assert.deepEqual(history, beforeHistory)
  assert.deepEqual(await variants(), beforeVariants)
  assert.deepEqual(
    (await db.execute("SELECT revision,sha256 FROM ai_model WHERE id='historical-id'")).rows,
    [{ revision: 0, sha256: null }],
  )
  const [lite] = await listAiModels(db)
  assert.equal(lite.name, 'Staff draft name')
  assert.equal(lite.displayName, 'CasePacket AI Lite')
  assert.equal(lite.downloads, false)
  assert.equal(lite.version, 3)
  const desktop = await publishedVariantCatalog(db)
  assert.equal(desktop.sequence, head.sequence)
  assert.equal(desktop.issuedAt, head.issued_at)
  assert.deepEqual(desktop.revoked, [
    { sha256: aiBalancedModel.sha256, replacement: aiModel.sha256 },
  ])
  assert.deepEqual((await db.execute('PRAGMA foreign_key_check')).rows, [])
  assert.deepEqual(
    (
      await db.execute(
        "SELECT name FROM sqlite_schema WHERE type='table' AND name='ai_model_release'",
      )
    ).rows,
    [],
  )
})

test('HTTPS catalogue publishes Q4 and Q5 and preserves independent approval and v2 revocation', async (t) => {
  const db = await database(t)
  const current = (channel) => publishedVariantCatalog(db, channel)
  const baseline = await publishedModelCatalog(db)
  const initial = await current()
  assert.equal(initial.version, 3)
  assert.equal(initial.releases.length, baseline.models.length)
  const revision = '1'.repeat(40)
  const sha256 = 'e'.repeat(64)
  const model = {
    id: 'review-fixture',
    action: 'create',
    name: 'Review fixture',
    mode: 'Review',
    artifact: {
      url: `https://huggingface.co/fixture/models/resolve/${revision}/review-Q4_K_M.gguf`,
      revision,
      bytes: 12000,
      sha256,
      license: 'MIT',
    },
  }
  await changeAiModel(db, 'u', model)
  await assert.rejects(changeAiModel(db, 'u', { id: model.id, action: 'publish' }), {
    code: 'INVALID_INPUT',
  })
  const profile = {
    action: 'catalog_draft',
    modelId: model.id,
    version: 1,
    tier: 'balanced',
    platform: 'macos-arm64',
    backend: 'metal',
    quantization: 'Q4_K_M',
    channel: 'stable',
    minimumRamGiB: 8,
    hostBudgetGiB: 4,
    gpuBudgetGiB: 1,
    contextTokens: 8192,
    engineLabel: 'Checked engine',
    kvBytesPerToken: 40960,
    minAvailableBytes: 3758096384,
    gpuMinBytes: 1073741824,
    cpuOk: false,
    minimumAppVersion: '0.1.0',
    mirrors: ['https://models.example.test'],
    reason: 'Candidate meets the review gate',
  }
  const undocumented = await changeCatalogVariant(db, 'u', { ...profile, channel: 'pilot' })
  await assert.rejects(
    changeCatalogVariant(db, 'other', {
      id: undocumented.id,
      action: 'catalog_approve',
      reason: 'Reviewed',
    }),
    { code: 'INVALID_INPUT' },
  )
  const proposal = {
    modelSha256: sha256,
    backend: 'metal',
    evalRunId: 'verified-holdout-fixture',
    gateResults: {
      key_info: 'pass',
      chronology: { status: 'fail', reason: 'Missed date accuracy target.' },
      matter_summary: 'map_reduce',
    },
  }
  for (const gateProposal of [
    { ...proposal, modelSha256: 'a'.repeat(64) },
    { ...proposal, backend: 'cpu' },
    { ...proposal, gateResults: { directions: 'map_reduce' } },
    { ...proposal, evalRunId: '' },
  ]) {
    await assert.rejects(changeCatalogVariant(db, 'u', { ...profile, gateProposal }), {
      code: 'INVALID_INPUT',
    })
  }
  await assert.rejects(changeCatalogVariant(db, 'u', { ...profile, minAvailableBytes: -1 }), {
    code: 'INVALID_INPUT',
  })
  const { id } = await changeCatalogVariant(db, 'u', {
    ...profile,
    gateProposal: proposal,
    evaluation: 'AIQ-52 run 8',
  })
  assert.deepEqual(await current(), initial)
  const approval = { id, action: 'catalog_approve', reason: 'Reviewed the evaluation' }
  await assert.rejects(changeCatalogVariant(db, 'u', approval, true), { code: 'ACCESS_DENIED' })
  await changeCatalogVariant(db, 'other', approval)
  await changeCatalogVariant(db, 'u', {
    id,
    action: 'catalog_publish',
    reason: 'Stable approval complete',
  })
  let live = await current()
  assert.ok(live.sequence > initial.sequence)
  assert.ok(live.issuedAt > initial.issuedAt)
  const published = live.releases.find((variant) => variant.sha256 === sha256)
  assert.deepEqual(published.contextProfiles, { default: 8192 })
  assert.deepEqual(
    [published.variantId, published.brand, published.engineLabel, published.contextTokens],
    [id, 'core', profile.engineLabel, 8192],
  )
  assert.deepEqual(
    [
      published.kvBytesPerToken,
      published.minAvailableBytes,
      published.gpuMinBytes,
      published.cpuOk,
    ],
    [profile.kvBytesPerToken, profile.minAvailableBytes, profile.gpuMinBytes, false],
  )
  assert.equal(published.evalRunId, proposal.evalRunId)
  assert.deepEqual(published.gateResults, proposal.gateResults)
  assert.deepEqual(await publishedModelCatalog(db), baseline)
  assert.equal(live.releases.find((release) => release.sha256 === sha256).quantization, 'Q4_K_M')
  assert.equal(live.releases.find((release) => release.sha256 === sha256).download_enabled, true)

  const q5 = 'd'.repeat(64)
  await changeAiModel(db, 'u', {
    ...model,
    id: 'q5-fixture',
    artifact: {
      ...model.artifact,
      sha256: q5,
      url: model.artifact.url.replace('Q4_K_M', 'Q5_K_M'),
    },
  })
  const q5Variant = await changeCatalogVariant(db, 'u', {
    ...profile,
    modelId: 'q5-fixture',
    channel: 'pilot',
    quantization: 'Q5_K_M',
    evaluation: 'Pilot review',
  })
  await changeCatalogVariant(db, 'other', { ...approval, id: q5Variant.id })
  await changeCatalogVariant(db, 'u', {
    id: q5Variant.id,
    action: 'catalog_publish',
    reason: 'Pilot approval complete',
  })
  assert.ok(!(await current()).releases.some((release) => release.sha256 === q5))
  assert.equal(
    (await current('pilot')).releases.find((release) => release.sha256 === q5).quantization,
    'Q5_K_M',
  )
  assert.deepEqual(await publishedModelCatalog(db), baseline)
  const legacy = baseline.models.find((release) => release.tier === 'balanced')
  const [legacyVariant] = (
    await db.execute({
      sql: 'SELECT id FROM ai_catalog_variant WHERE sha256 = ?',
      args: [legacy.sha256],
    })
  ).rows
  await changeAiModel(db, 'u', {
    id: modelRegistryIds.balanced,
    action: 'downloads',
    enabled: true,
  })
  assert.equal(
    (await publishedModelCatalog(db)).models.find((release) => release.sha256 === legacy.sha256)
      .download_enabled,
    true,
  )
  await changeCatalogVariant(db, 'u', {
    id: legacyVariant.id,
    action: 'catalog_retire',
    reason: 'Keeping installed copies working',
  })
  assert.equal(
    (await publishedModelCatalog(db)).models.find((release) => release.sha256 === legacy.sha256)
      .download_enabled,
    false,
  )
  live = await current()
  assert.equal(live.releases.find((entry) => entry.sha256 === legacy.sha256).state, 'retired')
  await changeCatalogVariant(db, 'u', {
    id: legacyVariant.id,
    action: 'catalog_revoke',
    reason: 'Withdraw old weights',
    replacement: id,
  })
  const revoked = await current()
  assert.ok(revoked.sequence > live.sequence)
  assert.deepEqual(revoked.revoked, [{ sha256: legacy.sha256, replacement: sha256 }])
  assert.ok(!revoked.releases.some((release) => release.sha256 === legacy.sha256))
  assert.ok(
    !(await publishedModelCatalog(db)).models.some((release) => release.sha256 === legacy.sha256),
  )
  assert.ok(!(await modelCatalog(db)).models.some((release) => release.sha256 === legacy.sha256))
  await changeCatalogVariant(db, 'u', {
    id,
    action: 'catalog_revoke',
    reason: 'Withdraw Q4 weights',
  })
  const final = await current()
  assert.ok(final.revoked.some((entry) => entry.sha256 === sha256))
  assert.ok(!final.releases.some((release) => release.sha256 === sha256))
  assert.ok(!(await current('pilot')).releases.some((release) => release.sha256 === sha256))
  assert.deepEqual(await current(), final)
})

test('solo approval is confined to pilot variants and is audited', async (t) => {
  const db = await database(t)
  const profile = {
    action: 'catalog_draft',
    modelId: modelRegistryIds.essential,
    version: 0,
    tier: 'essential',
    platform: 'macos-arm64',
    backend: 'metal',
    quantization: 'Q8_0',
    channel: 'pilot',
    minimumRamGiB: 8,
    hostBudgetGiB: 4,
    gpuBudgetGiB: 2,
    contextTokens: 4096,
    kvBytesPerToken: 40960,
    minAvailableBytes: 1073741824,
    gpuMinBytes: 0,
    cpuOk: false,
    minimumAppVersion: '0.0.0',
    evaluation: 'AIQ-52 pilot run',
    reason: 'Pilot check',
  }
  const { id } = await changeCatalogVariant(db, 'u', profile)
  const action = { id, action: 'catalog_approve', reason: 'Pilot only' }
  await assert.rejects(changeCatalogVariant(db, 'u', action, false), { code: 'ACCESS_DENIED' })
  await changeCatalogVariant(db, 'u', action, true)
  const { rows } = await db.execute(
    "SELECT event_detail FROM audit_event WHERE event_type = 'catalog_approve'",
  )
  assert.deepEqual(JSON.parse(rows[0].event_detail), {
    reason: 'Pilot only',
    solo: true,
    replacement: null,
  })
})

test('AI health spike sink requires a broad opted-in sample and a spike above baseline', async (t) => {
  const db = await database(t)
  const hourMs = 3_600_000
  const currentHour = Math.floor(Date.now() / hourMs)
  const closedHour = currentHour - 1
  const install = async (i, { enabled = true, member = true } = {}) => {
    const account = `health-account-${i}`
    const installation = randomUUID()
    await db.batch(
      [
        {
          sql: "INSERT INTO customer_account (id,name,account_type,created_at) VALUES (?, 'Synthetic account', 'personal', 1)",
          args: [account],
        },
        ...(member
          ? [
              {
                sql: "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES (?,'u','owner',1)",
                args: [account],
              },
            ]
          : []),
        {
          sql: "INSERT INTO ai_reporting_installation (id,account_id,user_id,enabled,consent_version,updated_at) VALUES (?,?,'u',?,1,1)",
          args: [installation, account, Number(enabled)],
        },
      ],
      'write',
    )
    return installation
  }
  const installations = []
  for (let index = 0; index < 5; index++) installations.push(await install(index))
  const optedOut = await install('off', { enabled: false })
  const removed = await install('removed', { member: false })
  const write = (installation, kind, count, hour = closedHour) =>
    db.batch(
      Array.from({ length: count }, () => ({
        sql: 'INSERT INTO ai_reporting_event (installation_id,id,model_id,kind,hour,received_at) VALUES (?,?,?,?,?,?)',
        args: [installation, randomUUID(), modelRegistryIds.essential, kind, hour, hour * hourMs],
      })),
      'write',
    )
  for (const installation of installations) {
    await write(installation, 'download_integrity', 2)
    await write(installation, 'download_network', 3)
    await write(installation, 'download_network', 25, closedHour - 5)
    await write(installation, 'download_cancelled', 5)
    await write(installation, 'test_failed', 2, currentHour)
  }
  await write(installations[0], 'resource_wait', 30)
  await write(optedOut, 'download_integrity', 10)
  await write(removed, 'download_integrity', 10)

  const tracked = []
  await runAiHealthAlerts(db, currentHour * hourMs, (entry) => tracked.push(entry))
  const expected = [
    { metric: 'artifact_verification_failures', windowStart: closedHour * hourMs, count: 10 },
  ]
  assert.deepEqual(tracked, expected)
  assert.deepEqual((await readAiReportUsage(db, 7)).healthAlerts, [])
  await runAiHealthAlerts(db, currentHour * hourMs)
  await runAiHealthAlerts(db, currentHour * hourMs)
  assert.deepEqual((await readAiReportUsage(db, 7)).healthAlerts, expected)
  await expireAiReports(db, (currentHour + 91 * 24) * hourMs)
  assert.deepEqual((await readAiReportUsage(db, 7)).healthAlerts, [])
})

test('required usage enrollment upgrades old settings and measures a user across devices', async (t) => {
  const db = await database(t)
  const accountId = 'a'
  const first = randomUUID()
  const second = randomUUID()
  const enroll = (installationId) =>
    updateAiReporting(db, 'u', accountId, { action: 'enroll_usage', accountId, installationId })
  const legacyChoice = { action: 'consent', accountId, installationId: first, enabled: false }
  await updateAiReporting(db, 'u', accountId, legacyChoice)
  await updateAiReporting(db, 'u', accountId, { action: 'withdraw', accountId }, true)
  const firstState = await enroll(first)
  assert.equal(firstState.enabled, true)
  assert.equal(firstState.diagnostics, true)
  assert.equal(firstState.featureActivity, true)
  assert.deepEqual(await enroll(first), firstState)
  await assert.rejects(updateAiReporting(db, 'u', accountId, legacyChoice), {
    code: 'ACCESS_DENIED',
  })
  await assert.rejects(
    updateAiReporting(db, 'other', 'b', {
      action: 'enroll_usage',
      accountId: 'b',
      installationId: first,
    }),
    { code: 'ACCESS_DENIED' },
  )

  const hour = Math.floor(Date.now() / 3_600_000)
  const foreground = (at) => ({ id: randomUUID(), kind: 'app_foreground', hour: at })
  const job = { jobId: randomUUID(), feature: 'AI-05' }
  const requested = { id: randomUUID(), kind: 'job_requested', hour, job }
  const finished = {
    id: randomUUID(),
    kind: 'job_terminal',
    hour,
    job: { ...job, outcome: 'completed', durationMs: 120, executed: true },
  }
  const send = (installationId, consentVersion, events) =>
    updateAiReporting(db, 'u', accountId, {
      action: 'report',
      accountId,
      installationId,
      consentVersion,
      events,
    })
  const timed = { ...foreground(hour), seconds: 59, indiaDay: Math.floor((hour + 5.5) / 24) }
  const events = [foreground(hour), requested, finished, timed]
  await send(first, firstState.consentVersion, events)
  await send(first, firstState.consentVersion, events)
  await send(first, firstState.consentVersion, [{ ...timed, id: randomUUID(), seconds: 3 }])
  for (const seconds of [0, -1, 1.5, 64])
    await assert.rejects(
      send(first, firstState.consentVersion, [{ ...timed, id: randomUUID(), seconds }]),
    )
  for (const table of ['day', 'total']) {
    const counts = await db.execute({
      sql: `SELECT action,count FROM desktop_activity_${table} WHERE installation_id=?`,
      args: [first],
    })
    const values = Object.fromEntries(counts.rows.map((row) => [row.action, row.count]))
    assert.equal(values.foreground_seconds, 62)
    assert.equal(values.active_hour, 1)
  }
  const secondState = await enroll(second)
  await send(second, secondState.consentVersion, [foreground(hour), foreground(hour - 24)])
  await assert.rejects(
    send(second, secondState.consentVersion, [{ ...foreground(hour), path: 'test' }]),
  )

  const detail = await readAiInstallation(db, 'other', first, 7)
  assert.deepEqual(detail.desktop, {
    users: 1,
    foregroundHours: 2,
    activeDays: 2,
    lastActivity: hour * 3_600_000,
  })
  assert.deepEqual(detail.features, [
    { feature: 'AI-05', requested: 1, terminal: 1, executed: 1, completed: 1, failed: 0 },
  ])
  assert.equal((await readAiReportUsage(db, 7)).desktop.users, 1)
  await updateAiReporting(db, 'u', accountId, { action: 'delete', accountId }, true)
  await assert.rejects(send(first, firstState.consentVersion, events), { code: 'ACCESS_DENIED' })
  const reenrolled = await enroll(first)
  assert.equal(reenrolled.enabled, true)
  assert.equal((await readAiInstallation(db, 'other', first, 7)).desktop.users, 0)
})

test('default enrollment preserves existing category choices and account opt-outs', async (t) => {
  const db = await database(t)
  await db.execute(
    "INSERT INTO account_membership (account_id,user_id,role,created_at) VALUES ('a','other','member',1)",
  )
  const enroll = (installationId, accountId = 'a', userId = 'u') =>
    updateAiReporting(db, userId, accountId, { action: 'enroll', accountId, installationId })
  const initial = randomUUID()
  assert.deepEqual(await enroll(initial), {
    enabled: true,
    diagnostics: true,
    featureActivity: true,
    consentVersion: 1,
    defaultEnrollment: true,
  })
  assert.equal((await enroll(initial)).consentVersion, 1)
  const diagnostic = {
    id: randomUUID(),
    kind: 'test_passed',
    hour: Math.floor(Date.now() / 3_600_000),
    model: 'essential',
  }
  const report = {
    action: 'report',
    accountId: 'a',
    installationId: initial,
    consentVersion: 1,
    events: [diagnostic],
  }
  assert.deepEqual(await updateAiReporting(db, 'u', 'a', report), { accepted: [diagnostic.id] })
  assert.equal((await readAiReportUsage(db, 7)).coverage.activeSevenDays, 0)
  await updateAiReporting(db, 'u', 'a', {
    action: 'consent',
    accountId: 'a',
    installationId: initial,
    enabled: true,
    diagnostics: true,
    featureActivity: false,
    expectedConsentVersion: 1,
  })
  assert.equal((await enroll(initial)).featureActivity, false)
  assert.equal((await enroll(randomUUID())).featureActivity, false)
  assert.equal((await enroll(randomUUID(), 'a', 'other')).featureActivity, true)
  await updateAiReporting(db, 'u', 'a', { action: 'withdraw', accountId: 'a' }, true)
  assert.equal(await hasAiReportingOptOut(db, 'u', 'a'), true)
  await assert.rejects(updateAiReporting(db, 'u', 'a', report), { code: 'ACCESS_DENIED' })
  assert.equal((await enroll(initial)).enabled, false)
  assert.equal((await enroll(randomUUID())).enabled, false)
  assert.equal((await enroll(randomUUID(), 'a', 'other')).enabled, true)
  await assert.rejects(enroll(randomUUID(), 'b'), { code: 'ACCESS_DENIED' })
})

test('only an explicit turn-on changes the basis of default enrollment', async (t) => {
  const db = await database(t)
  const installationId = randomUUID()
  const update = (action, extra = {}) =>
    updateAiReporting(db, 'u', 'a', { action, accountId: 'a', installationId, ...extra })
  const basis = async () => (await readOwnAiReporting(db, 'u', 'a'))[0].enrollmentSource
  await update('enroll')
  await update('consent', { enabled: true, featureActivity: false, expectedConsentVersion: 1 })
  assert.equal(await basis(), 'default')
  await assert.rejects(update('consent', { enabled: false, explicitChoice: true }), {
    code: 'INVALID_INPUT',
  })
  await update('consent', { enabled: false })
  assert.equal(await basis(), 'default')
  await update('consent', { enabled: true, explicitChoice: true })
  assert.equal(await basis(), 'explicit')
  await updateAiReporting(db, 'u', 'a', { action: 'withdraw', accountId: 'a' }, true)
  assert.equal(await basis(), 'explicit')
})

test('account opt-out works before the first installation and persists through deletion', async (t) => {
  const db = await database(t)
  await updateAiReporting(db, 'u', 'a', { action: 'withdraw', accountId: 'a' }, true)
  const installationId = randomUUID()
  const request = { action: 'enroll', accountId: 'a', installationId }
  assert.equal((await updateAiReporting(db, 'u', 'a', request)).enabled, false)
  const legacyUpdate = {
    ...request,
    action: 'consent',
    enabled: true,
    featureActivity: true,
  }
  await assert.rejects(updateAiReporting(db, 'u', 'a', legacyUpdate), { code: 'ACCESS_DENIED' })
  await updateAiReporting(db, 'u', 'a', { ...legacyUpdate, explicitChoice: true })
  assert.equal((await updateAiReporting(db, 'u', 'a', request)).defaultEnrollment, false)
  await updateAiReporting(db, 'u', 'a', { action: 'delete', accountId: 'a' })
  assert.equal((await updateAiReporting(db, 'u', 'a', request)).enabled, false)
  assert.equal(await hasAiReportingOptOut(db, 'u', 'a'), true)
  assert.deepEqual(await readOwnAiReporting(db, 'other', 'a'), [])
})

test('optional reporting is consented, scoped, idempotent, and deletable', async (t) => {
  const db = await database(t)
  const installationId = randomUUID()
  const event = { id: randomUUID(), kind: 'test_passed', hour: Math.floor(Date.now() / 3_600_000) }
  const consent = (enabled) => ({ action: 'consent', accountId: 'a', installationId, enabled })
  const report = {
    action: 'report',
    accountId: 'a',
    installationId,
    consentVersion: 1,
    events: [event],
  }
  await assert.rejects(updateAiReporting(db, 'u', 'a', report), { code: 'ACCESS_DENIED' })
  assert.deepEqual(await updateAiReporting(db, 'u', 'a', consent(true)), {
    enabled: true,
    consentVersion: 1,
  })
  await assert.rejects(
    updateAiReporting(db, 'u', 'a', {
      ...report,
      events: [{ ...event, text: 'reject extra fields' }],
    }),
    { code: 'INVALID_INPUT' },
  )
  await assert.rejects(updateAiReporting(db, 'other', 'b', { ...report, accountId: 'b' }), {
    code: 'ACCESS_DENIED',
  })
  assert.deepEqual(await updateAiReporting(db, 'u', 'a', report), { accepted: [event.id] })
  await updateAiReporting(db, 'u', 'a', report)
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM ai_reporting_event')).rows[0].n, 1)
  const expired = Date.now() - reportingRetention - 3_600_000
  await db.execute({
    sql: 'INSERT INTO ai_reporting_event (installation_id, id, model_id, kind, hour, received_at) VALUES (?, ?, ?, ?, ?, ?)',
    args: [
      installationId,
      randomUUID(),
      modelRegistryIds.essential,
      'installed',
      Math.floor(expired / 3_600_000),
      expired,
    ],
  })
  const [visible] = await readAiReports(db, 'other')
  assert.equal(visible.diagnostic, 'test_passed')
  assert.equal(visible.setup, null)
  await updateAiReporting(db, 'u', 'a', report)
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM ai_reporting_event')).rows[0].n, 1)
  assert.equal((await updateAiReporting(db, 'u', 'a', consent(false))).consentVersion, 2)
  await assert.rejects(updateAiReporting(db, 'u', 'a', report), { code: 'ACCESS_DENIED' })
  assert.equal((await readAiInstallation(db, 'other', installationId, 30)).enabled, false)
  await updateAiReporting(db, 'u', 'a', { action: 'delete', accountId: 'a' })
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM ai_reporting_event')).rows[0].n, 0)
  assert.deepEqual(await readAiReports(db, 'other'), [])
  await assert.rejects(readAiInstallation(db, 'other', installationId, 30), { code: 'NOT_FOUND' })
})

test('feature activity requires separate consent and retries count one logical job', async (t) => {
  const db = await database(t)
  const installationId = randomUUID()
  const job = { jobId: randomUUID(), feature: 'AI-05' }
  const hour = Math.floor(Date.now() / 3_600_000)
  const requested = { id: randomUUID(), kind: 'job_requested', hour, job }
  const terminal = {
    id: randomUUID(),
    kind: 'job_terminal',
    hour,
    model: 'essential',
    job: {
      ...job,
      outcome: 'completed',
      durationMs: 800,
      executed: true,
      usedModels: ['balanced', 'essential'],
      fallback: true,
    },
  }
  const consent = { action: 'consent', accountId: 'a', installationId, enabled: true }
  const report = {
    action: 'report',
    accountId: 'a',
    installationId,
    consentVersion: 1,
    events: [requested, terminal],
  }
  await updateAiReporting(db, 'u', 'a', consent)
  await assert.rejects(updateAiReporting(db, 'u', 'a', report), { code: 'ACCESS_DENIED' })
  const expanded = await updateAiReporting(db, 'u', 'a', { ...consent, featureActivity: true })
  assert.equal(expanded.featureActivity, true)
  assert.equal(expanded.consentVersion, 2)
  await assert.rejects(updateAiReporting(db, 'u', 'a', report), { code: 'ACCESS_DENIED' })
  const optedInReport = { ...report, consentVersion: 2 }
  await assert.rejects(
    updateAiReporting(db, 'u', 'a', {
      ...optedInReport,
      events: [{ ...terminal, job: { ...terminal.job, documentId: 'should reject' } }],
    }),
    { code: 'INVALID_INPUT' },
  )
  await updateAiReporting(db, 'u', 'a', optedInReport)
  await assert.rejects(
    updateAiReporting(db, 'u', 'a', {
      ...optedInReport,
      events: [{ ...terminal, job: { ...terminal.job, usedModels: ['invented'] } }],
    }),
    { code: 'INVALID_INPUT' },
  )
  await updateAiReporting(db, 'u', 'a', {
    ...optedInReport,
    events: [{ ...terminal, id: randomUUID() }],
  })
  const { features, models, trends } = await readAiReportUsage(db, 30)
  assert.equal(
    trends.featureDays.reduce((sum, day) => sum + day.requests, 0),
    features[0].requested,
  )
  assert.equal(
    trends.featureDays.reduce((sum, day) => sum + day.failures, 0),
    features[0].failed,
  )
  assert.deepEqual(features, [
    {
      feature: 'AI-05',
      requested: 1,
      terminal: 1,
      executed: 1,
      activeAccounts: 1,
      users: 1,
      modelUsers: 1,
      completed: 1,
      partial: 0,
      cancelled: 0,
      deferred: 0,
      failed: 0,
      fallback: 1,
      deterministic: 0,
      cached: 0,
      reviewAccepted: 0,
      reviewEdited: 0,
      reviewRejected: 0,
    },
  ])
  assert.equal(models.length, 2)
  assert.deepEqual(
    models.map(({ jobs, completed, samples }) => ({ jobs, completed, samples })),
    [
      { jobs: 1, completed: 1, samples: 0 },
      { jobs: 1, completed: 1, samples: 0 },
    ],
  )
  await updateAiReporting(db, 'u', 'a', {
    ...optedInReport,
    events: [
      {
        ...terminal,
        id: randomUUID(),
        job: { ...terminal.job, jobId: randomUUID(), feature: 'AI-04', outcome: 'failed' },
      },
    ],
  })
  const { trends: updatedTrends } = await readAiReportUsage(db, 7)
  const reportedDay = Math.floor(hour / 24) * 86_400_000
  assert.deepEqual(
    updatedTrends.featureDays.find((day) => day.date === reportedDay),
    {
      date: reportedDay,
      requests: 1,
      outcomes: 2,
      failures: 1,
    },
  )
  assert.deepEqual(
    updatedTrends.featureBreakdown
      .filter((row) => row.date === reportedDay)
      .sort((a, b) => a.feature.localeCompare(b.feature)),
    [
      { date: reportedDay, feature: 'AI-04', requests: 0, outcomes: 1, failures: 1 },
      { date: reportedDay, feature: 'AI-05', requests: 1, outcomes: 1, failures: 0 },
    ],
  )
  assert.ok(updatedTrends.featureDays.some((day) => day.outcomes === 0))
  await updateAiReporting(db, 'u', 'a', { ...consent, enabled: false })
  const disabled = await readAiReportUsage(db, 7)
  assert.deepEqual(disabled.features, [])
  assert.deepEqual(disabled.trends.featureBreakdown, [])
  assert.equal(disabled.trends.healthDays.length, 7)
  assert.ok(disabled.trends.featureDays.every((day) => day.requests === 0 && day.failures === 0))
})

test('execution reports separate cached and deterministic output from model usage and include transfer health', async (t) => {
  const db = await database(t)
  const installationId = randomUUID()
  const hour = Math.floor(Date.now() / 3_600_000)
  const consent = await updateAiReporting(db, 'u', 'a', {
    action: 'consent',
    accountId: 'a',
    installationId,
    enabled: true,
    featureActivity: true,
  })
  const report = (events) =>
    updateAiReporting(db, 'u', 'a', {
      action: 'report',
      accountId: 'a',
      installationId,
      consentVersion: consent.consentVersion,
      partialAck: true,
      events,
    })
  const local = (executionKind, executed = false) => ({
    id: randomUUID(),
    kind: 'job_terminal',
    hour,
    job: {
      jobId: randomUUID(),
      feature: 'AI-11',
      outcome: 'completed',
      durationMs: 75,
      executed,
      executionKind,
    },
  })
  const deterministic = local('deterministic')
  const cached = local('cached')
  const falseInference = local('cached', true)
  const integrity = {
    id: randomUUID(),
    kind: 'download_integrity',
    hour: hour - 4,
    model: 'essential',
  }
  assert.deepEqual(await report([deterministic, cached, falseInference, integrity]), {
    accepted: [deterministic.id, cached.id, integrity.id],
    rejected: [falseInference.id],
  })
  await report([deterministic])
  const result = await readAiReportUsage(db, 30)
  assert.equal(result.coverage.active, 0)
  assert.equal(result.features[0].completed, 2)
  assert.equal(result.features[0].executed, 0)
  assert.equal(result.features[0].deterministic, 1)
  assert.equal(result.features[0].cached, 1)
  assert.equal(result.models[0].jobs, 0)
  assert.equal(result.health.find(({ signal }) => signal === 'download_integrity').count, 1)
  assert.equal(result.trends.healthDays.length, 30)
  const integrityDay = Math.floor((hour - 4) / 24) * 86_400_000
  assert.equal(
    result.trends.healthDays.find(({ date }) => date === integrityDay).downloadFailures,
    1,
  )
  assert.equal(
    result.trends.healthDays.reduce((sum, day) => sum + day.downloadFailures, 0),
    1,
  )
  assert.equal(
    result.trends.featureDays.at(-1).date,
    Math.floor(result.refreshedAt / 86_400_000) * 86_400_000,
  )
  assert.equal(result.health.find(({ signal }) => signal === 'received_delayed').count, 1)
  assert.equal(result.health.find(({ signal }) => signal === 'rejected_current_hour').count, 1)
  await db.execute({
    sql: 'UPDATE ai_reporting_installation SET ingest_batches=480 WHERE id=?',
    args: [installationId],
  })
  await assert.rejects(report([local('cached')]), { code: 'RATE_LIMITED' })
})

test('suggestion decisions are consented, content-free, and count once', async (t) => {
  const db = await database(t)
  const installationId = randomUUID()
  const consent = { action: 'consent', accountId: 'a', installationId, enabled: true }
  const event = {
    id: randomUUID(),
    kind: 'review_counts',
    schema_version: 1,
    hour: Math.floor(Date.now() / 3_600_000),
    review: { feature: 'AI-05', accepted: 1, edited: 2, rejected: 3 },
  }
  const report = (version, events) =>
    updateAiReporting(db, 'u', 'a', {
      action: 'report',
      accountId: 'a',
      installationId,
      consentVersion: version,
      partialAck: true,
      events,
    })
  await updateAiReporting(db, 'u', 'a', consent)
  await assert.rejects(report(1, [event]), { code: 'ACCESS_DENIED' })
  const optedIn = await updateAiReporting(db, 'u', 'a', { ...consent, featureActivity: true })
  const invalid = {
    ...event,
    id: randomUUID(),
    review: { ...event.review, value: 'private excerpt' },
  }
  assert.deepEqual(await report(optedIn.consentVersion, [event, invalid]), {
    accepted: [event.id],
    rejected: [invalid.id],
  })
  await report(optedIn.consentVersion, [event])
  const row = (await readAiReportUsage(db, 7)).features[0]
  assert.deepEqual(
    [row.executed, row.reviewAccepted, row.reviewEdited, row.reviewRejected],
    [0, 1, 2, 3],
  )
  const detail = await readAiInstallation(db, 'other', installationId, 7)
  assert.deepEqual(detail.activity[0].review, { accepted: 1, edited: 2, rejected: 3 })
})

test('model inventory uses the latest diagnostics-only snapshot and deletion removes it', async (t) => {
  const db = await database(t)
  const installationId = randomUUID()
  const hour = Math.floor(Date.now() / 3_600_000)
  const consent = await updateAiReporting(db, 'u', 'a', {
    action: 'consent',
    accountId: 'a',
    installationId,
    enabled: true,
    featureActivity: false,
  })
  const observed = (sequence, releases, aiEnabled = true) => ({
    id: randomUUID(),
    kind: 'model_inventory',
    hour,
    schema_version: 1,
    inventory: { sequence, aiEnabled, platform: 'macos-arm64', releases },
  })
  const essential = { model: 'essential', releaseSha256: aiModel.sha256 }
  const balanced = { model: 'balanced', releaseSha256: aiBalancedModel.sha256 }
  const report = (event) =>
    updateAiReporting(db, 'u', 'a', {
      action: 'report',
      accountId: 'a',
      installationId,
      consentVersion: consent.consentVersion,
      partialAck: true,
      events: [event],
    })
  const first = observed(1, [essential, { ...essential, releaseSha256: essentialQ4.sha256 }])
  const newer = observed(2, [balanced])
  assert.deepEqual(await report(first), { accepted: [first.id] })
  assert.deepEqual(
    (await readAiReportUsage(db, 30)).releases.map(({ artifactId }) => artifactId).sort(),
    [essentialQ4.id, aiModel.id],
  )
  assert.deepEqual(await report(newer), { accepted: [newer.id] })
  assert.deepEqual(await report(first), { accepted: [first.id] })
  const forged = observed(3, [{ ...essential, releaseSha256: '1'.repeat(64) }])
  assert.deepEqual(await report(forged), { accepted: [], rejected: [forged.id] })
  const extra = observed(3, [essential])
  extra.inventory.filename = 'local-case.pdf'
  assert.deepEqual(await report(extra), { accepted: [], rejected: [extra.id] })
  const summary = await readAiReportUsage(db, 30)
  assert.equal(summary.coverage.aiEnabled, 1)
  assert.equal(summary.coverage.reported, 1)
  assert.deepEqual(summary.releases, [
    {
      model: modelRegistryIds.balanced,
      artifactId: aiBalancedModel.id,
      sha256: aiBalancedModel.sha256,
      installations: 1,
      accounts: 1,
    },
  ])
  assert.equal(summary.models[0].installations, 1)
  assert.equal((await readAiReports(db, 'other'))[0].lastReport > 0, true)
  const filters = aiReportingFilters({
    account: 'a',
    model: modelRegistryIds.balanced,
    release: aiBalancedModel.sha256,
    platform: 'macos-arm64',
    state: 'enabled',
  })
  assert.equal((await readAiReports(db, 'other', 1, 7, filters))[0].id, installationId)
  assert.deepEqual(await readAiReports(db, 'other', 1, 7, { ...filters, accountId: 'b' }), [])
  assert.deepEqual(
    await readAiReports(db, 'other', 1, 7, { ...filters, platform: 'linux-x64' }),
    [],
  )
  assert.throws(() => aiReportingFilters({ feature: '../../leak' }), { code: 'INVALID_INPUT' })
  const detail = await readAiInstallation(db, 'other', installationId, 30)
  assert.deepEqual(detail.inventory.releases, [
    {
      modelId: modelRegistryIds.balanced,
      releaseSha256: aiBalancedModel.sha256,
      artifactId: aiBalancedModel.id,
    },
  ])
  assert.equal(detail.inventory.platform, 'macos-arm64')
  const search = observed(3, [{ model: 'search', releaseSha256: aiSearchModel.sha256 }])
  assert.deepEqual(await report(search), { accepted: [search.id] })
  assert.deepEqual((await readAiReportUsage(db, 30)).releases, [
    {
      model: modelRegistryIds.search,
      artifactId: aiSearchModel.id,
      sha256: aiSearchModel.sha256,
      installations: 1,
      accounts: 1,
    },
  ])
  const empty = observed(4, [], false)
  assert.deepEqual(await report(empty), { accepted: [empty.id] })
  assert.deepEqual((await readAiReportUsage(db, 30)).releases, [])
  await updateAiReporting(db, 'u', 'a', { action: 'delete', accountId: 'a' })
  const remaining = await db.execute({
    sql: `SELECT inventory_consent_version,inventory_sequence,inventory_hour,inventory_received_at,
      inventory_ai_enabled,inventory_platform,inventory_releases FROM ai_reporting_installation WHERE id=?`,
    args: [installationId],
  })
  assert.ok(Object.values(remaining.rows[0]).every((value) => value === null))
  await assert.rejects(readAiInstallation(db, 'other', installationId, 30), { code: 'NOT_FOUND' })
})

test('model attempt reports retain cold load failures separately from completed jobs', async (t) => {
  const db = await database(t)
  const installationId = randomUUID()
  const job = { jobId: randomUUID(), feature: 'AI-05' }
  const hour = Math.floor(Date.now() / 3_600_000)
  const consent = { action: 'consent', accountId: 'a', installationId, enabled: true }
  const base = { kind: 'model_attempt', hour, schema_version: 1 }
  const failed = {
    ...base,
    id: randomUUID(),
    model: 'balanced',
    attempt: {
      ...job,
      releaseSha256: aiBalancedModel.sha256,
      backend: 'vulkan',
      outcome: 'failed',
      durationMs: 300,
      loadMs: 300,
      loaded: false,
      inferenceMs: null,
    },
  }
  const succeeded = {
    ...base,
    id: randomUUID(),
    model: 'essential',
    attempt: {
      ...job,
      releaseSha256: aiModel.sha256,
      backend: 'metal',
      outcome: 'completed',
      durationMs: 450,
      loadMs: 200,
      loaded: true,
      inferenceMs: 230,
    },
  }
  const terminal = {
    id: randomUUID(),
    kind: 'job_terminal',
    hour,
    model: 'essential',
    job: {
      ...job,
      outcome: 'completed',
      durationMs: 800,
      executed: true,
      usedModels: ['essential'],
      fallback: true,
    },
  }
  const report = {
    action: 'report',
    accountId: 'a',
    installationId,
    consentVersion: 1,
    events: [failed, succeeded, terminal],
  }
  await updateAiReporting(db, 'u', 'a', consent)
  await assert.rejects(updateAiReporting(db, 'u', 'a', report), { code: 'ACCESS_DENIED' })
  const expanded = await updateAiReporting(db, 'u', 'a', { ...consent, featureActivity: true })
  const optedIn = { ...report, consentVersion: expanded.consentVersion }
  await assert.rejects(
    updateAiReporting(db, 'u', 'a', {
      ...optedIn,
      events: [{ ...failed, attempt: { ...failed.attempt, path: 'must be rejected' } }],
    }),
    { code: 'INVALID_INPUT' },
  )
  await assert.rejects(
    updateAiReporting(db, 'u', 'a', {
      ...optedIn,
      events: [{ ...failed, attempt: { ...failed.attempt, inferenceMs: 100 } }],
    }),
    { code: 'INVALID_INPUT' },
  )
  assert.deepEqual(await updateAiReporting(db, 'u', 'a', optedIn), {
    accepted: [failed.id, succeeded.id, terminal.id],
  })
  await updateAiReporting(db, 'u', 'a', optedIn)
  const invalid = {
    ...failed,
    id: randomUUID(),
    attempt: { ...failed.attempt, documentId: 'must be rejected' },
  }
  assert.deepEqual(
    await updateAiReporting(db, 'u', 'a', {
      ...optedIn,
      partialAck: true,
      events: [invalid, succeeded],
    }),
    { accepted: [succeeded.id], rejected: [invalid.id] },
  )
  const usage = await readAiReportUsage(db, 30)
  assert.equal(usage.features[0].completed, 1)
  assert.equal(usage.features[0].executed, 1)
  assert.equal(
    usage.trends.healthDays.find(({ date }) => date === Math.floor(hour / 24) * 86_400_000)
      .runtimeFailures,
    1,
  )
  assert.deepEqual(
    usage.models.map((row) => [row.model, row.jobs]),
    [[modelRegistryIds.essential, 1]],
  )
  const attempts = usage.attempts.map(
    ({ artifactId, attempts, coldLoads, loaded, executed, failed }) => [
      artifactId,
      attempts,
      coldLoads,
      loaded,
      executed,
      failed,
    ],
  )
  assert.deepEqual(attempts, [
    [aiModel.id, 1, 1, 1, 1, 0],
    [aiBalancedModel.id, 1, 1, 0, 0, 1],
  ])
  await expireAiReports(db, Date.now() + 92 * 86_400_000, 100)
  assert.equal(
    (await db.execute('SELECT COUNT(*) AS total FROM ai_reporting_event')).rows[0].total,
    0,
  )
  assert.equal(
    (await db.execute('SELECT COUNT(*) AS total FROM ai_reporting_model_attempt')).rows[0].total,
    0,
  )
  assert.equal(
    (await db.execute('SELECT completed FROM ai_reporting_daily_usage')).rows[0].completed,
    1,
  )
  await updateAiReporting(db, 'u', 'a', { action: 'delete', accountId: 'a' })
  assert.equal(
    (await db.execute('SELECT COUNT(*) AS total FROM ai_reporting_model_attempt')).rows[0].total,
    0,
  )
  assert.equal(
    (await db.execute('SELECT COUNT(*) AS total FROM ai_reporting_daily_usage')).rows[0].total,
    0,
  )
})

test('desktop activity deduplicates, keeps newest state and erases history', async (t) => {
  const db = await database(t),
    installationId = randomUUID(),
    accountId = 'a'
  const { consentVersion } = await updateAiReporting(db, 'u', 'a', {
    action: 'enroll_usage',
    accountId,
    installationId,
  })
  const send = (...events) =>
    updateAiReporting(db, 'u', 'a', {
      action: 'report',
      accountId,
      installationId,
      consentVersion,
      events,
    })
  const hour = Math.floor(Date.now() / 86400000) * 24 - 30
  const event = { kind: 'app_feature', id: randomUUID(), hour, action: 'matter_created' }
  const totals = {
    matters: 4,
    mattersArchived: 1,
    mattersEverCreated: 6,
    documents: 7,
    pages: 8,
    bundles: 2,
  }
  const state = (sequence, values) => ({
    id: randomUUID(),
    hour,
    kind: 'app_state',
    schema_version: 1,
    state: {
      appVersion: '0.1.1',
      platform: 'macos-arm64',
      firstOpenedHour: null,
      sequence,
      totals: values,
    },
  })
  await send(event, state(2, totals))
  await send(event, state(3, null), state(1, { ...totals, matters: 99 }))
  const rows = async (table) => (await db.execute('SELECT * FROM ' + table)).rows
  assert.equal((await rows('desktop_activity_total'))[0].count, 1)
  const days = await rows('desktop_activity_day')
  assert.equal(days[0].count, 1)
  assert.equal(days[0].day, Math.floor(hour / 24))
  const { indiaDay } = await import('../lib/ai-reporting-retention.ts')
  assert.equal(indiaDay(hour * 3600000 + 29 * 60000), days[0].day)
  assert.equal(indiaDay(hour * 3600000 + 30 * 60000), days[0].day + 1)
  const focused = (offset) => ({
    kind: 'app_foreground',
    id: randomUUID(),
    hour,
    seconds: 30,
    indiaDay: days[0].day + offset,
  })
  await send(focused(0), focused(1))
  await assert.rejects(send(focused(2)))
  const measured = (await rows('desktop_activity_day'))
    .filter((row) => row.action === 'foreground_seconds')
    .map((row) => [row.day, row.count])
    .sort()
  assert.deepEqual(measured, [
    [days[0].day, 30],
    [days[0].day + 1, 30],
  ])
  assert.equal((await rows('ai_reporting_installation'))[0].matters, 4)
  for (const extra of [
    { name: 'secret' },
    { action: 'unknown' },
    { action: 'bundle_failed', reason: 'secret' },
    { action: 'ocr_failed' },
  ])
    await assert.rejects(send({ ...event, ...extra }))
  await updateAiReporting(db, 'u', 'a', { action: 'delete', accountId }, true)
  for (const t of ['desktop_activity_day', 'desktop_activity_total', 'ai_reporting_event'])
    assert.equal((await rows(t)).length, 0)
  assert.equal((await rows('ai_reporting_installation'))[0].matters, null)
})
