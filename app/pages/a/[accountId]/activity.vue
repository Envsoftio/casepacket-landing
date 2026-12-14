<script setup lang="ts">
import { parseApiError } from '~/utils/api-error'
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo(
  'Activity log',
  'Review recent membership and ownership changes for your chamber or firm.',
)
const route = useRoute()
const id = String(route.params.accountId)
const { data, error, pending, refresh } = useDashboardFetch<{
  events: {
    event_type: string
    subject_id: string
    created_at: number
    actor_user_id: string
  }[]
}>(`/api/membership/accounts/${id}/audit`)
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
      <NuxtLink :to="`/a/${id}/members`" class="ui-action-link">← Members</NuxtLink>
      <p v-if="error" role="alert" class="portal-error mt-6">
        {{ parseApiError(error).text }}
        <button class="portal-link ml-2" :disabled="pending" @click="refresh()">Try again</button>
      </p>
      <section
        v-else
        class="ui-card customer-activity-panel mt-4"
        aria-labelledby="customer-activity-heading"
      >
        <h2 id="customer-activity-heading" class="title-3">Activity log</h2>
        <ol v-if="data?.events.length" class="customer-activity-list mt-4">
          <li
            v-for="item in data.events"
            :key="item.event_type + item.created_at"
            class="flex flex-wrap justify-between gap-2 py-3 text-sm"
          >
            <span class="font-semibold">{{
              eventLabels[item.event_type] || 'Chamber or firm updated'
            }}</span>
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
      </section>
    </div>
  </NuxtLayout>
</template>
