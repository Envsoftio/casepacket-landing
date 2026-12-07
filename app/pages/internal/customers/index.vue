<script setup lang="ts">
import { Mail } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
import { signupTeamSizeLabel, signupTypeLabel, type CustomerSignup } from '~/utils/customer-signup'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Customers', 'Find customer accounts in the staff workspace.')

type Customer = CustomerSignup & {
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
const { data, error, pending, refresh } = useDashboardFetch<{
  customers: Customer[]
  trialSummary: { total: number; active: number; endingSoon: number }
  page: number
  hasMore: boolean
}>('/api/internal/customers', {
  query: { search, trial, signup, page },
  watch: [search, trial, signup, page],
})

function submitSearch() {
  navigateTo({
    path: '/internal/customers',
    query: {
      search: searchInput.value.trim() || undefined,
      trial: trialFilter.value === 'all' ? undefined : trialFilter.value,
      signup: signupFilter.value === 'all' ? undefined : signupFilter.value,
    },
  })
}
function emailHref(email: string) {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}`
}
const reminderDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
  timeZoneName: 'short',
})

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
    `Your CasePacket free trial ends on ${reminderDate.format(expiresAt)}.`,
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
    reminderNotice.value = `Reminder sent to ${draft.email}.`
    await nextTick()
    reminderDone.value?.focus()
  } catch (cause) {
    reminderError.value = `Could not confirm the reminder was sent. ${parseApiError(cause).text}`
  } finally {
    reminderSending.value = false
  }
}

function goToPage(nextPage: number) {
  navigateTo({
    path: '/internal/customers',
    query: {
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
    description="Find customers and follow up before their free trials end."
  >
    <div class="portal-content">
      <section v-if="data" class="mb-6" aria-labelledby="trial-overview">
        <h2 id="trial-overview" class="mb-3 text-lg font-semibold">
          Free trials across all customers
        </h2>
        <div class="grid gap-3 sm:grid-cols-3">
          <NuxtLink
            v-for="metric in [
              {
                label: 'Ending in the next 7 days',
                count: data.trialSummary.endingSoon,
                filter: 'ending-soon',
              },
              { label: 'Active trials', count: data.trialSummary.active, filter: 'active' },
              { label: 'Total trials started', count: data.trialSummary.total, filter: 'used' },
            ]"
            :key="metric.filter"
            :to="{ path: '/internal/customers', query: { trial: metric.filter } }"
            :class="
              trial === metric.filter
                ? 'border-casepacket-accent bg-casepacket-tint'
                : 'border-casepacket-rule bg-casepacket-surface'
            "
            class="flex flex-col gap-1 rounded-xl border p-4 hover:bg-casepacket-tint"
          >
            <span class="text-sm text-casepacket-muted">{{ metric.label }}</span>
            <span class="text-2xl font-semibold tabular-nums">{{ metric.count }}</span>
          </NuxtLink>
        </div>
      </section>
      <form
        class="grid max-w-4xl grid-cols-[minmax(0,1fr)_auto] gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_12rem_auto]"
        @submit.prevent="submitSearch"
      >
        <label class="sr-only" for="customer-search">Search by name or email</label>
        <CasePacketField
          ><input
            id="customer-search"
            v-model="searchInput"
            class="portal-input col-span-2 min-w-0 sm:col-span-1"
            type="search"
            maxlength="100"
            placeholder="Search name or email"
            autocomplete="off"
        /></CasePacketField>
        <label class="sr-only" for="customer-trial">Free trial usage</label>
        <CasePacketSelect
          id="customer-trial"
          v-model="trialFilter"
          class="portal-input min-w-0 normal-case!"
          :options="[
            { value: 'all', label: 'All customers' },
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
        <button class="portal-button" type="submit">Search</button>
      </form>

      <div v-if="error" role="alert" class="mt-8">
        <p class="portal-error">{{ parseApiError(error).text }}</p>
        <button class="portal-button-secondary mt-3" @click="refresh()">Try again</button>
      </div>
      <div v-else class="mt-8">
        <p v-if="pending && !data" role="status" class="text-sm text-casepacket-muted">
          Loading customers…
        </p>
        <div v-else-if="data" class="overflow-x-auto border-y border-casepacket-rule">
          <table class="w-full text-left text-sm">
            <thead class="bg-casepacket-tint">
              <tr>
                <th scope="col" class="p-3">Customer</th>
                <th scope="col" class="p-3">Email</th>
                <th scope="col" class="p-3">Signed up as</th>
                <th scope="col" class="p-3">Team size</th>
                <th scope="col" class="p-3">Mobile</th>
                <th scope="col" class="p-3">Accounts</th>
                <th scope="col" class="p-3">Free trial</th>
                <th scope="col" class="p-3">Joined</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="customer in data.customers"
                :key="customer.id"
                class="border-t border-casepacket-rule"
              >
                <td class="p-3 font-semibold">
                  <NuxtLink class="portal-link" :to="`/internal/customers/${customer.id}`">{{
                    customer.name
                  }}</NuxtLink>
                </td>
                <td class="p-3">
                  <a :href="emailHref(customer.email)" class="portal-link wrap-anywhere">
                    {{ customer.email }}
                  </a>
                  <span v-if="!customer.emailVerified" class="block text-xs text-casepacket-muted">
                    Unverified
                  </span>
                </td>
                <td class="p-3">{{ signupTypeLabel[customer.signupType] }}</td>
                <td class="p-3 whitespace-nowrap">{{ signupTeamSizeLabel(customer.teamSize) }}</td>
                <td class="p-3 whitespace-nowrap">{{ customer.mobile || '—' }}</td>
                <td class="p-3 tabular-nums">{{ customer.accountCount }}</td>
                <td class="p-3">
                  <span
                    class="inline-flex rounded-full px-2 py-1 text-xs font-semibold"
                    :class="
                      customer.trialStatus === 'active'
                        ? 'bg-[var(--positive-bg)] text-[var(--positive)]'
                        : 'bg-casepacket-chip'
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
                    class="mt-1 whitespace-nowrap text-xs text-casepacket-muted"
                  >
                    {{
                      customer.activeTrialCount > 1
                        ? 'Next expiry'
                        : customer.trialStatus === 'active'
                          ? 'Ends'
                          : 'Ended'
                    }}
                    <NuxtTime
                      :datetime="customer.trialExpiresAt"
                      date-style="medium"
                      time-style="short"
                    />
                  </p>
                  <button
                    v-if="customer.trialEndingSoon && customer.trialExpiresAt !== null"
                    type="button"
                    @click="draftReminder(customer, customer.trialExpiresAt)"
                    :aria-label="`Draft trial reminder for ${customer.name || customer.email}`"
                    class="portal-button-secondary mt-2 inline-flex min-h-9 items-center gap-2 whitespace-nowrap"
                  >
                    <Mail :size="14" aria-hidden="true" />
                    Draft reminder
                  </button>
                </td>
                <td class="p-3"><NuxtTime :datetime="customer.createdAt" date-style="short" /></td>
              </tr>
            </tbody>
          </table>
          <p v-if="!data.customers.length" class="p-5 text-sm text-casepacket-muted">
            {{
              search || trial || signup ? 'No customers match these filters.' : 'No customers yet.'
            }}
          </p>
        </div>
        <nav
          v-if="data && (page > 1 || data.hasMore)"
          aria-label="Customer pages"
          class="mt-5 flex items-center gap-4 text-sm"
        >
          <button
            class="portal-button-secondary"
            :disabled="page <= 1 || pending"
            @click="goToPage(page - 1)"
          >
            Previous
          </button>
          <span>Page {{ page }}</span>
          <button
            class="portal-button-secondary"
            :disabled="!data.hasMore || pending"
            @click="goToPage(page + 1)"
          >
            Next
          </button>
        </nav>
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
            class="portal-button justify-self-end"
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
              class="portal-button-secondary"
              :disabled="reminderSending"
              @click="reminderDialog?.close()"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="portal-button"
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
