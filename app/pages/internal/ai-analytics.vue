<script setup lang="ts">
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('AI analytics', 'View reported CasePacket AI activity.')

const days = ref('30')
const { data, error, refresh, pending } = useDashboardFetch('/api/internal/ai-analytics', {
  query: computed(() => ({ days: days.value })),
})
</script>

<template>
  <NuxtLayout
    name="portal"
    title="AI analytics"
    description="Feature usage, outcomes and model health reported by CasePacket desktops."
    :pending="pending"
  >
    <div class="portal-content space-y-5">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-wrap items-end gap-3">
          <label for="ai-report-period" class="grid gap-1 text-sm font-medium">
            Report period
            <select id="ai-report-period" v-model="days" class="portal-input w-auto! normal-case!">
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </label>
          <button
            type="button"
            class="portal-button-secondary"
            :disabled="pending"
            @click="refresh()"
          >
            {{ pending ? 'Refreshing…' : 'Refresh report' }}
          </button>
        </div>
        <p v-if="data" class="text-xs text-casepacket-muted" role="status">
          Updated
          <NuxtTime :datetime="data.refreshedAt" date-style="medium" time-style="short" />
        </p>
      </div>
      <p v-if="error" class="portal-error" role="alert">{{ parseApiError(error).text }}</p>
      <div :aria-busy="pending">
        <AiUsageReport v-if="data" :usage="data" />
        <template v-else-if="pending">
          <p class="sr-only" role="status">Loading AI activity</p>
          <div aria-hidden="true" class="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div
              v-for="card in 4"
              :key="card"
              class="h-28 rounded-xl border border-casepacket-rule bg-casepacket-tint motion-safe:animate-pulse"
            />
          </div>
        </template>
      </div>
    </div>
  </NuxtLayout>
</template>
