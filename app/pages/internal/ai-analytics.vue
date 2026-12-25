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
      <PortalStaffReportControls
        v-model="days"
        period-id="ai-report-period"
        :pending="pending"
        @refresh="refresh()"
      >
        <template #updated>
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
        </template>
      </PortalStaffReportControls>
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
