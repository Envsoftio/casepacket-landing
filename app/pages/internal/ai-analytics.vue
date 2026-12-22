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
      <div class="staff-toolbar justify-between">
        <div class="col-span-full flex flex-wrap items-end gap-3">
          <label for="ai-report-period" class="grid gap-1 text-sm font-medium">
            Report period
            <select
              id="ai-report-period"
              v-model="days"
              class="portal-input min-w-36! normal-case!"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </label>
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="pending"
            @click="refresh()"
          >
            <PortalPendingLabel
              :pending="pending"
              label="Refresh report"
              busy-label="Refreshing…"
            />
          </button>
        </div>
        <p v-if="data" class="col-span-full text-xs text-casepacket-muted" role="status">
          Updated
          <NuxtTime
            time-zone="Asia/Kolkata"
            locale="en-IN"
            :datetime="data.refreshedAt"
            date-style="medium"
            time-style="short"
          />
        </p>
      </div>
      <p v-if="error" class="portal-error" role="alert">{{ parseApiError(error).text }}</p>
      <div :aria-busy="pending">
        <AiUsageReport v-if="data" :usage="data" />
        <template v-else-if="pending">
          <p class="sr-only" role="status">Loading app activity</p>
          <div aria-hidden="true" class="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <div v-for="card in 6" :key="card" class="ui-skeleton h-28" />
          </div>
        </template>
      </div>
    </div>
  </NuxtLayout>
</template>
