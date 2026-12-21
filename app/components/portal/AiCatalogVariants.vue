<script setup lang="ts">
import type { AdminAiModel } from '~~/server/utils/ai-model-registry'
import type { listCatalogVariants } from '~~/server/utils/ai-catalog'
import { parseApiError } from '~/utils/api-error'

type Variant = Awaited<ReturnType<typeof listCatalogVariants>>[number]
const props = defineProps<{
  model?: AdminAiModel
  variants: Variant[]
  catalogue: Variant[]
  soloApproval: boolean
  refresh: () => Promise<void>
}>()

const draft = reactive({
  tier: 'essential',
  platform: 'macos-arm64',
  backend: 'metal',
  quantization: 'Q8_0',
  channel: 'pilot',
  minimumRamGiB: 8,
  hostBudgetGiB: 4,
  gpuBudgetGiB: 0,
  contextTokens: 8192,
  engineLabel: '',
  kvBytesPerToken: '',
  availableMiB: '',
  gpuMiB: '',
  cpuOk: false,
  gateProposal: '',
  minimumAppVersion: '0.0.0',
  evaluation: '',
  mirrorOrigins: '',
  reason: '',
})
const editing = ref(false)
const transition = ref<{
  variant: Variant
  action: string
  label: string
  reason: string
  replacement: string
}>()
const busy = ref(false)
const problem = ref('')
const notice = ref('')
const needsEvidence = computed(() => (props.model?.tier ?? draft.tier) !== 'search')

function actions(variant: Variant): [string, string][] {
  switch (variant.state) {
    case 'draft':
      return [['catalog_approve', 'Approve']]
    case 'approved':
      return [['catalog_publish', 'Publish']]
    case 'published':
      return [
        ['catalog_retire', 'Retire'],
        ['catalog_revoke', 'Revoke'],
      ]
    case 'retired':
      return [['catalog_revoke', 'Revoke']]
    default:
      return []
  }
}

function openDraft() {
  editing.value = true
  transition.value = undefined
}

function openTransition(variant: Variant, action: string, label: string) {
  transition.value = { variant, action, label, reason: '', replacement: '' }
  editing.value = false
}

const replacements = computed(() => {
  const variant = transition.value?.variant
  if (!variant) return []
  return props.catalogue.filter(
    (candidate) =>
      candidate.state === 'published' &&
      candidate.sha256 !== variant.sha256 &&
      candidate.tier === variant.tier &&
      candidate.platform === variant.platform &&
      candidate.backend === variant.backend &&
      (candidate.channel === 'stable' || candidate.channel === variant.channel),
  )
})

async function submit(body: Record<string, unknown>, message: string) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  problem.value = ''
  try {
    await $fetch('/api/internal/ai-models', { method: 'POST', body })
    await props.refresh()
    transition.value = undefined
    editing.value = false
    notice.value = message
  } catch (error) {
    problem.value = parseApiError(error).text
  } finally {
    busy.value = false
  }
}

function createDraft() {
  const model = props.model
  if (!model) return
  const { mirrorOrigins, availableMiB, gpuMiB, gateProposal, ...fields } = draft
  let proposal: unknown
  if (gateProposal.trim()) {
    try {
      proposal = JSON.parse(gateProposal)
    } catch {
      problem.value = 'Paste a valid evaluation proposal.'
      return
    }
  }
  return submit(
    {
      action: 'catalog_draft',
      ...fields,
      modelId: model.id,
      version: model.version,
      contextTokens: needsEvidence.value ? draft.contextTokens : 512,
      minAvailableBytes: Number(availableMiB) * 1024 ** 2,
      gpuMinBytes: draft.backend === 'cpu' ? 0 : Number(gpuMiB) * 1024 ** 2,
      cpuOk: draft.backend === 'cpu' || draft.cpuOk,
      gateProposal: needsEvidence.value ? proposal : undefined,
      mirrors: mirrorOrigins.split(/\s+/).filter(Boolean),
    },
    'Variant submitted for approval.',
  )
}

function applyTransition() {
  const next = transition.value
  if (!next) return
  return submit(
    {
      action: next.action,
      id: next.variant.id,
      reason: next.reason,
      replacement: next.replacement,
    },
    'Variant updated.',
  )
}
</script>

<template>
  <div>
    <button
      v-if="model && !editing"
      type="button"
      class="ui-button ui-button--secondary"
      :disabled="busy"
      @click="openDraft"
    >
      Draft variant
    </button>
    <p v-if="soloApproval" class="portal-notice mt-3">
      Pilot self-approval is enabled. Stable releases require a second super admin.
    </p>
    <p v-if="notice" class="portal-notice mt-3" role="status">{{ notice }}</p>
    <p v-if="problem" class="portal-error mt-3" role="alert">{{ problem }}</p>
    <form
      v-if="editing"
      class="border-t border-casepacket-rule pt-4 mt-4 grid gap-4 sm:grid-cols-2"
      @submit.prevent="createDraft"
    >
      <p v-if="model" class="break-words text-sm text-casepacket-muted sm:col-span-2">
        Model file · {{ model.artifactId }} · Revision {{ model.artifact.revision }}
      </p>
      <label class="portal-label"
        >Channel
        <CasePacketField
          ><select v-model="draft.channel" class="portal-input">
            <option>pilot</option>
            <option>stable</option>
          </select></CasePacketField
        >
      </label>
      <label v-if="!model?.tier" class="portal-label"
        >Tier
        <CasePacketField
          ><select v-model="draft.tier" class="portal-input">
            <option
              v-for="value in ['essential', 'balanced', 'advanced', 'professional', 'search']"
              :key="value"
            >
              {{ value }}
            </option>
          </select></CasePacketField
        >
      </label>
      <label class="portal-label"
        >Platform
        <CasePacketField
          ><select v-model="draft.platform" class="portal-input">
            <option
              v-for="value in ['macos-arm64', 'macos-x64', 'windows-x64', 'linux-x64']"
              :key="value"
            >
              {{ value }}
            </option>
          </select></CasePacketField
        >
      </label>
      <label class="portal-label"
        >Backend
        <CasePacketField
          ><select v-model="draft.backend" class="portal-input">
            <option>metal</option>
            <option>cpu</option>
            <option>vulkan</option>
          </select></CasePacketField
        >
      </label>
      <label class="portal-label"
        >Quantization
        <CasePacketField
          ><select v-model="draft.quantization" class="portal-input">
            <option v-for="value in ['Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0', 'IQ4_XS']" :key="value">
              {{ value }}
            </option>
          </select></CasePacketField
        >
      </label>
      <label class="portal-label"
        >Minimum RAM (GiB)
        <CasePacketField
          ><input
            v-model.number="draft.minimumRamGiB"
            class="portal-input"
            type="number"
            min="1"
            max="512"
            required
        /></CasePacketField>
      </label>
      <label class="portal-label"
        >Host memory budget (GiB)
        <CasePacketField
          ><input
            v-model.number="draft.hostBudgetGiB"
            class="portal-input"
            type="number"
            min="1"
            :max="draft.minimumRamGiB"
            required
        /></CasePacketField>
      </label>
      <label class="portal-label"
        >GPU memory budget (GiB)
        <CasePacketField
          ><input
            v-model.number="draft.gpuBudgetGiB"
            class="portal-input"
            type="number"
            min="0"
            max="512"
            required
        /></CasePacketField>
      </label>
      <div class="sm:col-span-2">
        <h4 class="font-semibold">Technical details</h4>
        <p class="text-sm text-casepacket-muted">
          Tokens are pieces of text the model processes. The context limit controls how many it can
          handle at once.
        </p>
      </div>
      <label v-if="needsEvidence" class="portal-label"
        >Context tokens
        <CasePacketField
          ><input
            v-model.number="draft.contextTokens"
            class="portal-input"
            type="number"
            min="4096"
            max="32768"
            required
        /></CasePacketField>
      </label>
      <label class="portal-label"
        >Engine label
        <CasePacketField
          ><input
            v-model="draft.engineLabel"
            class="portal-input"
            maxlength="80"
            :placeholder="model?.name"
        /></CasePacketField>
      </label>
      <label class="portal-label"
        >KV cache bytes per token
        <CasePacketField
          ><input
            v-model.number="draft.kvBytesPerToken"
            class="portal-input"
            type="number"
            :min="needsEvidence ? 1 : 0"
            max="16777216"
            required
        /></CasePacketField>
      </label>
      <label class="portal-label"
        >Minimum available memory (MiB)
        <CasePacketField
          ><input
            v-model.number="draft.availableMiB"
            class="portal-input"
            type="number"
            min="1"
            max="524288"
            required
        /></CasePacketField>
      </label>
      <label v-if="draft.backend !== 'cpu'" class="portal-label"
        >Minimum GPU memory (MiB)
        <CasePacketField
          ><input
            v-model.number="draft.gpuMiB"
            class="portal-input"
            type="number"
            min="0"
            max="524288"
            required
        /></CasePacketField>
      </label>
      <label v-if="draft.backend !== 'cpu'" class="portal-label flex items-center gap-2">
        <input v-model="draft.cpuOk" type="checkbox" />
        Model also supports CPU
      </label>
      <label class="portal-label"
        >Minimum app version
        <CasePacketField
          ><input v-model="draft.minimumAppVersion" class="portal-input" maxlength="24" required
        /></CasePacketField>
      </label>
      <label v-if="needsEvidence" class="portal-label"
        >Approved evaluation reference
        <CasePacketField
          ><input v-model="draft.evaluation" class="portal-input" maxlength="300" required
        /></CasePacketField>
      </label>
      <label v-if="needsEvidence" class="portal-label sm:col-span-2"
        >Feature gate proposal (JSON)
        <CasePacketField>
          <textarea v-model="draft.gateProposal" class="portal-input" rows="4" maxlength="5000" />
        </CasePacketField>
      </label>
      <label class="portal-label sm:col-span-2"
        >HTTPS mirror origins, separated by spaces
        <CasePacketField
          ><input v-model="draft.mirrorOrigins" class="portal-input" maxlength="1608"
        /></CasePacketField>
      </label>
      <label class="portal-label sm:col-span-2"
        >Reason
        <CasePacketField
          ><input v-model="draft.reason" class="portal-input" maxlength="400" required
        /></CasePacketField>
      </label>
      <div class="flex gap-3 sm:col-span-2">
        <button type="submit" class="ui-button ui-button--primary" :disabled="busy">
          Submit for approval
        </button>
        <button
          type="button"
          class="ui-button ui-button--secondary"
          :disabled="busy"
          @click="editing = false"
        >
          Cancel
        </button>
      </div>
    </form>
    <p v-if="!variants.length && !editing" class="mt-3 text-sm text-casepacket-muted">
      No releases yet.
    </p>
    <ul v-if="variants.length" class="mt-3 divide-y divide-casepacket-rule">
      <li v-for="variant in variants" :key="variant.id" class="py-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 class="font-semibold">
              <template v-if="!model">{{ variant.displayName }} · </template>
              {{ variant.platform }} · {{ variant.backend }} · {{ variant.quantization }}
            </h4>
            <p class="text-sm text-casepacket-muted">
              <template v-if="variant.name !== variant.displayName">{{ variant.name }} · </template>
              <span class="capitalize">{{ variant.channel }} · {{ variant.state }}</span>
            </p>
            <p class="break-all font-mono text-xs text-casepacket-muted">{{ variant.sha256 }}</p>
            <details v-if="variant.gateResults" class="mt-1 text-sm">
              <summary>Feature gate results</summary>
              <p class="break-all">Evaluation run · {{ variant.evalRunId }}</p>
              <ul class="mt-1 space-y-1">
                <li v-for="(result, feature) in variant.gateResults" :key="feature">
                  <span class="capitalize">{{ feature.replaceAll('_', ' ') }}</span>
                  · {{ (typeof result === 'string' ? result : result.status).replaceAll('_', ' ') }}
                  <span v-if="typeof result !== 'string'"> · {{ result.reason }}</span>
                </li>
              </ul>
            </details>
            <p v-if="variant.evaluation" class="break-words text-sm">
              Evaluation · {{ variant.evaluation }}
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="[action, label] in actions(variant)"
              :key="action"
              type="button"
              class="ui-button ui-button--secondary"
              :disabled="busy"
              @click="openTransition(variant, action, label)"
            >
              {{ label }}
            </button>
          </div>
        </div>
        <form
          v-if="transition?.variant.id === variant.id"
          class="mt-3 grid gap-3 border border-casepacket-rule p-3"
          @submit.prevent="applyTransition"
        >
          <p v-if="transition.action === 'catalog_revoke'" class="text-sm">
            Revocation stops use of this artifact on all channels once the desktop refreshes its
            catalogue.
          </p>
          <label v-if="transition.action === 'catalog_revoke'" class="portal-label"
            >Approved replacement
            <CasePacketField
              ><select v-model="transition.replacement" class="portal-input">
                <option value="">None</option>
                <option v-for="value in replacements" :key="value.id" :value="value.id">
                  {{ value.displayName }} · {{ value.name }} · {{ value.quantization }} ·
                  {{ value.sha256.slice(0, 12) }}
                </option>
              </select></CasePacketField
            >
          </label>
          <label class="portal-label"
            >Reason
            <CasePacketField
              ><input v-model="transition.reason" class="portal-input" maxlength="400" required
            /></CasePacketField>
          </label>
          <div class="flex flex-wrap gap-2">
            <button type="submit" class="ui-button ui-button--primary" :disabled="busy">
              {{ transition.label }} variant
            </button>
            <button
              type="button"
              class="ui-button ui-button--secondary"
              :disabled="busy"
              @click="transition = undefined"
            >
              Cancel
            </button>
          </div>
        </form>
      </li>
    </ul>
  </div>
</template>
