<script setup lang="ts">
import { ArrowLeft, ArrowRight, CircleCheck, CircleMinus, ContactRound } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
import { signupTeamSizeLabel, signupTypeLabel, type CustomerSignup } from '~/utils/customer-signup'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo(
  'Customer details',
  'Review customer account and membership details in the staff workspace.',
)

type Detail = {
  customer: CustomerSignup & {
    id: string
    name: string
    email: string
    emailVerified: boolean
    createdAt: number
  }
  trials: {
    accountId: string
    accountName: string
    startedAt: number
    expiresAt: number
    status: 'active' | 'expired'
  }[]
  memberships: {
    accountId: string
    accountName: string
    accountType: string
    role: string
    joinedAt: number
  }[]
}
const route = useRoute()
const userId = computed(() => String(route.params.userId))
const { data, error, refresh, pending } = useDashboardFetch<Detail>(
  () => `/api/internal/customers/${encodeURIComponent(userId.value)}`,
  { watch: [userId] },
)

const accounts = computed(() => {
  if (!data.value) return []
  const trialsByAccount = new Map(data.value.trials.map((trial) => [trial.accountId, trial]))
  return data.value.memberships.map((membership) => ({
    ...membership,
    trial: trialsByAccount.get(membership.accountId),
  }))
})
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    :title="data?.customer.name || (error ? 'Customer unavailable' : 'Customer details')"
  >
    <div class="portal-content customer-record">
      <NuxtLink
        to="/internal/customers"
        class="portal-link inline-flex min-h-10 items-center gap-2 text-sm"
      >
        <ArrowLeft :size="16" aria-hidden="true" />
        All customers
      </NuxtLink>

      <div v-if="data" class="mt-4 grid gap-6">
        <section
          class="record-panel bg-casepacket-tint p-4 sm:p-6"
          aria-labelledby="customer-profile"
        >
          <div class="flex items-center gap-3">
            <span
              class="grid size-10 shrink-0 place-items-center rounded-lg bg-casepacket-surface text-casepacket-heading"
            >
              <ContactRound :size="20" aria-hidden="true" />
            </span>
            <h2 id="customer-profile" class="text-lg font-semibold">Customer profile</h2>
          </div>
          <dl
            class="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-casepacket-rule pt-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
          >
            <div class="col-span-2 min-w-0 md:col-span-1">
              <dt class="record-label">Email</dt>
              <dd class="mt-1 break-all font-medium">{{ data.customer.email }}</dd>
            </div>
            <div>
              <dt class="record-label">Email status</dt>
              <dd class="mt-1">
                <span
                  class="record-status"
                  :class="{ 'record-status-positive': data.customer.emailVerified }"
                >
                  <CircleCheck v-if="data.customer.emailVerified" :size="14" aria-hidden="true" />
                  <CircleMinus v-else :size="14" aria-hidden="true" />
                  {{ data.customer.emailVerified ? 'Verified' : 'Unverified' }}
                </span>
              </dd>
            </div>
            <div>
              <dt class="record-label">Registered</dt>
              <dd class="mt-1 font-medium">
                <NuxtTime :datetime="data.customer.createdAt" date-style="medium" />
              </dd>
            </div>
            <div>
              <dt class="record-label">Signed up as</dt>
              <dd class="mt-1 font-medium">{{ signupTypeLabel[data.customer.signupType] }}</dd>
            </div>
            <div>
              <dt class="record-label">Team size</dt>
              <dd class="mt-1 font-medium">{{ signupTeamSizeLabel(data.customer.teamSize) }}</dd>
            </div>
            <div>
              <dt class="record-label">Mobile</dt>
              <dd class="mt-1 font-medium">{{ data.customer.mobile || '—' }}</dd>
            </div>
          </dl>
        </section>

        <section class="record-panel bg-casepacket-surface" aria-labelledby="account-memberships">
          <h2 id="account-memberships" class="px-4 py-4 text-lg font-semibold sm:px-6">
            Account memberships <span class="record-count">{{ data.memberships.length }}</span>
          </h2>
          <div
            v-if="data.memberships.length"
            class="record-table-region"
            role="region"
            aria-labelledby="account-memberships"
            tabindex="0"
          >
            <table class="w-full text-left text-sm" aria-labelledby="account-memberships">
              <thead class="bg-casepacket-tint">
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Type</th>
                  <th scope="col">Role</th>
                  <th scope="col">Joined</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="membership in data.memberships" :key="membership.accountId">
                  <th scope="row">
                    <a
                      :href="`#account-${membership.accountId}`"
                      class="portal-link inline-flex items-center gap-2 font-semibold"
                    >
                      <span class="wrap-anywhere">{{ membership.accountName }}</span>
                      <ArrowRight :size="14" class="shrink-0" aria-hidden="true" />
                    </a>
                  </th>
                  <td class="capitalize">{{ membership.accountType }}</td>
                  <td class="capitalize">{{ membership.role.replaceAll('_', ' ') }}</td>
                  <td class="whitespace-nowrap">
                    <NuxtTime :datetime="membership.joinedAt" date-style="medium" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="record-empty">This customer has no account memberships.</p>
        </section>

        <section
          id="trial-history"
          class="record-panel record-anchor bg-casepacket-surface"
          aria-labelledby="trial-history-heading"
          tabindex="-1"
        >
          <h2 id="trial-history-heading" class="px-4 py-4 text-lg font-semibold sm:px-6">
            Free trial history <span class="record-count">{{ data.trials.length }}</span>
          </h2>
          <div
            v-if="data.trials.length"
            class="record-table-region"
            role="region"
            aria-labelledby="trial-history-heading"
            tabindex="0"
          >
            <table class="w-full text-left text-sm" aria-labelledby="trial-history-heading">
              <thead class="bg-casepacket-tint">
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Status</th>
                  <th scope="col">Started</th>
                  <th scope="col">Expires</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="trial in data.trials" :key="trial.accountId">
                  <th scope="row" class="wrap-anywhere font-semibold">{{ trial.accountName }}</th>
                  <td>
                    <span
                      class="record-status"
                      :class="{ 'record-status-positive': trial.status === 'active' }"
                    >
                      {{ trial.status === 'active' ? 'Active' : 'Expired' }}
                    </span>
                  </td>
                  <td class="whitespace-nowrap">
                    <NuxtTime :datetime="trial.startedAt" date-style="medium" time-style="short" />
                  </td>
                  <td class="whitespace-nowrap">
                    <NuxtTime :datetime="trial.expiresAt" date-style="medium" time-style="short" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="record-empty">This customer has never started a free trial.</p>
        </section>

        <section
          v-for="membership in accounts"
          :id="`account-${membership.accountId}`"
          :key="membership.accountId"
          :aria-labelledby="`account-heading-${membership.accountId}`"
          tabindex="-1"
          class="record-panel record-anchor record-account min-w-0 bg-casepacket-surface p-4 sm:p-6"
        >
          <p class="record-label capitalize">{{ membership.accountType }} account</p>
          <h2
            :id="`account-heading-${membership.accountId}`"
            class="mt-1 wrap-anywhere text-lg font-semibold"
          >
            {{ membership.accountName }}
          </h2>
          <template v-if="membership.accountType === 'personal'">
            <div
              class="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-casepacket-rule py-3 text-sm"
            >
              <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span class="font-medium">Free trial</span>
                <span
                  class="record-status"
                  :class="{ 'record-status-positive': membership.trial?.status === 'active' }"
                >
                  {{
                    membership.trial
                      ? membership.trial.status === 'active'
                        ? 'Active'
                        : 'Expired'
                      : 'No trial recorded'
                  }}
                </span>
                <span v-if="membership.trial" class="text-casepacket-muted">
                  {{ membership.trial.status === 'active' ? 'Expires' : 'Expired' }}
                  <NuxtTime
                    :datetime="membership.trial.expiresAt"
                    date-style="medium"
                    time-style="short"
                  />
                </span>
              </div>
              <a href="#trial-history" class="portal-link inline-flex min-h-8 items-center gap-2">
                View free trial history
                <ArrowRight :size="14" aria-hidden="true" />
              </a>
            </div>
            <div class="personal-account-tools mt-4">
              <StaffLicenceTerms :account-id="membership.accountId" personal embedded />
              <ComputersPanel :account-id="membership.accountId" staff embedded />
            </div>
          </template>
          <StaffLicenceTerms v-else class="record-licence" :account-id="membership.accountId" />
        </section>
      </div>
      <div v-else-if="error" class="record-panel mt-4 bg-casepacket-surface p-6">
        <p role="alert" class="portal-error">{{ parseApiError(error).text }}</p>
        <button type="button" class="portal-button mt-4" :disabled="pending" @click="refresh()">
          {{ pending ? 'Retrying…' : 'Try again' }}
        </button>
      </div>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.customer-record {
  padding-top: 16px;
}

.record-panel {
  min-width: 0;
  border: 1px solid var(--rule-soft);
  border-radius: 12px;
}

.record-label,
.record-count,
.record-empty {
  color: var(--body-text);
  font-size: 0.875rem;
  line-height: 1.25rem;
}

.record-count,
.record-status {
  border-radius: 999px;
  background: var(--chip);
  color: var(--heading);
  font-weight: 600;
}

.record-count {
  margin-inline-start: 4px;
  padding: 2px 8px;
}

.record-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  font-size: 0.75rem;
  line-height: 1rem;
}

.record-status-positive {
  background: var(--positive-bg);
  color: var(--positive);
}

.record-table-region {
  overflow-x: auto;
  border-radius: 0 0 11px 11px;
}

.record-table-region:focus-visible {
  outline-offset: -2px;
}

.record-table-region :is(th, td) {
  border-top: 1px solid var(--rule-soft);
  padding: 12px 16px;
}

.record-table-region tbody th {
  min-width: 130px;
  font-size: inherit;
  letter-spacing: normal;
  text-transform: none;
}

.record-empty {
  border-top: 1px solid var(--rule-soft);
  padding: 16px;
}

.record-anchor {
  scroll-margin-top: 112px;
}

.record-account {
  container-type: inline-size;
}

.record-anchor:target {
  border-color: var(--accent);
}

.personal-account-tools {
  display: grid;
  gap: 16px;
  align-items: start;
}

@container (min-width: 760px) {
  .personal-account-tools {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.record-licence {
  margin-top: 16px;
  border: 0;
  border-top: 1px solid var(--rule-soft);
  padding: 16px 0 0;
}

@media (min-width: 640px) {
  .record-table-region :is(th, td),
  .record-empty {
    padding-inline: 24px;
  }
}
</style>
