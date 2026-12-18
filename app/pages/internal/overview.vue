<script setup lang="ts">
import { Search } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Super Admin Dashboard', 'Oversee CasePacket customers and service health.')

const route = useRoute()
const search = computed(() => (typeof route.query.search === 'string' ? route.query.search : ''))
const type = computed(() =>
  route.query.type === 'personal' || route.query.type === 'organisation' ? route.query.type : '',
)
const page = computed(() => Math.max(1, Math.trunc(Number(route.query.page || 1)) || 1))
const searchInput = ref(search.value)
const typeInput = ref<string>(type.value)
watch([search, type], () => {
  searchInput.value = search.value
  typeInput.value = type.value
})

const days = ref('7')
const [
  { data, error, pending, refresh },
  { data: activity, error: activityError, pending: loadingActivity, refresh: refreshActivity },
  { data: desktop, error: desktopError, refresh: refreshDesktop },
] = [
  useDashboardFetch('/api/internal/overview', { query: { days } }),
  useDashboardFetch('/api/internal/account-activity', { query: { search, type, page } }),
  useDashboardFetch('/api/internal/desktop-client'),
]

function filterActivity(next = 1) {
  return navigateTo({
    path: '/internal/overview',
    query: {
      search: searchInput.value.trim() || undefined,
      type: typeInput.value || undefined,
      page: next > 1 ? String(next) : undefined,
    },
    hash: '#account-activity',
  })
}

async function refreshDashboard() {
  await Promise.all([refresh(), refreshActivity(), refreshDesktop()])
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Overview"
    inline-actions
  >
    <template v-if="data || error" #actions>
      <a
        v-if="data && !error"
        href="#account-activity"
        class="ui-button ui-button--secondary ui-button--sm"
        >Browse accounts</a
      >
      <NuxtLink
        v-if="data && !error"
        :to="{ path: '/internal/customers', query: { trial: 'used' } }"
        class="ui-button ui-button--secondary ui-button--sm"
      >
        Browse customers who used a trial
      </NuxtLink>
      <button
        type="button"
        class="ui-button ui-button--secondary ui-button--sm"
        :disabled="pending || loadingActivity"
        @click="refreshDashboard()"
      >
        Refresh dashboard
      </button>
      <template v-if="data && !error">
        <div class="staff-period">
          <label for="activity-period">Activity period</label>
          <CasePacketSelect
            id="activity-period"
            v-model="days"
            class="portal-input w-auto! normal-case!"
            :options="[
              { value: '7', label: 'Last 7 days' },
              { value: '30', label: 'Last 30 days' },
            ]"
          />
        </div>
      </template>
    </template>
    <div class="portal-content staff-page">
      <div v-if="error" role="alert" class="portal-error mt-8">
        {{
          error.statusCode === 403
            ? 'Your account does not have super-admin access.'
            : parseApiError(error).text
        }}
      </div>
      <template v-else-if="data">
        <section aria-labelledby="customer-metrics">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="customer-metrics" class="font-heading text-xl font-semibold">
              Customer activity
            </h2>
          </div>
          <dl class="staff-kpis" :aria-busy="pending">
            <div class="ui-stat">
              <dt class="text-sm text-casepacket-muted">Total solo accounts</dt>
              <dd class="ui-stat__value" data-countup>
                {{ data.counts.personal }}
              </dd>
            </div>
            <div class="ui-stat">
              <dt class="text-sm text-casepacket-muted">Total law firms</dt>
              <dd class="ui-stat__value" data-countup>
                {{ data.counts.organisations }}
              </dd>
            </div>
            <div class="ui-stat">
              <dt class="text-sm text-casepacket-muted">Accounts with activity</dt>
              <dd class="ui-stat__value" data-countup>
                {{ pending ? '…' : data.counts.activeAccounts }}
              </dd>
            </div>
            <div class="ui-stat">
              <dt class="text-sm text-casepacket-muted">Tickets opened</dt>
              <dd class="ui-stat__value" data-countup>
                {{ pending ? '…' : data.counts.newTickets }}
              </dd>
            </div>
          </dl>
        </section>

        <div class="staff-overview-columns mt-5">
          <section class="ui-card" aria-labelledby="signup-funnel">
            <h2 id="signup-funnel" class="font-heading text-xl font-semibold">
              Activity after sign-up
            </h2>
            <p class="mt-2 text-sm text-casepacket-muted">
              Each count covers customers who signed up during the selected period. Activities can
              happen in any order. Desktop sign-in counts customers with a retained desktop grant.
              Trials and payments include activity on the customer’s original workspace.
            </p>
            <dl class="mt-4 grid gap-2 text-sm sm:grid-cols-3">
              <div
                v-for="{ label, count } in [
                  { label: 'Just me', count: data.signupOverview.signups.personal },
                  { label: 'Chamber or firm', count: data.signupOverview.signups.organisation },
                  { label: 'Not recorded', count: data.signupOverview.signups.unrecorded },
                ]"
                :key="label"
                class="ui-stat p-3"
              >
                <dt>{{ label }}</dt>
                <dd class="mt-1 text-lg font-semibold tabular-nums">{{ count }}</dd>
              </div>
            </dl>
            <PortalStaffSignupFunnel
              class="mt-5"
              :counts="data.signupOverview.funnel"
              :aria-busy="pending"
            />
          </section>
          <section class="ui-card" aria-labelledby="firms-to-contact">
            <h2 id="firms-to-contact" class="font-heading text-xl font-semibold">
              Firms to contact
            </h2>
            <p class="mt-2 text-sm text-casepacket-muted">
              Firms that signed up for more than 10 people and have no paid term yet.
            </p>
            <ul
              v-if="data.signupOverview.firmsToContact.length"
              class="mt-4 divide-y divide-casepacket-rule"
            >
              <li v-for="firm in data.signupOverview.firmsToContact" :key="firm.id" class="py-2">
                <NuxtLink
                  :to="`/internal/organisations/${firm.id}`"
                  class="ui-data-link wrap-anywhere"
                >
                  {{ firm.name }}
                </NuxtLink>
              </li>
            </ul>
            <p v-else class="mt-4 text-sm text-casepacket-muted">
              No firms to contact for this period.
            </p>
          </section>
        </div>

        <div class="staff-overview-columns mt-5">
          <section class="ui-card" aria-labelledby="support-queue">
            <header class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 id="support-queue" class="font-heading text-xl font-semibold">Needs support</h2>
                <p class="mt-1 text-sm text-casepacket-muted">
                  {{ data.counts.needsSupport }} awaiting a response or open
                </p>
              </div>
              <NuxtLink class="ui-action-link text-sm" to="/internal/tickets"
                >All support tickets</NuxtLink
              >
            </header>
            <p v-if="!data.issues.length" class="mt-5 text-sm text-casepacket-muted">
              No tickets need a response.
            </p>
            <ul v-else class="mt-4 divide-y divide-casepacket-rule border-t border-casepacket-rule">
              <li v-for="issue in data.issues" :key="issue.id" class="py-3 last:pb-0">
                <NuxtLink class="ui-data-link wrap-anywhere" :to="`/internal/tickets/${issue.id}`">
                  {{ issue.subject }}
                </NuxtLink>
                <p class="mt-1 break-words text-sm text-casepacket-muted">
                  {{ issue.customerName }} · {{ issue.accountName }} · {{ issue.category }} ·
                  <NuxtTime
                    time-zone="Asia/Kolkata"
                    locale="en-IN"
                    :datetime="issue.updatedAt"
                    date-style="medium"
                  />
                </p>
              </li>
            </ul>
          </section>

          <section class="ui-card" aria-labelledby="system-health">
            <h2 id="system-health" class="font-heading text-xl font-semibold">System health</h2>
            <dl class="mt-4 space-y-3 text-sm">
              <div class="flex items-baseline justify-between gap-3">
                <dt>Database check</dt>
                <dd class="font-semibold">Passed</dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt>Desktop sign-in registration</dt>
                <dd class="text-right font-semibold">
                  <span v-if="desktopError">Check unavailable</span>
                  <span v-else-if="desktop?.clientId">Registered</span>
                  <span v-else-if="desktop">Unregistered</span>
                  <span v-else>Checking…</span>
                </dd>
              </div>
              <div class="flex items-baseline justify-between gap-3">
                <dt>Recorded API failures · 24 hours</dt>
                <dd class="font-semibold tabular-nums">{{ data.failures.failures }}</dd>
              </div>
              <div
                v-if="data.failures.unavailable"
                class="flex items-baseline justify-between gap-3"
              >
                <dt>Service unavailable responses</dt>
                <dd class="font-semibold tabular-nums">{{ data.failures.unavailable }}</dd>
              </div>
            </dl>
            <p
              class="mt-4 border-t border-casepacket-rule pt-3 text-xs leading-relaxed text-casepacket-muted"
            >
              Checked
              <NuxtTime
                time-zone="Asia/Kolkata"
                locale="en-IN"
                :datetime="data.checkedAt"
                date-style="medium"
                time-style="short"
              />. Failure counts cover API responses recorded while the database is reachable.
            </p>
          </section>
        </div>

        <section
          id="account-activity"
          aria-labelledby="accounts-heading"
          class="mt-10 scroll-mt-24"
        >
          <h2 id="accounts-heading" class="font-heading text-xl font-semibold">Account activity</h2>
          <p class="mt-1 text-sm text-casepacket-muted">
            Account creation, membership changes and customer support messages.
          </p>
          <form class="staff-toolbar mt-4" @submit.prevent="filterActivity()">
            <label class="sr-only" for="activity-search"
              >Search by account name or solo owner's email</label
            >
            <div class="ui-search">
              <Search :size="16" aria-hidden="true" />
              <CasePacketField
                ><input
                  id="activity-search"
                  v-model="searchInput"
                  class="ui-input"
                  type="search"
                  maxlength="100"
                  placeholder="Account name or solo email"
              /></CasePacketField>
            </div>
            <label class="sr-only" for="activity-type">Account type</label>
            <CasePacketSelect
              id="activity-type"
              v-model="typeInput"
              class="portal-input col-span-full w-full! normal-case! sm:w-auto! sm:min-w-48"
              :options="[
                { value: '', label: 'All account types' },
                { value: 'organisation', label: 'Law firms' },
                { value: 'personal', label: 'Solo advocates' },
              ]"
            />
            <button class="ui-button ui-button--primary">Search</button>
          </form>

          <div v-if="activityError" role="alert" class="mt-4">
            <p class="portal-error">{{ parseApiError(activityError).text }}</p>
            <button class="ui-button ui-button--secondary mt-3" @click="refreshActivity()">
              Try again
            </button>
          </div>
          <p v-else-if="loadingActivity" role="status" class="mt-4 text-sm text-casepacket-muted">
            Loading account activity…
          </p>
          <p v-else-if="!activity?.accounts.length" class="mt-4 text-sm text-casepacket-muted">
            {{ search || type ? 'No accounts match this search.' : 'No customer accounts yet.' }}
          </p>
          <div v-else class="ui-table-scroll staff-table-wrap mt-5" tabindex="0">
            <table class="ui-table" aria-labelledby="accounts-heading">
              <thead>
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Last activity</th>
                  <th scope="col">Support</th>
                </tr>
              </thead>
              <TransitionGroup tag="tbody" name="motion-row" appear>
                <tr v-for="account in activity.accounts" :key="account.id">
                  <td>
                    <NuxtLink
                      class="ui-data-link wrap-anywhere"
                      :to="`/internal/activity/${account.id}`"
                    >
                      {{ account.name }}
                    </NuxtLink>
                    <span class="ui-table__detail">
                      {{ account.accountType === 'personal' ? 'Solo advocate' : 'Law firm' }}
                    </span>
                  </td>
                  <td>
                    <NuxtTime
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                      :datetime="account.lastActivityAt"
                      date-style="medium"
                    />
                  </td>
                  <td>
                    <span v-if="account.needsSupport" class="ui-badge ui-status--warning">
                      {{ account.needsSupport }} need support
                    </span>
                    <span v-else aria-hidden="true">—</span>
                  </td>
                </tr>
              </TransitionGroup>
            </table>
          </div>
          <nav
            v-if="activity && (page > 1 || activity.hasMore)"
            aria-label="Account pages"
            class="ui-pagination mt-5"
          >
            <button
              class="ui-button ui-button--secondary"
              :disabled="page === 1 || loadingActivity"
              @click="filterActivity(page - 1)"
            >
              Previous
            </button>
            <span>Page {{ page }}</span>
            <button
              class="ui-button ui-button--secondary"
              :disabled="!activity.hasMore || loadingActivity"
              @click="filterActivity(page + 1)"
            >
              Next
            </button>
          </nav>
        </section>
      </template>
      <p v-else-if="pending" role="status" class="mt-6 text-sm text-casepacket-muted">
        Loading dashboard…
      </p>
    </div>
  </NuxtLayout>
</template>
