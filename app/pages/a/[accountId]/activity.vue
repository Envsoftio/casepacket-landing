<script setup lang="ts">
import { ArrowLeft, History } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo(
  'Activity log',
  'Review recent membership and ownership changes for your chamber or firm.',
)
const route = useRoute()
const id = computed(() => String(route.params.accountId))
const page = ref(1)
watch(id, () => {
  page.value = 1
})
const { data, error, pending, refresh } = useDashboardFetch<{
  page: number
  hasMore: boolean
  events: {
    id: string
    actor_name: string | null
    subject_name: string | null
    event_type: string
    subject_id: string
    created_at: number
    actor_user_id: string
  }[]
}>(() => `/api/membership/accounts/${id.value}/audit`, { query: { page } })
const eventLabels: Record<string, string> = {
  'organisation.created': 'Chamber or firm created',
  'organisation.renamed': 'Chamber or firm renamed',
  'invitation.created': 'Invitation sent',
  'invitation.revoked': 'Invitation revoked',
  'invitation.reissued': 'Invitation sent again',
  'invitation.accepted': 'Invitation accepted',
  'membership.role_changed': 'Member role changed',
  'membership.removed': 'Member removed',
  'vault_recovery.member_key_released': 'Owner approved a former member’s backup restore',
  'ownership.transfer_requested': 'Ownership transfer requested',
  'ownership.transferred': 'Ownership transferred',
  'licence_seat.assign': 'Licence seat assigned',
  'licence_seat.reassign': 'Licence seat transferred',
  'licence_seat.revoke': 'Licence seat removed',
  'licence_computer.added': 'Computer registered',
  'licence_computer.removed': 'Computer removed',
  'licence_computer.replacement_approved': 'Computer replacement approved',
}
</script>
<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Activity"
    description="Recent changes to this chamber or firm."
  >
    <div class="portal-content customer-page">
      <NuxtLink :to="`/a/${id}/members`" class="ui-action-link min-h-10"
        ><ArrowLeft :size="16" aria-hidden="true" />Members</NuxtLink
      >
      <p v-if="error" role="alert" class="portal-error mt-6">
        {{ parseApiError(error).text }}
        <button class="portal-link ml-2" :disabled="pending" @click="refresh()">Try again</button>
      </p>
      <section v-else class="customer-activity-panel" aria-labelledby="customer-activity-heading">
        <h2 id="customer-activity-heading" class="title-3">
          <History :size="20" aria-hidden="true" />Activity log
        </h2>
        <ol v-if="data?.events.length" class="customer-activity-list mt-4">
          <li
            v-for="item in data.events"
            :key="item.id"
            class="flex flex-wrap justify-between gap-2 py-3 text-sm"
          >
            <div class="min-w-0 wrap-anywhere">
              <span class="font-semibold">{{
                eventLabels[item.event_type] || 'Chamber or firm updated'
              }}</span>
              <p v-if="item.actor_name" class="text-casepacket-muted">By {{ item.actor_name }}</p>
              <p v-if="item.subject_name">For {{ item.subject_name }}</p>
            </div>
            <NuxtTime
              time-zone="Asia/Kolkata"
              locale="en-IN"
              class="text-casepacket-muted"
              :datetime="item.created_at"
              date-style="medium"
              time-style="medium"
            />
          </li>
        </ol>
        <p v-else class="ui-empty mt-3">No activity yet.</p>
        <nav
          v-if="data && (data.page > 1 || data.hasMore)"
          class="ui-pagination mt-4 gap-3 items-center"
          aria-label="Activity pages"
        >
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="pending || data.page <= 1"
            @click="page--"
          >
            Newer
          </button>
          <span role="status">Page {{ data.page }}</span>
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="pending || !data.hasMore"
            @click="page++"
          >
            Older
          </button>
        </nav>
      </section>
    </div>
  </NuxtLayout>
</template>
