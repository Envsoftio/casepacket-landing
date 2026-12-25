<script setup lang="ts">
import { ScanText } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('AI models', 'Manage local AI model downloads for CasePacket.')

const { data, error, refresh, pending } = useDashboardFetch('/api/internal/ai-models')
const ocrPending = ref(false)
const ocrError = ref('')
const reviewOcr = ref<{ control: 'download' | 'execution'; enabled: boolean }>()
async function changeOcrRecovery() {
  if (!reviewOcr.value || ocrPending.value) return
  const { control, enabled } = reviewOcr.value
  reviewOcr.value = undefined
  ocrPending.value = true
  ocrError.value = ''
  try {
    await $fetch('/api/internal/ai-models', {
      method: 'POST',
      body: { action: 'ocr_recovery_policy', control, enabled },
    })
    await refresh()
  } catch (error) {
    ocrError.value = parseApiError(error).text
  } finally {
    ocrPending.value = false
  }
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="AI models"
    description="Manage approved models and downloads."
  >
    <div class="portal-content staff-page">
      <div v-if="error" role="alert" class="portal-error">
        {{ parseApiError(error).text }}
        <button type="button" class="ui-action-link ml-2" @click="refresh()">Try again</button>
      </div>
      <PortalAiModelRegistry
        v-else-if="data"
        :models="data.models"
        :variants="data.variants"
        :solo-approval="data.soloApproval"
        :refresh="refresh"
      />
      <section v-if="data?.ocrRecovery" class="ui-card mt-6" aria-labelledby="ocr-recovery-heading">
        <h2 id="ocr-recovery-heading" class="text-xl font-semibold">
          <ScanText :size="20" aria-hidden="true" /> Better scan search
        </h2>
        <p class="mt-1 text-sm text-casepacket-muted">
          Helps users find more text in faint Hindi and English scans. It runs on supported Windows
          PCs and Macs, and the scans stay on the user's device.
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-between gap-4">
          <p class="text-sm">
            Downloads are {{ data.ocrRecovery.download_enabled ? 'allowed' : 'paused' }}. People who
            already downloaded it can keep using it if use is allowed.
          </p>
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="ocrPending"
            @click="
              reviewOcr = { control: 'download', enabled: !data.ocrRecovery.download_enabled }
            "
          >
            {{ data.ocrRecovery.download_enabled ? 'Pause downloads' : 'Allow downloads' }}
          </button>
        </div>
        <div class="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p class="text-sm">
              Better scan search is {{ data.ocrRecovery.execution_enabled ? 'on' : 'paused' }} for
              users who have downloaded it.
            </p>
            <p class="text-sm text-casepacket-muted">
              Installed copies can keep working offline if use was allowed at their last online
              check. If you pause use, each device gets the change the next time it checks online.
            </p>
          </div>
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="ocrPending"
            @click="
              reviewOcr = { control: 'execution', enabled: !data.ocrRecovery.execution_enabled }
            "
          >
            {{ data.ocrRecovery.execution_enabled ? 'Pause use' : 'Allow use' }}
          </button>
        </div>
        <ActionReview
          v-if="reviewOcr"
          title="Change better scan search for all users?"
          confirm-label="Confirm change"
          @cancel="reviewOcr = undefined"
          @confirm="changeOcrRecovery"
        >
          {{ reviewOcr.enabled ? 'Allow' : 'Pause' }}
          {{ reviewOcr.control === 'download' ? 'downloads' : 'use on installed devices' }}.
          {{
            reviewOcr.control === 'download'
              ? 'This does not change whether existing copies can run.'
              : 'Devices receive this change at their next online check.'
          }}
        </ActionReview>
        <p v-if="ocrError" role="alert" class="portal-error mt-4">{{ ocrError }}</p>
      </section>
    </div>
  </NuxtLayout>
</template>
