<script setup lang="ts">
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChartNoAxesColumn,
  ChevronRight,
  CircleCheck,
  Funnel,
  Inbox,
  ListChecks,
  RefreshCw,
  UsersRound,
} from '@lucide/vue'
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
    <template v-if="data || !error" #actions>
      <button
        class="ui-button ui-button--secondary staff-refresh"
        aria-label="Refresh dashboard"
        title="Refresh dashboard"
        :disabled="!data || pending || desktopPending"
        :aria-busy="pending || desktopPending"
        @click="refreshDashboard"
      >
        <RefreshCw :size="16" aria-hidden="true" />
        <PortalPendingLabel
          :pending="pending || desktopPending"
          label="Refresh"
          busy-label="Refreshing…"
        />
      </button>
    </template>
    <div class="portal-content staff-page staff-home">
      <div v-if="error" class="portal-error" role="alert">
        {{ parseApiError(error).text }}
        <button class="ui-action-link ml-2" @click="refreshDashboard">Try again</button>
      </div>
      <template v-else-if="data">
        <div class="staff-overview-columns">
          <div class="staff-stack">
            <section aria-labelledby="attention" class="staff-section">
              <header>
                <h2 id="attention"><ListChecks :size="20" aria-hidden="true" /> Needs attention</h2>
                <NuxtLink class="ui-action-link" to="/internal/customers?attention=1"
                  >View all<span class="sr-only"> customers who need attention</span
                  ><ArrowRight :size="15" aria-hidden="true"
                /></NuxtLink>
              </header>
              <p v-if="!data.usage.attention.length" class="staff-queue-empty">
                <CircleCheck :size="17" aria-hidden="true" />
                Nobody needs attention right now.
              </p>
              <ul
                v-else
                class="mt-3 divide-y divide-casepacket-rule border-t border-casepacket-rule"
              >
                <li v-for="person in data.usage.attention" :key="person.id">
                  <NuxtLink class="staff-attention-row" :to="'/internal/customers/' + person.id">
                    <span class="staff-customer">
                      <span class="wrap-anywhere font-semibold">{{ person.name }}</span>
                      <span>
                        <template v-if="person.lastUsed"
                          >Last used
                          <NuxtTime
                            :datetime="person.lastUsed"
                            date-style="medium"
                            time-zone="Asia/Kolkata"
                            locale="en-IN"
                        /></template>
                        <template v-else>Last use not reported</template>
                      </span>
                    </span>
                    <span class="staff-reason">{{ person.attention }}</span>
                    <ChevronRight :size="16" aria-hidden="true" />
                  </NuxtLink>
                </li>
              </ul>
            </section>
            <section aria-labelledby="people" class="staff-section">
              <h2 id="people"><UsersRound :size="20" aria-hidden="true" /> People using the app</h2>
              <p class="text-sm text-casepacket-muted mt-1">
                Compared with the previous period. Days are in India time.
              </p>

              <table class="staff-periods" aria-labelledby="people">
                <thead>
                  <tr>
                    <th scope="col">Period</th>
                    <th scope="col">Users</th>
                    <th scope="col">Previous</th>
                    <th scope="col">Change</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="period in data.usage.periods" :key="period.days">
                    <th scope="row">
                      {{ period.days === 1 ? 'Today' : 'Last ' + period.days + ' days' }}
                    </th>
                    <td>
                      <strong>{{ period.current }}</strong>
                    </td>
                    <td>{{ period.previous }}</td>
                    <td :class="{ 'staff-growth': period.current > period.previous }">
                      <template v-if="period.current === period.previous">No change</template>
                      <span v-else class="staff-change">
                        <ArrowUpRight
                          v-if="period.current > period.previous"
                          :size="16"
                          aria-hidden="true"
                        />
                        <ArrowDownRight v-else :size="16" aria-hidden="true" />
                        {{ Math.abs(period.current - period.previous) }}
                        {{ period.current > period.previous ? 'more' : 'fewer' }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
            <section class="staff-section" aria-labelledby="signup-funnel">
              <header>
                <h2 id="signup-funnel">
                  <Funnel :size="20" aria-hidden="true" />
                  Sign-up progress
                </h2>
                <CasePacketSelect
                  id="signup-period"
                  v-model="days"
                  aria-label="Sign-up period"
                  class="portal-input w-auto! min-w-34! normal-case!"
                  :options="[
                    { value: '7', label: 'Last 7 days' },
                    { value: '30', label: 'Last 30 days' },
                  ]"
                />
              </header>
              <p class="mt-2 text-sm text-casepacket-muted">
                Each row counts people who signed up in this period and recorded that action. People
                can skip steps. Missing activity reports leave gaps. Select a row to see the people
                counted.
              </p>
              <PortalStaffSignupFunnel
                class="mt-4"
                :days="days"
                :steps="data.usage.funnel"
                :aria-busy="pending"
              />
            </section>
            <section class="staff-section" aria-labelledby="signup-origins">
              <h2 id="signup-origins">
                <ChartNoAxesColumn :size="20" aria-hidden="true" />
                Where verified sign-ups came from
              </h2>
              <p class="mt-2 text-sm text-casepacket-muted">
                Last {{ days }} days. Trials and payments count the original workspace once, even if
                a colleague took the action. Invited members are excluded.
              </p>
              <NuxtLink
                :to="{ path: '/internal/analytics', query: { days } }"
                class="ui-action-link mt-2 min-h-10 text-sm"
                >Open business analytics <ArrowRight :size="15" aria-hidden="true"
              /></NuxtLink>
              <p v-if="!data.signupOverview.origins.length" class="mt-3 text-sm">
                No verified sign-ups in this period.
              </p>
              <details v-else class="mt-3">
                <summary class="cursor-pointer py-2 text-sm font-semibold">
                  View sources and trial buttons
                </summary>
                <table class="mt-3 w-full text-right text-sm tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col" class="text-left">Source</th>
                      <th scope="col">Verified</th>
                      <th scope="col">Trials</th>
                      <th scope="col">Paid</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-casepacket-rule">
                    <tr
                      v-for="row in data.signupOverview.origins"
                      :key="[row.source, row.entry, row.cta].join(':')"
                    >
                      <th scope="row" class="py-2 text-left font-medium wrap-anywhere">
                        {{ row.source }}
                        <span class="block text-xs font-normal text-casepacket-muted"
                          >{{ row.entry }} · {{ row.cta.replaceAll('_', ' ') }}</span
                        >
                      </th>
                      <td>{{ row.verified }}</td>
                      <td>{{ row.activated }}</td>
                      <td>{{ row.paid }}</td>
                    </tr>
                  </tbody>
                </table>
              </details>
            </section>
            <NuxtLink
              to="/internal/customers?trial=used"
              class="ui-action-link text-sm min-h-10 justify-self-start"
              >Customers who used a trial <ArrowRight :size="15" aria-hidden="true"
            /></NuxtLink>
          </div>
          <div class="staff-stack staff-overview-side">
            <section class="staff-section" aria-labelledby="support-queue">
              <header>
                <h2 id="support-queue"><Inbox :size="20" aria-hidden="true" /> Support queue</h2>
                <NuxtLink class="ui-action-link" to="/internal/tickets">
                  View tickets <ArrowRight :size="15" aria-hidden="true" />
                </NuxtLink>
              </header>
              <p v-if="data.counts.needsSupport" class="mt-1 text-sm text-casepacket-muted">
                {{ data.counts.needsSupport }} awaiting a response or open
              </p>
              <p v-if="!data.issues.length && !data.counts.needsSupport" class="staff-queue-empty">
                <CircleCheck :size="17" aria-hidden="true" />
                No tickets need a response.
              </p>
              <ul
                v-else-if="data.issues.length"
                class="mt-3 divide-y divide-casepacket-rule border-t border-casepacket-rule"
              >
                <li v-for="issue in data.issues" :key="issue.id">
                  <NuxtLink class="staff-ticket" :to="`/internal/tickets/${issue.id}`">
                    <span class="ui-data-link">{{ issue.subject }}</span>
                    <span>{{ issue.customerName }} · {{ issue.accountName }}</span>
                    <span class="flex flex-wrap justify-between gap-x-2">
                      <span class="first-letter:uppercase">{{ issue.category }}</span>
                      <NuxtTime
                        time-zone="Asia/Kolkata"
                        locale="en-IN"
                        :datetime="issue.updatedAt"
                        date-style="medium"
                      />
                    </span>
                  </NuxtLink>
                </li>
              </ul>
            </section>

            <section
              v-if="data.signupOverview.firmsToContact.length"
              class="staff-section"
              aria-labelledby="firms-to-contact"
            >
              <h2 id="firms-to-contact">
                <Building2 :size="20" aria-hidden="true" />
                Firms to contact
              </h2>
              <p class="mt-2 text-sm text-casepacket-muted">
                Firms that signed up for more than 10 people and have no paid term yet.
              </p>
              <ul class="mt-2 divide-y divide-casepacket-rule">
                <li v-for="firm in data.signupOverview.firmsToContact" :key="firm.id">
                  <NuxtLink
                    :to="`/internal/organisations/${firm.id}`"
                    class="ui-data-link flex items-center justify-between gap-2 min-h-11 wrap-anywhere"
                  >
                    {{ firm.name }}
                    <ChevronRight
                      :size="16"
                      class="shrink-0 text-casepacket-accent"
                      aria-hidden="true"
                    />
                  </NuxtLink>
                </li>
              </ul>
            </section>
            <section class="staff-section" aria-labelledby="system-health">
              <h2 id="system-health"><Activity :size="20" aria-hidden="true" /> System health</h2>
              <dl class="staff-health">
                <div class="flex items-baseline justify-between gap-3">
                  <dt>Database check</dt>
                  <dd class="font-semibold staff-growth">
                    <CircleCheck :size="15" aria-hidden="true" /> Passed
                  </dd>
                </div>
                <div class="flex items-baseline justify-between gap-3">
                  <dt>Desktop sign-in registration</dt>
                  <dd class="text-right font-semibold">
                    <span v-if="desktopError">Check unavailable</span>
                    <span v-else-if="desktop?.clientId" class="staff-growth"
                      ><CircleCheck :size="15" aria-hidden="true" /> Registered</span
                    >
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
