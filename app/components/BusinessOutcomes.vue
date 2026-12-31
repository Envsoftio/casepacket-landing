<script setup lang="ts">
import { CalendarDays, ChartColumn, CreditCard, ListChecks, Monitor, UsersRound } from '@lucide/vue'
import { licencePrice } from '~/utils/licence-price'
import { formatDateTime } from '~/utils/format-date'
import type { businessAnalytics } from '~~/server/utils/business-analytics'
type Report = Awaited<ReturnType<typeof businessAnalytics>>
const props = defineProps<{ report: Report; section: string }>()
const revenue = computed(() =>
  props.report.plans.reduce(
    (sum, p) => ({
      amount: sum.amount + p.amount,
      orders: sum.orders + p.orders,
      initial: sum.initial + p.initial,
      initialAmount: sum.initialAmount + p.initialAmount,
    }),
    { amount: 0, orders: 0, initial: 0, initialAmount: 0 },
  ),
)
const queues = computed(() => {
  const groups = new Map<string, Report['health']>()
  for (const item of props.report.health) {
    if (!groups.has(item.reason)) groups.set(item.reason, [])
    groups.get(item.reason)!.push(item)
  }
  return [...groups].map(([reason, items]) => ({ reason, items, total: items[0]!.total }))
})
const platform = ref('')
const version = ref('')
const platforms: Record<string, string> = {
  'macos-arm64': 'Mac (Apple silicon)',
  'macos-x64': 'Mac (Intel)',
  'linux-x64': 'Linux',
  'windows-x64': 'Windows',
  unknown: 'Unknown',
}
const activeDevices = computed(() =>
  props.report.versions.filter(
    (v) =>
      (!platform.value || v.platform === platform.value) &&
      (!version.value || v.version === version.value),
  ),
)
</script>
<template>
  <div v-if="section === 'Revenue'" class="business-report">
    <div>
      <h2><CreditCard :size="20" aria-hidden="true" /> Licence payments</h2>
      <p v-if="report.checkoutMode === 'test'">
        <strong>Test checkout.</strong> Test payments do not represent live revenue.
      </p>
      <p v-else>
        Confirmed licence purchases in this workspace report. Excludes credit packs and pass
        changes.
      </p>
    </div>
    <dl class="summary">
      <div>
        <dt>Gross payments</dt>
        <dd>{{ licencePrice(revenue.amount) }}</dd>
      </div>
      <div>
        <dt>Paying workspaces</dt>
        <dd>{{ report.paying }}</dd>
      </div>
      <div>
        <dt>Per paying workspace</dt>
        <dd>
          {{ report.paying ? licencePrice(Math.round(revenue.amount / report.paying)) : '—' }}
        </dd>
      </div>
      <div>
        <dt>Repeat purchases</dt>
        <dd>{{ revenue.orders - revenue.initial }}</dd>
      </div>
    </dl>
    <p v-if="!report.plans.length">No confirmed purchases in this period.</p>
    <template v-else>
      <div>
        <h3><ChartColumn :size="20" aria-hidden="true" /> First and repeat payments</h3>
        <p>
          {{ revenue.initial }} first purchases worth {{ licencePrice(revenue.initialAmount) }} and
          {{ revenue.orders - revenue.initial }} repeat purchases worth
          {{ licencePrice(revenue.amount - revenue.initialAmount) }}.
        </p>
      </div>
      <div class="ui-table-scroll" tabindex="0">
        <table class="ui-table" aria-label="Licence payments by plan">
          <thead>
            <tr>
              <th>Plan</th>
              <th>First</th>
              <th>Repeat</th>
              <th>Orders</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in report.plans" :key="p.name">
              <th scope="row">{{ p.name }}</th>
              <td>{{ p.initial }}</td>
              <td>{{ p.orders - p.initial }}</td>
              <td>{{ p.orders }}</td>
              <td>{{ licencePrice(p.amount) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <AiDailyChart
        india
        compact
        title="Daily payments"
        description="Confirmed orders by payment date in India."
        :days="report.calendar"
        :series="[
          { label: 'Orders', values: report.calendar.map((d) => d.orders) },
          { label: 'INR', values: report.calendar.map((d) => d.amount / 100) },
        ]"
      />
    </template>
    <p>
      Includes all signup dates. Totals reflect discounts before any refunds or fees. Repeat
      purchases include renewals and returning customers. Staff grants and pending orders are
      excluded.
    </p>
    <p v-if="report.estimated">
      {{ report.estimated }} older payments use the order date because the capture date is
      unavailable.
    </p>
  </div>
  <div v-else-if="section === 'Retention'" class="business-report">
    <div>
      <h2><CalendarDays :size="20" aria-hidden="true" /> Return after trial activation</h2>
      <p>
        Of workspaces that started a trial in this period, how many opened or used the app on each
        day?
      </p>
    </div>
    <div class="ui-table-scroll" tabindex="0">
      <table class="ui-table" aria-label="Trial workspace retention">
        <thead>
          <tr>
            <th>Since activation</th>
            <th>Eligible</th>
            <th>Returned</th>
            <th>Retention</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in report.retention" :key="item.day">
            <th scope="row">Day {{ item.day }}</th>
            <td>{{ item.eligible }}</td>
            <td>{{ item.eligible ? item.returned : '—' }}</td>
            <td>
              {{ businessRate(item.returned, item.eligible) }}
              <span v-if="item.eligible" aria-hidden="true" class="bar mt-1"
                ><span :style="{ width: (100 * item.returned) / item.eligible + '%' }"
              /></span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>
      Only completed days in India count. A dash means no trial has reached that day in this group.
      Choose 90 days for day 30. Missing or deleted desktop reports can lower observed returns.
    </p>
    <AiDailyChart
      india
      compact
      title="Daily active workspaces"
      description="All workspaces reporting an app start or foreground use, counted once per day across devices."
      :days="report.calendar"
      :series="[{ label: 'Active workspaces', values: report.calendar.map((d) => d.active) }]"
      ><template #controls
        ><NuxtLink class="ui-action-link" to="/internal/ai-analytics"
          >View app usage</NuxtLink
        ></template
      ></AiDailyChart
    >
    <section v-if="report.versions.length">
      <h3><Monitor :size="20" aria-hidden="true" /> Active desktop installations</h3>
      <p>
        Grouped by the latest reported operating system and app version. A workspace can appear in
        multiple groups.
      </p>
      <div class="my-3 flex flex-wrap gap-3">
        <label class="grid gap-1"
          >Operating system<select v-model="platform" class="portal-input">
            <option value="">All systems</option>
            <option
              v-for="os in new Set(report.versions.map((v) => v.platform))"
              :key="os"
              :value="os"
            >
              {{ platforms[os] }}
            </option>
          </select></label
        >
        <label class="grid gap-1"
          >App version<select v-model="version" class="portal-input">
            <option value="">All versions</option>
            <option
              v-for="ver in new Set(report.versions.map((v) => v.version))"
              :key="ver"
              :value="ver"
            >
              {{ ver }}
            </option>
          </select></label
        >
      </div>
      <p v-if="!activeDevices.length">No installations match these filters.</p>
      <div v-else class="ui-table-scroll" tabindex="0">
        <table class="ui-table" aria-label="Active installations by system and version">
          <thead>
            <tr>
              <th>System</th>
              <th>Version</th>
              <th>Installations</th>
              <th>Workspaces</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in activeDevices" :key="item.platform + item.version">
              <th scope="row">{{ platforms[item.platform] }}</th>
              <td>{{ item.version }}</td>
              <td>{{ item.devices }}</td>
              <td>{{ item.workspaces }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
  <div v-else class="business-report">
    <div>
      <h2><ListChecks :size="20" aria-hidden="true" /> Trial and licence follow-up</h2>
      <p>Upcoming deadlines are current. Ended access covers the last {{ report.days }} days.</p>
    </div>
    <p v-if="!queues.length">No matching trials or paid access deadlines need review.</p>
    <div v-else class="divide-y divide-casepacket-rule border-y border-casepacket-rule">
      <details v-for="q in queues" :key="q.reason" class="py-3">
        <summary class="cursor-pointer font-semibold">{{ q.reason }} ({{ q.total }})</summary>
        <p v-if="q.total > q.items.length">Showing the 25 deadlines closest to today.</p>
        <ul class="mt-2">
          <li
            v-for="row in q.items"
            :key="row.path + row.deadline"
            class="flex flex-wrap justify-between gap-2 py-2"
          >
            <NuxtLink class="ui-data-link wrap-anywhere" :to="row.path">{{ row.name }}</NuxtLink>
            <span class="text-casepacket-muted">{{ formatDateTime(row.deadline) }} IST</span>
          </li>
        </ul>
      </details>
    </div>
    <p>
      Upcoming trials end within 48 hours. Paid terms end within seven days. Quiet trials are at
      least two days old with no reported use in three days. Check reporting coverage before
      following up.
    </p>
    <section>
      <h3>
        <UsersRound :size="20" aria-hidden="true" /> Customers needing attention ({{
          report.attentionCount
        }})
      </h3>
      <p>
        Current onboarding delays, repeated failures and inactivity. Each customer appears under
        their highest priority issue.
      </p>
      <p v-if="!report.attention.length" class="mt-3">Nobody needs attention right now.</p>
      <ul v-else class="mt-3 divide-y divide-casepacket-rule">
        <li
          v-for="item in report.attention"
          :key="item.id"
          class="py-3 grid gap-1 sm:grid-cols-[1fr_2fr]"
        >
          <NuxtLink
            :to="'/internal/customers/' + encodeURIComponent(item.id)"
            class="ui-data-link wrap-anywhere"
            >{{ item.name }}</NuxtLink
          >
          <span>{{ item.reason }}</span>
        </li>
      </ul>
      <NuxtLink
        v-if="report.attentionCount > report.attention.length"
        class="ui-action-link"
        :to="{
          path: '/internal/customers',
          query: { attention: '1', signup: report.kind === 'all' ? undefined : report.kind },
        }"
        >View all customers needing attention</NuxtLink
      >
    </section>
  </div>
</template>
