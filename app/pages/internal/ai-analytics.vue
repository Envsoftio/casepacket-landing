<script setup lang="ts">
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('App usage', 'View reported CasePacket AI activity.')

const days = ref('30')
const { data, error, refresh, pending } = useDashboardFetch('/api/internal/ai-analytics', {
  query: computed(() => ({ days: days.value })),
})
</script>

<template>
  <NuxtLayout
    name="portal"
    title="App usage"
    description="See how customers use the desktop app and AI features."
    :pending="pending"
  >
    <div class="portal-content staff-page space-y-5">
      <div
        role="group"
        aria-label="Report controls"
        class="flex flex-wrap items-center justify-between gap-2"
      >
        <div class="flex flex-wrap items-center gap-2">
          <label for="ai-report-period" class="flex items-center gap-3 text-sm font-medium">
            <span class="sr-only whitespace-nowrap sm:not-sr-only">Report period</span>
            <select
              id="ai-report-period"
              v-model="days"
              class="min-h-11! portal-input w-auto! min-w-36! normal-case!"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </label>
          <button
            type="button"
            class="min-h-11! ui-button ui-button--secondary"
            :disabled="pending"
            @click="refresh()"
          >
            <PortalPendingLabel :pending="pending" label="Refresh" busy-label="Refreshing…" />
          </button>
        </div>
        <p
          class="w-full sm:w-auto text-xs leading-5 tabular-nums text-casepacket-muted"
          role="status"
          aria-atomic="true"
        >
          <span v-if="pending" class="sr-only">{{
            data ? 'Refreshing report' : 'Loading app activity'
          }}</span>
          <span v-if="data" :aria-hidden="pending">
            Last {{ data.days }} days (UTC) ·
            <span class="inline-block"
              >Updated
              <NuxtTime
                time-zone="Asia/Kolkata"
                locale="en-IN"
                :datetime="data.refreshedAt"
                date-style="medium"
                time-style="medium"
              />
              IST</span
            ></span
          >
        </p>
      </div>
      <p v-if="error" class="portal-error" role="alert">
        {{ parseApiError(error).text }} Use Refresh to try again.
      </p>
      <div :aria-busy="pending">
        <AiUsageReport v-if="data" :usage="data" />
        <template v-else-if="pending">
          <div aria-hidden="true" class="grid grid-cols-2 gap-4 min-[700px]:grid-cols-4">
            <div v-for="card in 4" :key="card" class="ui-skeleton h-24" />
            <div class="ui-skeleton col-span-full h-10" />
            <div class="ui-skeleton col-span-full h-64" />
          </div>
        </template>
      </div>
    </div>
  </NuxtLayout>
</template>
