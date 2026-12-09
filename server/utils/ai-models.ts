import type { Client } from '@libsql/client'
import { applicationFailure } from './application-error.ts'

export function artifactModelId(path: string) {
  const filename = path
    .slice(path.lastIndexOf('/') + 1)
    .toLowerCase()
    .replaceAll('_', '-')
  return filename.replace(/\.gguf$/, '') || filename
}

function modelDefinition<const T extends { filename: string }>(model: T) {
  return { ...model, id: artifactModelId(model.filename) } as const
}

export const aiModel = modelDefinition({
  name: 'Qwen3.5 2B',
  platform: 'Apple Silicon',
  runtime: 'llama.cpp b12757',
  revision: 'f6d5376be1edb4d416d56da11e5397a961aca8ae',
  bytes: 2_012_012_800,
  sha256: '1b04acba824817554f4ce23639bc8495ff70453b8fcb047900c731521021f2c1',
  license: 'Apache-2.0',
  minimumRamGiB: 8,
  hostBudgetGiB: 4,
  source: 'https://huggingface.co/unsloth/Qwen3.5-2B-GGUF',
  filename: 'Qwen3.5-2B-Q8_0.gguf',
})

export const aiBalancedModel = modelDefinition({
  name: 'Qwen3.5 4B',
  revision: 'e87f176479d0855a907a41277aca2f8ee7a09523',
  bytes: 4_482_403_488,
  sha256: '10cc391b403021dd11c614679d2fd92f611c3681d29e29651b717316965d61e1',
  license: 'Apache-2.0',
  minimumRamGiB: 16,
  hostBudgetGiB: 8,
  source: 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF',
  filename: 'Qwen3.5-4B-Q8_0.gguf',
})

export const aiAdvancedModel = modelDefinition({
  name: 'Qwen3.5 9B',
  revision: '3885219b6810b007914f3a7950a8d1b469d598a5',
  bytes: 9_527_502_048,
  sha256: '809626574d0cb43d4becfa56169980da2bb448f2299270f7be443cb89d0a6ae4',
  license: 'Apache-2.0',
  minimumRamGiB: 24,
  hostBudgetGiB: 14,
  source: 'https://huggingface.co/unsloth/Qwen3.5-9B-GGUF',
  filename: 'Qwen3.5-9B-Q8_0.gguf',
})

export const aiProfessionalModel = modelDefinition({
  name: 'Qwen3.5 27B',
  revision: '3221f178a6b842d04f1fb42f1c413534adcc0a6a',
  bytes: 28_595_763_104,
  sha256: '6b0a101b0a86697fe11eabcc1a7db72699a9f3d4b18b6a1ac75ea3fb2c26c450',
  license: 'Apache-2.0',
  minimumRamGiB: 48,
  hostBudgetGiB: 36,
  source: 'https://huggingface.co/unsloth/Qwen3.5-27B-GGUF',
  filename: 'Qwen3.5-27B-Q8_0.gguf',
})

export const largerAiModels = [
  { tier: 'advanced', label: 'Advanced', model: aiAdvancedModel },
  { tier: 'professional', label: 'Professional', model: aiProfessionalModel },
] as const

export const aiSearchModel = modelDefinition({
  name: 'Multilingual E5 small',
  revision: '274299fdb785d87e8d907a24af76016cb1a8a1d8',
  bytes: 131_624_960,
  sha256: '0a34067a40f25d3149b36885faa62bee0e5284d0f9edc102acfc00e115d953e8',
  license: 'MIT',
  minimumRamGiB: 8,
  hostBudgetGiB: 1,
  source: 'https://huggingface.co/cstr/multilingual-e5-small-GGUF',
  filename: 'multilingual-e5-small-q8_0.gguf',
})

const legacySearchModel = {
  source: aiSearchModel.source,
  revision: '178420da727e544c2689e89b6648b205ad176eda',
  bytes: 476_618_048,
  sha256: '22b4685acd49e9ba54cece93e59c1f6f721960da7ac872601ac8aef4245f31e6',
  filename: 'multilingual-e5-small.gguf',
}

export const builtInAiModels = [
  { tier: 'essential', label: 'Essential', model: aiModel },
  { tier: 'balanced', label: 'Balanced', model: aiBalancedModel },
  ...largerAiModels,
  { tier: 'search', label: 'Search model', model: aiSearchModel },
] as const

export type BuiltInModelTier = (typeof builtInAiModels)[number]['tier']

// Registry keys identify model families. Artifact IDs identify individual weights.
export const modelRegistryIds = {
  essential: 'qwen3.5-2b',
  balanced: 'qwen3.5-4b',
  advanced: 'qwen3.5-9b',
  professional: 'qwen3.5-27b',
  search: 'multilingual-e5-small-q8',
} as const satisfies Record<BuiltInModelTier, string>

export function canonicalModelRegistryId(id: string) {
  return id.replace(/^(qwen3\.5-(?:2|4|9|27)b)-q4-k-m$/, '$1')
}

export async function modelCatalog(db: Client, { legacySearch = false } = {}) {
  const [availability, revocations] = await db.batch(
    [
      'SELECT id FROM ai_model WHERE downloads_enabled = 1',
      'SELECT sha256 FROM ai_model_release WHERE revoked = 1',
    ],
    'read',
  )
  if (!availability || !revocations) applicationFailure(503)
  const enabled = new Set(availability.rows.map(({ id }) => id))
  const revoked = new Set(revocations.rows.map(({ sha256 }) => sha256))
  return {
    models: builtInAiModels.flatMap(({ tier, model }) => {
      const artifact = tier === 'search' && legacySearch ? legacySearchModel : model
      if (revoked.has(artifact.sha256)) return []
      return [
        {
          tier,
          revision: artifact.revision,
          bytes: artifact.bytes,
          sha256: artifact.sha256,
          url: `${artifact.source}/resolve/${artifact.revision}/${artifact.filename}`,
          download_enabled: enabled.has(modelRegistryIds[tier]),
        },
      ]
    }),
  }
}

export async function modelAvailability(db: Client) {
  const result = await db.execute({
    sql: 'SELECT downloads_enabled FROM ai_model WHERE id = ?',
    args: [modelRegistryIds.essential],
  })
  const row = result.rows[0]
  return {
    model: aiModel,
    enabled: row?.downloads_enabled === 1,
  }
}
