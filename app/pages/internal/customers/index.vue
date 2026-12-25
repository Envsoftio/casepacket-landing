<script setup lang="ts">
import { formatDateTime } from '~/utils/format-date'
import { ArrowUp, ArrowDown, Mail, Search } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
import { signupTypeLabel, type CustomerSignup } from '~/utils/customer-signup'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Customers', 'Find customer accounts in the staff workspace.')

type Customer = CustomerSignup & {
  stage: string
  activity: string
  lastUsed: number | null
  matters: number | null
  bundles: number | null
  partial: boolean
  attention: string | null
  paid: boolean
  reported: boolean
  deleted: boolean
  id: string
  name: string
  email: string
  emailVerified: boolean
  createdAt: number
  accountCount: number
  activeTrialCount: number
  trialEndingSoon: boolean
  trialExpiresAt: number | null
  trialStatus: 'unused' | 'active' | 'expired'
}
const route = useRoute()
const columns = [
  { value: 'name', label: 'Customer' },
  { value: 'stage', label: 'Stage' },
  { value: 'lastUsed', label: 'Last used' },
  { value: 'matters', label: 'Matters' },
  { value: 'bundles', label: 'Bundles' },
  { value: 'trial', label: 'Trial or plan' },
  { value: 'joined', label: 'Joined' },
]
const stages = [
  'Signed up',
  'Email confirmed',
  'Opened the app',
  'Created a matter',
  'Built a bundle',
  'Saved a bundle',
  'Paid',
]
const milestoneOptions = computed(() =>
  route.query.days && !route.query.action
    ? [
        'Signed up',
        'Email confirmed',
        'Requested installer',
        'Opened the app',
        'Started a trial',
        'Created a matter',
        'Imported a document',
        'Built a bundle',
        'Saved a bundle',
        'Paid',
      ]
    : stages,
)
const filters = ['All', 'Active', 'Quiet', 'Stopped', 'Never used', 'Needs attention']
const selectedFilter = computed(() =>
  route.query.attention === '1' ? 'Needs attention' : String(route.query.activity || 'All'),
)
const stageFilter = ref(String(route.query.stage || 'all'))
watch(
  () => route.query.stage,
  (value) => {
    stageFilter.value = String(value || 'all')
  },
)
const sort = computed(() => String(route.query.sort || 'lastUsed'))
const direction = computed(() => (route.query.direction === 'asc' ? 'asc' : 'desc'))
function changeSort(value: string) {
  const ascending = sort.value === value ? direction.value === 'desc' : value === 'name'
  return navigateTo({
    path: route.path,
    query: { ...route.query, sort: value, direction: ascending ? 'asc' : 'desc', page: undefined },
  })
}
function filterLink(filter: string) {
  return {
    path: route.path,
    query: {
      ...route.query,
      page: undefined,
      attention: filter === 'Needs attention' ? '1' : undefined,
      activity: ['All', 'Needs attention'].includes(filter) ? undefined : filter,
    },
  }
}
const searchInput = ref(typeof route.query.search === 'string' ? route.query.search : '')
const search = computed(() => (typeof route.query.search === 'string' ? route.query.search : ''))
const trial = computed(() => {
  const value = route.query.trial
  return value === 'used' || value === 'active' || value === 'ending-soon' ? value : undefined
})
const signup = computed(() => {
  const value = route.query.signup
  return value === 'personal' || value === 'organisation' || value === 'unrecorded'
    ? value
    : undefined
})
const signupFilter = ref(signup.value ?? 'all')
const trialFilter = ref(trial.value ?? 'all')
watch([search, trial, signup], () => {
  searchInput.value = search.value
  trialFilter.value = trial.value ?? 'all'
  signupFilter.value = signup.value ?? 'all'
})
const page = computed(() => {
  const value = Number(route.query.page || 1)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const query = computed(() => {
  const { activity, stage, attention, action, days } = route.query
  return {
    activity,
    stage,
    attention,
    action,
    days,
    sort: sort.value,
    direction: direction.value,
    search: search.value,
    trial: trial.value,
    signup: signup.value,
    page: page.value,
  }
})
const { data, error, pending, refresh } = useDashboardFetch<{
  counts: Record<string, number>
  customers: Customer[]
  trialSummary: { total: number; active: number; endingSoon: number }
  page: number
  hasMore: boolean
}>('/api/internal/customers', {
  query,
  watch: [query],
})

function submitSearch() {
  navigateTo({
    path: '/internal/customers',
    query: {
      ...route.query,
      page: undefined,
      stage: stageFilter.value === 'all' ? undefined : stageFilter.value,
      days: stageFilter.value === 'all' && !route.query.action ? undefined : route.query.days,
      search: searchInput.value.trim() || undefined,
      trial: trialFilter.value === 'all' ? undefined : trialFilter.value,
      signup: signupFilter.value === 'all' ? undefined : signupFilter.value,
    },
  })
}
function emailHref(email: string) {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}`
}

const reminderDialog = ref<HTMLDialogElement | null>(null)
const reminderDone = ref<HTMLButtonElement | null>(null)
const reminder = ref<{ id: string; email: string; expiresAt: number } | null>(null)
const reminderSubject = ref('')
const reminderMessage = ref('')
const reminderSending = ref(false)
const reminderError = ref('')
const reminderNotice = ref('')

function draftReminder(customer: Customer, expiresAt: number) {
  const name = customer.name.trim().replace(/[\r\n]+/g, ' ')
  reminder.value = { id: customer.id, email: customer.email, expiresAt }
  reminderSubject.value = 'Your CasePacket free trial ends soon'
  reminderMessage.value = [
    name ? `Hi ${name},` : 'Hello,',
    '',
    `Your CasePacket free trial ends on ${formatDateTime(expiresAt)} IST.`,
    'If you have any questions or would like help choosing a licence, just reply to this email.',
    '',
    'The CasePacket team',
  ].join('\n')
  reminderError.value = ''
  reminderNotice.value = ''
  reminderDialog.value?.showModal()
}

async function sendReminder() {
  const draft = reminder.value
  if (!draft || reminderSending.value || reminderNotice.value) return
  reminderSending.value = true
  reminderError.value = ''
  try {
    await $fetch(`/api/internal/customers/${encodeURIComponent(draft.id)}/trial-reminder`, {
      method: 'POST',
      retry: 0,
      body: {
        email: draft.email,
        expiresAt: draft.expiresAt,
        subject: reminderSubject.value,
        message: reminderMessage.value,
      },
    })
    reminderNotice.value = `Mail provider accepted the reminder for ${draft.email}.`
    await nextTick()
    reminderDone.value?.focus()
  } catch (cause) {
    const problem = parseApiError(cause)
    reminderError.value = problem.code.startsWith('TRIAL_REMINDER_')
      ? problem.text
      : `Could not confirm the reminder was sent. ${problem.text}`
  } finally {
    reminderSending.value = false
  }
}

function goToPage(nextPage: number) {
  navigateTo({
    path: '/internal/customers',
    query: {
      ...route.query,
      search: search.value || undefined,
      trial: trial.value,
      signup: signup.value,
      page: String(nextPage),
    },
  })
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Customers"
    description="See who uses CasePacket and where they need help. Dates are in India time."
  >
    <div class="portal-content staff-page customer-directory">
      <nav class="quick-filters" aria-label="Customer activity">
        <NuxtLink
          v-for="filter in filters"
          :key="filter"
          :to="filterLink(filter)"
          :aria-current="filter === selectedFilter ? 'true' : undefined"
        >
          {{ filter }} <span>{{ data?.counts[filter] ?? '…' }}</span>
        </NuxtLink>
      </nav>
      <p v-if="route.query.days && route.query.stage && !route.query.action" class="mb-3 text-sm">
        Showing people who signed up in the last {{ route.query.days }} days and reached this
        milestone. The stage column shows their overall progress.
      </p>
      <p v-if="route.query.action" class="mb-3 text-sm">
        Filtered by app usage over {{ route.query.days || 30 }} days.
        <NuxtLink
          class="ui-action-link"
          :to="{
            path: route.path,
            query: { ...route.query, action: undefined, days: undefined, page: undefined },
          }"
          >Clear app filter</NuxtLink
        >
      </p>
      <form class="staff-toolbar" @submit.prevent="submitSearch">
        <label class="sr-only" for="customer-search">Search by name or email</label>
        <div class="ui-search">
          <Search :size="16" aria-hidden="true" />
          <CasePacketField
            ><input
              id="customer-search"
              v-model="searchInput"
              class="ui-input"
              type="search"
              maxlength="100"
              placeholder="Search name or email"
              autocomplete="off"
          /></CasePacketField>
        </div>
        <label class="sr-only" for="customer-stage">Stage</label>
        <CasePacketSelect
          id="customer-stage"
          v-model="stageFilter"
          class="portal-input min-w-0 normal-case!"
          :options="[{ value: 'all', label: 'Any stage' }, ...milestoneOptions]"
        />
        <label class="sr-only" for="customer-trial">Free trial usage</label>
        <CasePacketSelect
          id="customer-trial"
          v-model="trialFilter"
          class="portal-input min-w-0 normal-case!"
          :options="[
            { value: 'all', label: 'Any trial status' },
            { value: 'used', label: 'Trial started' },
            { value: 'active', label: 'Active trial' },
            { value: 'ending-soon', label: 'Ends in the next 7 days' },
          ]"
        />
        <label class="sr-only" for="customer-signup">Signed up as</label>
        <CasePacketSelect
          id="customer-signup"
          v-model="signupFilter"
          class="portal-input min-w-0 normal-case!"
          :options="[
            { value: 'all', label: 'Any sign-up type' },
            ...Object.entries(signupTypeLabel).map(([value, label]) => ({ value, label })),
          ]"
        />
        <button class="ui-button ui-button--primary" type="submit">Search</button>
      </form>

      <div v-if="data" class="trial-filters">
        <NuxtLink
          v-if="
            search ||
            trial ||
            signup ||
            stageFilter !== 'all' ||
            selectedFilter !== 'All' ||
            route.query.action
          "
          class="ui-action-link"
          to="/internal/customers"
          >Clear filters</NuxtLink
        >
        <span>All trials</span>
        <NuxtLink
          v-for="metric in [
            {
              trial: 'ending-soon',
              label: 'Ending within 7 days',
              count: data.trialSummary.endingSoon,
            },
            { trial: 'active', label: 'Active', count: data.trialSummary.active },
            { trial: 'used', label: 'Started', count: data.trialSummary.total },
          ]"
          :key="metric.trial"
          class="ui-data-link"
          :to="{ path: route.path, query: { trial: metric.trial } }"
          >{{ metric.label }} ({{ metric.count }})</NuxtLink
        >
      </div>
      <div class="directory">
        <div class="mobile-order">
          <label for="mobile-sort">Sort by</label>
          <CasePacketSelect
            id="mobile-sort"
            :model-value="sort"
            :options="columns"
            @update:model-value="(value) => value && changeSort(value)"
          />
          <button class="ui-button ui-button--secondary" type="button" @click="changeSort(sort)">
            {{ direction === 'asc' ? 'Ascending' : 'Descending' }}
            <component
              :is="direction === 'asc' ? ArrowUp : ArrowDown"
              :size="14"
              aria-hidden="true"
            />
          </button>
        </div>
        <div v-if="error" role="alert" class="mt-4">
          <p class="portal-error">{{ parseApiError(error).text }}</p>
          <button class="ui-button ui-button--secondary mt-3" @click="refresh()">Try again</button>
        </div>
        <div v-else class="mt-4">
          <p v-if="pending && !data" role="status" class="text-sm text-casepacket-muted">
            Loading customers…
          </p>
          <div v-else-if="data" class="staff-table-wrap directory-results">
            <table class="ui-table directory-list" aria-label="Customers">
              <thead class="bg-casepacket-tint">
                <tr>
                  <th
                    v-for="column in columns"
                    :key="column.value"
                    scope="col"
                    :aria-sort="
                      sort === column.value
                        ? direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    "
                  >
                    <button type="button" @click="changeSort(column.value)">
                      {{ column.label
                      }}<component
                        v-if="sort === column.value"
                        :is="direction === 'asc' ? ArrowUp : ArrowDown"
                        :size="14"
                        aria-hidden="true"
                      />
                    </button>
                  </th>
                </tr>
              </thead>
              <TransitionGroup tag="tbody" name="motion-row">
                <tr
                  v-for="customer in data.customers"
                  :key="customer.id"
                  class="border-t border-casepacket-rule"
                >
                  <td class="p-3 font-semibold">
                    <NuxtLink class="ui-data-link" :to="`/internal/customers/${customer.id}`">{{
                      customer.name || customer.email
                    }}</NuxtLink>
                    <div class="font-normal">
                      <a
                        :href="emailHref(customer.email)"
                        class="ui-data-link wrap-anywhere text-sm"
                        >{{ customer.name ? customer.email : 'Send email' }}</a
                      >
                    </div>
                    <p v-if="customer.attention" class="mt-1 note font-normal">
                      {{ customer.attention }}
                    </p>
                  </td>
                  <td data-label="Stage">
                    {{ customer.stage }}
                    <p v-if="customer.deleted" class="note">Reports deleted</p>
                    <p
                      v-else-if="customer.stage === 'Opened the app' && !customer.reported"
                      class="note"
                    >
                      No usage received yet
                    </p>
                  </td>
                  <td data-label="Last used">
                    <NuxtTime
                      v-if="customer.lastUsed != null"
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                      :datetime="customer.lastUsed"
                      date-style="medium"
                    /><template v-else>Not reported yet</template>
                  </td>
                  <td data-label="Matters">
                    {{ customer.matters ?? 'Not reported yet' }}
                    <p v-if="customer.partial && customer.matters != null" class="note">
                      Since reporting began
                    </p>
                  </td>
                  <td data-label="Bundles">
                    {{ customer.bundles ?? 'Not reported yet' }}
                    <p v-if="customer.partial && customer.bundles != null" class="note">
                      Since reporting began
                    </p>
                  </td>
                  <td data-label="Trial or plan">
                    <span v-if="customer.paid" class="ui-badge ui-status--success">Paid</span>
                    <template v-else>
                      <span
                        class="ui-badge"
                        :class="
                          customer.trialEndingSoon && customer.trialStatus === 'active'
                            ? 'ui-status--warning'
                            : customer.trialStatus === 'active'
                              ? 'ui-status--success'
                              : ''
                        "
                      >
                        {{
                          customer.activeTrialCount > 1
                            ? `${customer.activeTrialCount} active`
                            : { active: 'Active', expired: 'Expired', unused: 'Unused' }[
                                customer.trialStatus
                              ]
                        }}
                      </span>
                      <p
                        v-if="customer.trialExpiresAt !== null"
                        class="mt-1 text-xs text-casepacket-muted"
                      >
                        {{
                          customer.activeTrialCount > 1
                            ? 'Next expiry'
                            : customer.trialStatus === 'active'
                              ? 'Ends'
                              : 'Ended'
                        }}
                        <NuxtTime
                          time-zone="Asia/Kolkata"
                          locale="en-IN"
                          :datetime="customer.trialExpiresAt"
                          date-style="medium"
                          time-style="short"
                        />
                      </p>
                      <button
                        v-if="
                          customer.emailVerified &&
                          customer.trialEndingSoon &&
                          customer.trialExpiresAt !== null
                        "
                        type="button"
                        @click="draftReminder(customer, customer.trialExpiresAt)"
                        :aria-label="`Draft trial reminder for ${customer.name || customer.email}`"
                        class="ui-button ui-button--secondary mt-2 inline-flex min-h-9 items-center gap-2 whitespace-nowrap"
                      >
                        <Mail :size="14" aria-hidden="true" />
                        Draft reminder
                      </button>
                    </template>
                  </td>
                  <td data-label="Joined">
                    <NuxtTime
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                      :datetime="customer.createdAt"
                      date-style="medium"
                    />
                  </td>
                </tr>
              </TransitionGroup>
            </table>
            <p v-if="!data.customers.length" class="staff-list-empty">
              {{
                search ||
                trial ||
                signup ||
                stageFilter !== 'all' ||
                selectedFilter !== 'All' ||
                route.query.action
                  ? 'No customers match these filters.'
                  : 'No customers yet.'
              }}
            </p>
          </div>
          <nav
            v-if="data && (page > 1 || data.hasMore)"
            aria-label="Customer pages"
            class="ui-pagination mt-5"
          >
            <button
              class="ui-button ui-button--secondary"
              :disabled="page <= 1 || pending"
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
        </div>
      </div>
      <dialog
        ref="reminderDialog"
        aria-labelledby="reminder-title"
        class="portal-member-dialog m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-xl overflow-y-auto rounded-xl border border-casepacket-rule bg-casepacket-surface p-6 text-casepacket-heading shadow-xl backdrop:bg-black/50"
        @cancel="reminderSending && $event.preventDefault()"
      >
        <h2 id="reminder-title" class="text-xl font-semibold">Free trial reminder</h2>
        <div v-if="reminderNotice" class="mt-4 grid gap-4">
          <p role="status" class="portal-notice wrap-anywhere">{{ reminderNotice }}</p>
          <button
            ref="reminderDone"
            type="button"
            class="ui-button ui-button--primary justify-self-end"
            @click="reminderDialog?.close()"
          >
            Done
          </button>
        </div>
        <form v-else class="mt-4 grid gap-4" @submit.prevent="sendReminder">
          <p class="wrap-anywhere text-sm text-casepacket-muted">To {{ reminder?.email }}</p>
          <label class="grid gap-1 text-sm font-medium">
            Subject
            <input
              v-model="reminderSubject"
              class="portal-input"
              maxlength="160"
              required
              :disabled="reminderSending"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium">
            Message
            <textarea
              v-model="reminderMessage"
              class="portal-input min-h-48 resize-y"
              rows="8"
              maxlength="5000"
              required
              :disabled="reminderSending"
            />
          </label>
          <p v-if="reminderError" role="alert" class="portal-error">{{ reminderError }}</p>
          <div class="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              class="ui-button ui-button--secondary"
              :disabled="reminderSending"
              @click="reminderDialog?.close()"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="ui-button ui-button--primary"
              :disabled="reminderSending || !reminderSubject.trim() || !reminderMessage.trim()"
            >
              {{ reminderSending ? 'Sending…' : 'Send reminder' }}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.customer-directory {
  container: customers / inline-size;
}
.staff-toolbar {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: stretch;
  gap: 8px;
}
.staff-toolbar > .ui-button {
  grid-column: auto;
}
.staff-toolbar :deep(.casepacket-select) {
  min-width: 0;
  width: 100%;
  padding-inline: 10px;
}
.staff-toolbar :deep(.casepacket-select-value) {
  white-space: normal;
  text-align: start;
  line-height: 1.3;
}
@container customers (min-width: 560px) {
  .staff-toolbar {
    grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  }
}
@container customers (min-width: 800px) {
  .staff-toolbar {
    grid-template-columns: minmax(204px, 1.6fr) repeat(3, minmax(156px, 1fr)) auto;
    gap: 12px;
  }
  .staff-toolbar .ui-search {
    grid-column: auto;
  }
}
.trial-filters {
  display: flex;
  align-items: center;
  gap: 4px 16px;
  flex-wrap: wrap;
  margin-block: 12px;
  color: var(--text-muted);
  font-size: var(--type-13);
}
.trial-filters a {
  min-height: 28px;
  display: inline-flex;
  align-items: center;
}
.quick-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: var(--type-14);
  color: var(--text-muted);
  margin-bottom: 16px;
  border-bottom: 1px solid var(--border);
}
.quick-filters a,
.directory-list th button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
}
.quick-filters a {
  padding: 4px 8px;
  font-weight: 600;
  border-bottom: 2px solid transparent;
}
.quick-filters a[aria-current],
.quick-filters a:hover {
  color: var(--brand);
  border-color: currentColor;
}
.quick-filters span,
.directory-list td {
  font-variant-numeric: tabular-nums;
}
.note,
.quick-filters span {
  font-size: var(--type-13);
  color: var(--text-muted);
}
.quick-filters a[aria-current] span {
  color: inherit;
}
.directory-results {
  border-block: 1px solid var(--border);
}
.directory-list td:first-child div a:not(:hover, :focus-visible) {
  color: var(--text-muted);
  font-weight: 400;
}
.directory {
  container-type: inline-size;
}
.directory-list th button {
  cursor: pointer;
  text-align: start;
}
.directory-list th button:hover {
  color: var(--accent);
}
.mobile-order {
  display: none;
}
.directory-list td:first-child {
  width: 25%;
}
@container (max-width: 940px) {
  .mobile-order {
    font-size: var(--type-14);
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
  }
  /* Keep the sort selector still when the direction changes. */
  .mobile-order > button.ui-button {
    min-width: 8rem;
  }
  .directory-list,
  .directory-list tbody,
  .directory-list tr {
    display: block;
  }
  .directory-list thead {
    display: none;
  }
  .directory-list tr {
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }
  .directory-list tr:last-child {
    border-bottom: none;
  }
  .staff-table-wrap .directory-list td {
    display: block;
    block-size: auto;
    width: 100%;
    padding: 4px 10px;
    white-space: normal;
    border: 0;
  }
  .staff-table-wrap .directory-list td[data-label] {
    display: grid;
    grid-template-columns: 36% minmax(0, 1fr);
    gap: 4px;
  }
  .directory-list td[data-label]::before {
    content: attr(data-label);
    color: var(--text-muted);
  }
  .directory-list td[data-label] > * {
    grid-column: 2;
    justify-self: start;
  }
  .staff-table-wrap .directory-list td a {
    min-height: 32px;
  }
}

.directory-list td {
  vertical-align: top;
}
.directory-list td:last-child {
  min-width: 8rem;
}
@media (max-width: 639px) {
  .quick-filters {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 0 4px;
    margin-bottom: 12px;
  }
  .quick-filters a {
    min-height: 44px;
    overflow-wrap: anywhere;
    font-size: var(--type-13);
    padding-inline: 2px;
    justify-content: center;
    text-align: center;
  }
  .trial-filters {
    gap: 2px 12px;
  }
  .trial-filters a {
    min-height: 36px;
  }
  .mobile-order {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .mobile-order > label {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  .mobile-order button {
    padding-inline: 10px;
  }
}
@container customers (width < 340px) {
  .quick-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container customers (width > 940px) {
  .directory-list :is(th, td):is(:nth-child(4), :nth-child(5)) {
    text-align: end;
  }
  .directory-list th {
    padding-block: 0;
  }
}
.quick-filters span {
  font-weight: 650;
}
.quick-filters a[aria-current] {
  font-weight: 700;
}
.directory-list th[aria-sort] button {
  color: var(--brand);
}
</style>
