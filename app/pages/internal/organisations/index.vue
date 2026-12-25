<script setup lang="ts">
import { Search } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Organisations', 'Find organisations in the staff workspace.')

type Organisation = { id: string; name: string; createdAt: number; memberCount: number }
const route = useRoute()
const searchInput = ref(typeof route.query.search === 'string' ? route.query.search : '')
const search = computed(() => (typeof route.query.search === 'string' ? route.query.search : ''))
watch(search, (value) => {
  searchInput.value = value
})
const page = computed(() => {
  const value = Number(route.query.page || 1)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const { data, error, pending, refresh } = useDashboardFetch<{
  organisations: Organisation[]
  page: number
  hasMore: boolean
}>('/api/internal/organisations', {
  query: { search, page },
  watch: [search, page],
})
function submitSearch() {
  navigateTo({
    path: '/internal/organisations',
    query: searchInput.value.trim() ? { search: searchInput.value.trim() } : {},
  })
}
function goToPage(nextPage: number) {
  navigateTo({
    path: '/internal/organisations',
    query: { ...(search.value ? { search: search.value } : {}), page: String(nextPage) },
  })
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Organisations"
    description="Find an organisation and review its members and invitations."
  >
    <div class="portal-content staff-page">
      <form class="staff-toolbar" @submit.prevent="submitSearch">
        <label class="sr-only" for="organisation-search">Search organisations by name</label>
        <div class="ui-search">
          <Search :size="16" aria-hidden="true" />
          <CasePacketField
            ><input
              id="organisation-search"
              v-model="searchInput"
              class="ui-input"
              type="search"
              maxlength="100"
              placeholder="Search organisation name"
              autocomplete="off"
          /></CasePacketField>
        </div>
        <button class="ui-button ui-button--primary" type="submit">Search</button>
        <NuxtLink v-if="search" class="ui-action-link text-sm min-h-11" to="/internal/organisations"
          >Clear search</NuxtLink
        >
      </form>
      <div v-if="error" role="alert" class="mt-5">
        <p class="portal-error">{{ parseApiError(error).text }}</p>
        <button class="ui-button ui-button--secondary mt-3" @click="refresh()">Try again</button>
      </div>
      <div v-else class="mt-5">
        <p v-if="pending && !data" role="status" class="text-sm text-casepacket-muted">
          Loading organisations…
        </p>
        <p v-else-if="data && !data.organisations.length" class="staff-list-empty">
          {{ search ? 'No organisations match this search.' : 'No organisations yet.' }}
        </p>
        <div v-else-if="data" class="ui-table-scroll staff-table-wrap" tabindex="0">
          <table class="ui-table staff-organisations" aria-label="Organisations">
            <thead class="bg-casepacket-tint">
              <tr>
                <th scope="col" class="p-3">Organisation</th>
                <th scope="col" class="ui-table__number">Members</th>
                <th scope="col" class="p-3">Created</th>
              </tr>
            </thead>
            <TransitionGroup tag="tbody" name="motion-row">
              <tr
                v-for="item in data.organisations"
                :key="item.id"
                class="border-t border-casepacket-rule"
              >
                <td class="p-3 font-semibold">
                  <NuxtLink class="ui-data-link" :to="`/internal/organisations/${item.id}`">{{
                    item.name
                  }}</NuxtLink>
                </td>
                <td class="ui-table__number">
                  {{ item.memberCount }}
                  <span class="sm:hidden">{{ item.memberCount === 1 ? 'member' : 'members' }}</span>
                </td>
                <td class="p-3">
                  <span class="sm:hidden">Created </span>
                  <NuxtTime
                    time-zone="Asia/Kolkata"
                    locale="en-IN"
                    :datetime="item.createdAt"
                    date-style="medium"
                  />
                </td>
              </tr>
            </TransitionGroup>
          </table>
        </div>
        <nav
          v-if="data && (page > 1 || data.hasMore)"
          aria-label="Organisation pages"
          class="ui-pagination mt-5"
        >
          <button
            class="ui-button ui-button--secondary"
            :disabled="page <= 1 || pending"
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
