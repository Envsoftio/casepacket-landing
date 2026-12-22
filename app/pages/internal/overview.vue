<script setup lang="ts">
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Home', 'Oversee CasePacket customers and service health.')

const days = ref('7')
const { data, error, pending, refresh } = useDashboardFetch('/api/internal/overview', {
  query: { days },
})
const {
  data: desktop,
  error: desktopError,
  pending: desktopPending,
  refresh: refreshDesktop,
} = useDashboardFetch('/api/internal/desktop-client')
async function refreshDashboard() {
  await Promise.all([refresh(), refreshDesktop()])
}
</script>
<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Administration"
    inline-actions
  >
    <template v-if="data" #actions>
      <button
        class="ui-button ui-button--secondary"
        :disabled="pending || desktopPending"
        @click="refreshDashboard"
      >
        {{ pending || desktopPending ? 'Refreshing…' : 'Refresh dashboard' }}
      </button>
    </template>
    <div class="portal-content staff-page">
      <div v-if="error" class="portal-error" role="alert">
        {{ parseApiError(error).text }}
        <button class="ui-action-link ml-2" @click="refreshDashboard">Try again</button>
      </div>
      <template v-else-if="data">
        <div class="staff-overview-columns">
          <div class="staff-stack">
            <section aria-labelledby="attention" class="ui-card">
              <header class="flex flex-wrap items-center justify-between gap-3">
                <h2 class="font-heading text-xl font-semibold" id="attention">Needs attention</h2>
                <NuxtLink class="ui-action-link text-sm" to="/internal/customers?attention=1"
                  >See all<span class="sr-only"> customers who need attention</span></NuxtLink
                >
              </header>
              <p v-if="!data.usage.attention.length" class="mt-3 text-sm text-casepacket-muted">
                Nobody needs attention right now.
              </p>
              <ul v-else class="divide-y divide-casepacket-rule mt-3">
                <li
                  v-for="person in data.usage.attention"
                  :key="person.id"
                  class="staff-attention-row"
                >
                  <NuxtLink
                    class="ui-action-link wrap-anywhere min-h-10 sm:min-h-6"
                    :to="'/internal/customers/' + person.id"
                    >{{ person.name }}</NuxtLink
                  >
                  <span>{{ person.attention }}</span>
                  <span class="text-casepacket-muted"
                    >Last used
                    <NuxtTime
                      v-if="person.lastUsed"
                      :datetime="person.lastUsed"
                      date-style="medium"
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                    /><template v-else> · Not reported yet</template></span
                  >
                </li>
              </ul>
            </section>
            <section aria-labelledby="people" class="ui-card">
              <h2 id="people" class="font-heading text-xl font-semibold">People using the app</h2>
              <p class="text-sm text-casepacket-muted mt-1">
                Compared with the previous period. Days are in India time.
              </p>
              <dl class="staff-periods">
                <div v-for="period in data.usage.periods" :key="period.days">
                  <dt class="text-sm">
                    {{ period.days === 1 ? 'Today' : 'Last ' + period.days + ' days' }}
                  </dt>
                  <dd class="staff-period-value">{{ period.current }}</dd>
                  <dd
                    class="text-sm text-casepacket-muted"
                    :class="{ 'staff-growth': period.current > period.previous }"
                  >
                    {{
                      period.current === period.previous
                        ? 'No change'
                        : Math.abs(period.current - period.previous) +
                          (period.current > period.previous ? ' more' : ' fewer')
                    }}
                  </dd>
                </div>
              </dl>
            </section>
            <section class="ui-card" aria-labelledby="signup-funnel">
              <header class="flex flex-wrap justify-between gap-3 items-center">
                <h2 id="signup-funnel" class="font-heading text-xl font-semibold">
                  How far new customers get
                </h2>
                <CasePacketSelect
                  id="signup-period"
                  v-model="days"
                  aria-label="Sign-up period"
                  class="portal-input w-auto! normal-case!"
                  :options="[
                    { value: '7', label: 'Last 7 days' },
                    { value: '30', label: 'Last 30 days' },
                  ]"
                />
              </header>
              <p class="mt-2 text-sm text-casepacket-muted">
                Each step includes everyone who got that far or further. Choose a step to see who
                stopped there.
              </p>
              <PortalStaffSignupFunnel
                class="mt-4"
                :days="days"
                :steps="data.usage.funnel"
                :aria-busy="pending"
              />
            </section>
            <NuxtLink to="/internal/customers?trial=used" class="ui-action-link text-sm min-h-10"
              >Customers who used a trial</NuxtLink
            >
          </div>
          <div class="staff-stack">
            <section class="ui-card" aria-labelledby="support-queue">
              <header class="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 id="support-queue" class="font-heading text-base font-semibold">
                    Support waiting
                  </h2>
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
              <ul
                v-else
                class="mt-4 divide-y divide-casepacket-rule border-t border-casepacket-rule"
              >
                <li v-for="issue in data.issues" :key="issue.id" class="py-3 last:pb-0">
                  <NuxtLink
                    class="ui-data-link wrap-anywhere"
                    :to="`/internal/tickets/${issue.id}`"
                  >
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

            <section
              v-if="data.signupOverview.firmsToContact.length"
              class="ui-card"
              aria-labelledby="firms-to-contact"
            >
              <h2 id="firms-to-contact" class="font-heading text-base font-semibold">
                Firms to contact
              </h2>
              <p class="mt-2 text-sm text-casepacket-muted">
                Firms that signed up for more than 10 people and have no paid term yet.
              </p>
              <ul class="mt-4 divide-y divide-casepacket-rule">
                <li v-for="firm in data.signupOverview.firmsToContact" :key="firm.id" class="py-2">
                  <NuxtLink
                    :to="`/internal/organisations/${firm.id}`"
                    class="ui-data-link wrap-anywhere"
                  >
                    {{ firm.name }}
                  </NuxtLink>
                </li>
              </ul>
            </section>
            <section class="ui-card" aria-labelledby="system-health">
              <h2 id="system-health" class="font-heading text-base font-semibold">System health</h2>
              <dl class="mt-4 space-y-3 text-sm">
                <div class="flex items-baseline justify-between gap-3">
                  <dt>Database check</dt>
                  <dd class="font-semibold staff-growth">Passed</dd>
                </div>
                <div class="flex items-baseline justify-between gap-3">
                  <dt>Desktop sign-in registration</dt>
                  <dd class="text-right font-semibold">
                    <span v-if="desktopError">Check unavailable</span>
                    <span v-else-if="desktop?.clientId" class="staff-growth">Registered</span>
                    <span v-else-if="desktop">Unregistered</span>
                    <span v-else>Checking…</span>
                  </dd>
                </div>
                <div class="flex items-baseline justify-between gap-3">
                  <dt>Recorded API failures · 24 hours</dt>
                  <dd
                    class="font-semibold tabular-nums"
                    :class="{ 'text-casepacket-danger': data.failures.failures }"
                  >
                    {{ data.failures.failures }}
                  </dd>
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
        </div>
      </template>
      <p v-else-if="pending" role="status" class="mt-6 text-sm text-casepacket-muted">
        Loading dashboard…
      </p>
    </div>
  </NuxtLayout>
</template>
