<script setup lang="ts">
import { ArrowLeft, History } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Account activity', 'Review a CasePacket customer account’s activity.')

const route = useRoute()
const accountId = computed(() => String(route.params.accountId))
const page = computed(() => Math.max(1, Math.trunc(Number(route.query.page || 1)) || 1))
const { data, error, pending, refresh } = useDashboardFetch(
  () => `/api/internal/account-activity/${accountId.value}`,
  { query: { page } },
)
const descriptions: Record<string, string> = {
  'account.created': 'Account created',
  'organisation.renamed': 'Chamber or firm renamed',
  'invitation.created': 'Invitation sent',
  'invitation.revoked': 'Invitation revoked',
  'invitation.reissued': 'Invitation reissued',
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
  'support.customer_message': 'Customer sent a support message',
}
function goToPage(next: number) {
  return navigateTo({ path: route.path, query: next === 1 ? {} : { page: String(next) } })
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    :title="error ? 'Account activity unavailable' : data?.account.name || 'Account activity'"
  >
    <template v-if="data && !error" #description>
      {{ data.account.accountType === 'personal' ? 'Solo advocate' : 'Law firm' }}
      <template v-if="data.account.accountType === 'organisation'">
        · {{ data.account.members }} {{ data.account.members === 1 ? 'member' : 'members' }}
      </template>
    </template>
    <div class="portal-content staff-page">
      <NuxtLink class="ui-action-link text-sm" to="/internal/customers"
        ><ArrowLeft :size="16" aria-hidden="true" />All customers</NuxtLink
      >
      <div v-if="error" role="alert" class="mt-6">
        <p class="portal-error mt-4">{{ parseApiError(error).text }}</p>
        <button class="ui-button ui-button--secondary mt-3" @click="refresh()">Try again</button>
      </div>
      <div v-else-if="data" class="staff-detail-grid mt-4">
        <aside class="ui-card staff-summary" aria-label="Account summary">
          <dl class="staff-summary-list">
            <div v-if="page === 1 && data.events[0]">
              <dt>Last account change</dt>
              <dd>
                <NuxtTime
                  :datetime="data.events[0].createdAt"
                  time-zone="Asia/Kolkata"
                  date-style="medium"
                  locale="en-IN"
                />
              </dd>
            </div>
            <div>
              <dt>Account</dt>
              <dd>{{ data.account.name }}</dd>
            </div>
            <div>
              <dt>Account type</dt>
              <dd>{{ data.account.accountType === 'personal' ? 'Solo advocate' : 'Law firm' }}</dd>
            </div>
          </dl>
          <NuxtLink
            v-if="data.account.ownerId"
            class="ui-action-link mt-3 inline-block text-sm"
            :to="`/internal/customers/${data.account.ownerId}`"
          >
            View customer profile
          </NuxtLink>
          <NuxtLink
            v-else
            class="ui-action-link mt-3 inline-block text-sm"
            :to="`/internal/organisations/${data.account.id}`"
          >
            View firm and members
          </NuxtLink>
        </aside>
        <section class="staff-detail-main" aria-labelledby="activity-heading">
          <h2 id="activity-heading" class="font-heading text-xl font-semibold">
            <History :size="20" aria-hidden="true" /> Activity timeline
          </h2>
          <p v-if="!data.events.length" class="mt-4 text-sm text-casepacket-muted">
            No activity on this page.
          </p>
          <ol v-else class="staff-timeline mt-4 divide-y divide-casepacket-rule">
            <li
              v-for="event in data.events"
              :key="`${event.event}-${event.id}`"
              class="flex flex-wrap justify-between gap-3 py-4"
            >
              <div class="min-w-0">
                <p class="font-semibold">{{ descriptions[event.event] }}</p>
                <p v-if="event.person" class="mt-1 break-words text-sm text-casepacket-muted">
                  {{ event.person }}
                </p>
                <NuxtLink
                  v-if="event.ticketId"
                  class="ui-data-link mt-1 inline-block text-sm"
                  :to="`/internal/tickets/${event.ticketId}`"
                >
                  Open support ticket
                </NuxtLink>
              </div>
              <NuxtTime
                time-zone="Asia/Kolkata"
                locale="en-IN"
                class="text-sm text-casepacket-muted"
                :datetime="event.createdAt"
                date-style="medium"
                time-style="short"
              />
            </li>
          </ol>
          <nav
            v-if="page > 1 || data.hasMore"
            aria-label="Activity pages"
            class="ui-pagination mt-5"
          >
            <button
              class="ui-button ui-button--secondary"
              :disabled="page === 1 || pending"
              @click="goToPage(page - 1)"
            >
              Previous
            </button>
            <span>Page {{ page }}</span>
            <button
              class="ui-button ui-button--secondary"
              :disabled="!data.hasMore || pending"
              @click="goToPage(page + 1)"
            >
              Next
            </button>
          </nav>
        </section>
      </div>
      <p v-else-if="pending" role="status" class="mt-6 text-sm text-casepacket-muted">
        Loading activity…
      </p>
    </div>
  </NuxtLayout>
</template>
