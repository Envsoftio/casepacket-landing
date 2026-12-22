<script setup lang="ts">
import { Search } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Support tickets', 'Review the CasePacket support queue.')
const route = useRoute()
const search = computed(() => (typeof route.query.search === 'string' ? route.query.search : ''))
const searchInput = ref(search.value)
watch(search, (value) => {
  searchInput.value = value
})
const page = computed(() => Math.max(1, Number(route.query.page || 1) || 1))
const { data, error, pending, refresh } = useDashboardFetch<{
  tickets: {
    id: string
    subject: string
    status: string
    accountName: string
    creatorEmail: string
    updatedAt: number
  }[]
  hasMore: boolean
}>('/api/internal/tickets', { query: { search, page }, watch: [search, page] })
function submitSearch() {
  navigateTo({
    path: '/internal/tickets',
    query: searchInput.value.trim() ? { search: searchInput.value.trim() } : {},
  })
}
function goToPage(next: number) {
  navigateTo({
    path: '/internal/tickets',
    query: { ...(search.value ? { search: search.value } : {}), page: String(next) },
  })
}
</script>
<template>
  <NuxtLayout :loading="!data && !error" :pending="pending" name="portal" title="Support tickets">
    <div class="portal-content staff-page">
      <form class="staff-toolbar" @submit.prevent="submitSearch">
        <label class="sr-only" for="ticket-search">Search tickets</label>
        <div class="ui-search">
          <Search :size="16" aria-hidden="true" />
          <CasePacketField
            ><input
              id="ticket-search"
              v-model="searchInput"
              class="ui-input"
              type="search"
              maxlength="100"
              placeholder="Search tickets"
          /></CasePacketField>
        </div>
        <button class="ui-button ui-button--primary">Search</button>
        <NuxtLink v-if="search" class="ui-action-link text-sm min-h-11" to="/internal/tickets"
          >Clear search</NuxtLink
        >
      </form>
      <div v-if="error" role="alert" class="mt-5">
        <p class="portal-error">{{ parseApiError(error).text }}</p>
        <button class="ui-button ui-button--secondary mt-3" @click="refresh()">Try again</button>
      </div>
      <div v-else class="mt-5" aria-live="polite">
        <p v-if="pending && !data" role="status">Loading tickets…</p>
        <p v-else-if="!data?.tickets.length" class="staff-list-empty">
          {{ search ? 'No tickets match this search.' : 'No tickets yet.' }}
        </p>
        <div v-else class="ui-table-scroll staff-table-wrap" tabindex="0">
          <table class="ui-table staff-ticket-list" aria-label="Support tickets">
            <thead>
              <tr>
                <th scope="col">Ticket</th>
                <th scope="col">Status</th>
                <th scope="col">Updated</th>
              </tr>
            </thead>
            <TransitionGroup tag="tbody" name="motion-row" appear>
              <tr v-for="ticket in data.tickets" :key="ticket.id">
                <td>
                  <NuxtLink class="ui-data-link" :to="`/internal/tickets/${ticket.id}`">{{
                    ticket.subject
                  }}</NuxtLink>
                  <span class="ui-table__detail"
                    >{{ ticket.accountName }} · {{ ticket.creatorEmail }}</span
                  >
                </td>
                <td>
                  <span
                    class="ui-badge capitalize"
                    :data-live-status="ticket.status === 'open' ? '' : undefined"
                    :class="{
                      'ui-status--warning': ticket.status === 'awaiting_support',
                      'ui-status--info':
                        ticket.status === 'open' || ticket.status === 'awaiting_customer',
                      'ui-status--success': ticket.status === 'resolved',
                    }"
                    >{{ ticket.status.replaceAll('_', ' ') }}</span
                  >
                </td>
                <td>
                  <span class="sm:hidden">Updated </span>
                  <NuxtTime
                    time-zone="Asia/Kolkata"
                    locale="en-IN"
                    :datetime="ticket.updatedAt"
                    date-style="medium"
                  />
                </td>
              </tr>
            </TransitionGroup>
          </table>
        </div>
        <nav
          v-if="data && (page > 1 || data.hasMore)"
          aria-label="Ticket pages"
          class="ui-pagination mt-5"
        >
          <button
            class="ui-button ui-button--secondary"
            :disabled="page === 1 || pending"
            @click="goToPage(page - 1)"
          >
            Previous</button
          ><span>Page {{ page }}</span
          ><button
            class="ui-button ui-button--secondary"
            :disabled="!data.hasMore || pending"
            @click="goToPage(page + 1)"
          >
            Next
          </button>
        </nav>
      </div>
    </div>
  </NuxtLayout>
</template>

<style scoped>
@media (max-width: 639px) {
  .staff-ticket-list thead {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  .staff-ticket-list tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    padding: 16px;
    gap: 8px;
  }
  .staff-ticket-list tr + tr {
    border-top: 1px solid var(--border);
  }
  .staff-table-wrap .staff-ticket-list td {
    padding: 0;
    border: 0;
    block-size: auto;
    min-width: 0;
    white-space: normal;
  }

}
</style>
