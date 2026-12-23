<script setup lang="ts">
import { aiFeatureLabels as features } from '~/utils/ai-feature-labels'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, nextTick, ref } from 'vue'
import AiDailyChart from './AiDailyChart.vue'
import { playMotion } from '~/composables/useMotion'
import type { readAiReportUsage } from '~~/server/utils/ai-reporting'

const props = defineProps<{
  usage: Awaited<ReturnType<typeof readAiReportUsage>> & {
    modelNames: Record<string, string>
    canViewCustomers: boolean
  }
}>()
const sectionTabs = ref<{ $el: HTMLElement }>()
let indicatorMotion: Animation | undefined

async function moveTabIndicator() {
  if (!document.documentElement.classList.contains('motion-ready')) return
  const current = () => sectionTabs.value?.$el.querySelector('[role="tab"][aria-selected="true"]')
  const previous = current()?.getBoundingClientRect()
  await nextTick()
  const selected = current()
  if (!previous || !selected) return
  const next = selected.getBoundingClientRect()
  indicatorMotion?.cancel()
  if (!next.width || (previous.left === next.left && previous.top === next.top)) return
  // Wrapped tabs should never draw the underline across another label.
  if (Math.abs(previous.bottom - next.bottom) > 1) {
    indicatorMotion = playMotion(selected, [{ opacity: 0 }, { opacity: 1 }], 150, '::after')
    return
  }
  indicatorMotion = playMotion(
    selected,
    [
      {
        translate: `${previous.left - next.left}px`,
        scale: `${previous.width / next.width} 1`,
      },
      { translate: 'none', scale: 'none' },
    ],
    200,
    '::after',
  )
}

onBeforeUnmount(() => indicatorMotion?.cancel())

import { appLabels } from '~/utils/app-labels'
const modelNames = computed(() => props.usage.modelNames)
function customers(action: string) {
  return { path: '/internal/customers', query: { action, days: String(props.usage.days) } }
}
const healthLabels: Record<string, string> = {
  installed: 'Verified installs',
  test_failed: 'Runtime self-test failures',
  resource_wait: 'Resource waits',
  download_started: 'Downloads started',
  download_cancelled: 'Download cancellations',
  download_network: 'Download connection failures',
  download_storage: 'Download storage failures',
  download_integrity: 'Artifact verification failures',
  download_source: 'Download source failures',
  download_policy: 'Catalog or download permission failures',
  download_failed: 'Other local download failures',
  reporting_gap: 'Missing events reported by desktops',
  received_delayed: 'Reports received two hours or more after their reported UTC hour began',
  rejected_current_hour: 'Rejected events this UTC hour',
}
const alertLabels = {
  download_failures: 'Download failures',
  artifact_verification_failures: 'Artifact verification failures',
  runtime_self_test_failures: 'Runtime self test failures',
  resource_waits: 'Resource waits',
  runtime_attempt_failures: 'Model runtime failures',
  model_fallbacks: 'Model fallbacks',
  delayed_reports: 'Delayed reports',
  gpu_check_failures: 'GPU check failures',
}

const format = new Intl.NumberFormat('en')
const count = (value: number) => format.format(value)
const featureSort = ref<'requested' | 'failed' | 'activeAccounts' | 'users'>('requested')
const sortedFeatures = computed(() =>
  [...props.usage.features].sort((a, b) => b[featureSort.value] - a[featureSort.value]),
)
const maxRequests = computed(() =>
  props.usage.features.reduce((max, feature) => Math.max(max, feature.requested), 0),
)
const totals = computed(() =>
  props.usage.features.reduce(
    (total, feature) => ({
      requested: total.requested + feature.requested,
      terminal: total.terminal + feature.terminal,
      completed: total.completed + feature.completed,
    }),
    { requested: 0, terminal: 0, completed: 0 },
  ),
)
const completionRate = computed(() =>
  totals.value.terminal
    ? new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }).format(
        totals.value.completed / totals.value.terminal,
      )
    : '—',
)
const alertCount = computed(() =>
  props.usage.healthAlerts.length === 50 ? '50+' : count(props.usage.healthAlerts.length),
)
const tokens = computed(() =>
  props.usage.tokenUsage.reduce(
    (sum, row) => ({
      prompt: sum.prompt + (row.prompt ?? 0),
      generated: sum.generated + (row.generated ?? 0),
      attempts: sum.attempts + row.attempts,
      measured: sum.measured + row.measured,
    }),
    { prompt: 0, generated: 0, attempts: 0, measured: 0 },
  ),
)
const metrics = computed(() => [
  {
    label: 'Local AI users',
    value: count(props.usage.coverage.activeUsers),
    detail: 'Across all devices',
  },
  {
    label: 'Accounts using AI',
    value: count(props.usage.coverage.active),
    detail: 'At least one model run',
  },
  {
    label: 'AI feature requests',
    value: count(totals.value.requested),
    detail: 'All reported features',
  },
  {
    label: 'Completion rate',
    value: completionRate.value,
    detail:
      count(totals.value.completed) + ' of ' + count(totals.value.terminal) + ' finished jobs',
  },
])
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 })
const coverageMeasures = computed(() => {
  const { accounts, enabled, reporting } = props.usage.coverage
  return [
    { label: 'Reporting enabled', value: enabled, total: accounts, context: 'customer accounts' },
    {
      label: 'Reported in the past 7 days',
      value: reporting,
      total: enabled,
      context: 'accounts with reporting enabled',
    },
  ]
})

const periodSignals = computed(() =>
  props.usage.health
    .filter((row) => row.signal !== 'rejected_current_hour' && row.count > 0)
    .sort((a, b) => b.count - a.count),
)
const rejectedThisHour = computed(
  () => props.usage.health.find((row) => row.signal === 'rejected_current_hour')?.count,
)
const selectedFeature = ref('')
const featureOptions = computed(() => {
  const ids = new Set(props.usage.trends.featureBreakdown.map((row) => row.feature))
  if (selectedFeature.value) ids.add(selectedFeature.value)
  return [...ids]
    .map((id) => ({ id, label: features[id] ?? 'Other AI feature' }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en'))
})
const featureChartDays = computed(() => {
  const { featureDays, featureBreakdown } = props.usage.trends
  if (!selectedFeature.value) return featureDays

  const selectedDays = new Map(
    featureBreakdown
      .filter((row) => row.feature === selectedFeature.value)
      .map((row) => [row.date, row]),
  )
  return featureDays.map(
    ({ date }) => selectedDays.get(date) ?? { date, requests: 0, outcomes: 0, failures: 0 },
  )
})
const featureTrend = computed(() => [
  { label: 'Requests', values: featureChartDays.value.map((day) => day.requests) },
  {
    label: 'Failed jobs',
    values: featureChartDays.value.map((day) => day.failures),
    failure: true,
  },
  {
    label: 'Failure rate',
    values: featureChartDays.value.map((day) =>
      day.outcomes > 0 ? day.failures / day.outcomes : null,
    ),
    percentage: true,
    failure: true,
  },
])
const healthTrend = computed(() => [
  {
    label: 'Download failures',
    values: props.usage.trends.healthDays.map((day) => day.downloadFailures),
    failure: true,
  },
  {
    label: 'Runtime failures and timeouts',
    values: props.usage.trends.healthDays.map((day) => day.runtimeFailures),
    failure: true,
  },
  {
    label: 'Runtime self test failures',
    values: props.usage.trends.healthDays.map((day) => day.selfTestFailures),
    failure: true,
  },
])
const sections = {
  features: 'AI features',
  activity: 'App activity',
  technical: 'Technical details',
}
</script>

<template>
  <section class="analytics space-y-4" aria-labelledby="usage-report">
    <h2 class="sr-only" id="usage-report">Usage report</h2>

    <dl class="summary-grid">
      <div v-for="metric in metrics" :key="metric.label" class="min-w-0">
        <dt class="text-sm font-medium text-casepacket-muted">{{ metric.label }}</dt>
        <dd class="mt-1 wrap-anywhere text-3xl font-semibold tabular-nums">
          <NuxtLink
            v-if="usage.canViewCustomers && metric.label === 'Local AI users'"
            :to="customers('ai_executed')"
            class="ui-data-link"
            >{{ metric.value }}</NuxtLink><template v-else>{{ metric.value }}</template>
        </dd>
        <dd class="mt-1 text-xs text-casepacket-muted">{{ metric.detail }}</dd>
      </div>
    </dl>
    <TabsRoot default-value="features" class="min-w-0" @update:model-value="moveTabIndicator">
      <TabsList
        ref="sectionTabs"
        aria-label="AI report sections"
        class="motion-report-tabs flex flex-wrap gap-x-2 border-b border-casepacket-rule"
      >
        <TabsTrigger
          v-for="(section, id) in sections"
          :key="id"
          :value="id"
          class="border-b-2 border-transparent px-2 py-3 text-sm font-medium text-casepacket-muted hover:text-casepacket-accent focus-visible:outline-2 focus-visible:-outline-offset-2 data-[state=active]:border-casepacket-accent data-[state=active]:text-casepacket-accent sm:px-3"
        >
          {{ section
          }}<span
            v-if="id === 'technical' && usage.healthAlerts.length"
            class="ml-1 tabular-nums text-casepacket-danger"
            >({{ alertCount }})</span
          >
        </TabsTrigger>
      </TabsList>

      <TabsContent value="features" class="pt-5">
        <AiDailyChart
          compact
          title="Feature activity over time"
          compare
          :description="
            usage.trends.featureDays.length < usage.days
              ? `Failure rate = failed ÷ finished jobs per UTC day. Gaps mean no finished jobs. Reporting history covers ${usage.trends.featureDays.length} days.`
              : 'Failure rate = failed ÷ finished jobs per UTC day. Gaps mean no finished jobs.'
          "
          :days="featureChartDays"
          :series="featureTrend"
        >
          <template #controls>
            <label
              v-if="featureOptions.length"
              class="flex min-w-0 max-w-full items-center gap-2 text-sm"
            >
              Feature
              <select
                v-model="selectedFeature"
                class="portal-input min-w-0 w-auto! flex-1 normal-case!"
              >
                <option value="">All features</option>
                <option v-for="option in featureOptions" :key="option.id" :value="option.id">
                  {{ option.label }}
                </option>
              </select>
            </label>
          </template>
        </AiDailyChart>
        <div class="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div class="flex-[1_1_24rem]">
            <h3 class="text-lg font-semibold">Feature activity</h3>
            <p class="mt-1 text-sm text-casepacket-muted">
              Bars compare requests with the busiest feature. Users may overlap. Tests and
              diagnostics are excluded.
            </p>
          </div>
          <label
            v-if="sortedFeatures.length"
            class="flex min-w-0 max-w-full items-center gap-2 text-sm"
          >
            Order by
            <select v-model="featureSort" class="portal-input min-w-0 w-auto! flex-1 normal-case!">
              <option value="requested">Requests</option>
              <option value="users">Unique users</option>
              <option value="failed">Failures</option>
              <option value="activeAccounts">Accounts using AI</option>
            </select>
          </label>
        </div>
        <p
          v-if="!sortedFeatures.length"
          class="mt-4 border-t border-casepacket-rule p-4 text-sm text-casepacket-muted"
        >
          No AI feature activity was reported in this period.
        </p>
        <ul v-else class="feature-list mt-3">
          <li
            class="border-t border-casepacket-rule"
            v-for="feature in sortedFeatures"
            :key="feature.feature"
          >
            <details class="feature group">
              <summary
                class="feature-row cursor-pointer text-sm hover:bg-casepacket-tint focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <span class="font-semibold">{{
                  features[feature.feature] || 'Other AI feature'
                }}</span>
                <span class="feature-counts text-xs text-casepacket-muted">
                  <span
                    ><strong class="font-semibold">{{ count(feature.requested) }}</strong>
                    requests</span
                  >
                  <span
                    ><strong class="font-semibold"
                      ><NuxtLink
                        v-if="usage.canViewCustomers && feature.users"
                        :to="customers(feature.feature)"
                        class="ui-data-link inline-flex min-h-10 sm:min-h-6 items-center justify-end min-w-6"
                        :aria-label="
                          feature.users +
                          ' customers used ' +
                          (features[feature.feature] || 'this feature')
                        "
                        >{{ count(feature.users) }}</NuxtLink
                      ><template v-else>{{ count(feature.users) }}</template></strong
                    >
                    unique users</span
                  >
                  <span
                    ><strong class="font-semibold">{{ count(feature.completed) }}</strong>
                    completed</span
                  >
                  <span
                    ><strong
                      class="font-semibold"
                      :class="{ 'text-casepacket-danger!': feature.failed }"
                      >{{ count(feature.failed) }}</strong
                    >
                    failed</span
                  >
                </span>
                <span
                  v-if="maxRequests"
                  aria-hidden="true"
                  class="volume block h-1 overflow-hidden rounded-full bg-casepacket-tint"
                >
                  <span
                    class="block h-full rounded-full bg-casepacket-accent"
                    :style="{ width: (100 * feature.requested) / maxRequests + '%' }"
                  />
                </span>
              </summary>
              <dl class="breakdown grid gap-x-6 bg-casepacket-canvas px-4 py-2 text-sm">
                <div
                  v-for="metric in [
                    { label: 'Users who ran a model', value: feature.modelUsers },
                    { label: 'Accounts that ran a model', value: feature.activeAccounts },
                    { label: 'Finished', value: feature.terminal },
                    { label: 'Jobs that ran a model', value: feature.executed },
                    { label: 'Partial', value: feature.partial },
                    { label: 'Cancelled', value: feature.cancelled },
                    { label: 'Deferred', value: feature.deferred },
                    { label: 'Jobs that tried a fallback model', value: feature.fallback },
                    { label: 'Deterministic completions', value: feature.deterministic },
                    { label: 'Cached reuses', value: feature.cached },
                    { label: 'Suggestions accepted', value: feature.reviewAccepted },
                    { label: 'Suggestions edited', value: feature.reviewEdited },
                    { label: 'Suggestions dismissed', value: feature.reviewRejected },
                  ]"
                  :key="metric.label"
                >
                  <dt class="text-casepacket-muted">{{ metric.label }}</dt>
                  <dd class="font-semibold tabular-nums">
                    <NuxtLink
                      v-if="
                        usage.canViewCustomers &&
                        metric.label === 'Users who ran a model' &&
                        metric.value
                      "
                      :to="customers('model-' + feature.feature)"
                      class="ui-data-link"
                      >{{ count(metric.value) }}</NuxtLink><template v-else>{{
                      count(metric.value)
                    }}</template>
                  </dd>
                </div>
              </dl>
            </details>
          </li>
        </ul>
      </TabsContent>

      <TabsContent value="activity" class="pt-5">
        <h3 class="text-lg font-semibold">Desktop actions</h3>
        <p v-if="usage.desktop.users" class="mt-3 text-sm">
          <NuxtLink
            v-if="usage.canViewCustomers"
            class="ui-data-link inline-flex items-center min-h-10 sm:min-h-6"
            :to="customers('active_hour')"
            >{{ count(usage.desktop.users) }} active desktop
            {{ usage.desktop.users === 1 ? 'user' : 'users' }}</NuxtLink
          ><strong v-else
            >{{ count(usage.desktop.users) }} active desktop
            {{ usage.desktop.users === 1 ? 'user' : 'users' }}</strong
          >
          with the app open in front on {{ count(usage.desktop.activeDays) }}
          {{ usage.desktop.activeDays === 1 ? 'day' : 'days' }} across all computers.
        </p>
        <p class="mt-1 text-sm text-casepacket-muted">
          Selected actions reported by signed-in desktops. A submitted job may still fail or be
          cancelled. Each person counts once per action across devices.
        </p>
        <p v-if="!usage.appActions.length" class="report-empty">
          Not reported yet. Deleted reports are excluded. Earlier app versions may only report when
          the app was open in front.
        </p>
        <div
          v-else
          class="ui-table-scroll mt-4"
          role="region"
          aria-label="Desktop feature usage table"
          tabindex="0"
        >
          <table class="ui-table text-sm" aria-label="Desktop feature usage">
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col" class="text-right!">Count</th>
                <th scope="col" class="text-right!">Users</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              <tr v-for="entry in usage.appActions" :key="entry.feature">
                <th scope="row" class="font-medium">
                  {{ appLabels[entry.feature] ?? 'Other app action' }}
                </th>
                <td class="text-right!">{{ count(entry.actions) }}</td>
                <td class="text-right!">
                  <NuxtLink
                    v-if="usage.canViewCustomers && entry.users"
                    :to="customers(entry.feature)"
                    class="ui-data-link inline-flex min-h-10 sm:min-h-6 items-center justify-end min-w-6"
                    :aria-label="
                      entry.users + ' customers · ' + (appLabels[entry.feature] || 'this feature')
                    "
                    >{{ count(entry.users) }}</NuxtLink><template v-else>{{
                    count(entry.users)
                  }}</template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-4 text-sm text-casepacket-muted">
          Hours count the clock hours when a feature was used. They do not measure time spent.
        </p>
      </TabsContent>

      <TabsContent value="technical" class="space-y-4 pt-4">
        <p class="text-sm text-casepacket-muted">
          Tokens are pieces of text processed by the model. The p95 time covers 95% of recorded
          runs. Release checksums (SHA-256) identify the model file.
        </p>
        <p v-if="usage.healthAlerts[0]" class="font-semibold text-casepacket-danger">
          {{ alertCount }} health alerts · Latest {{ alertLabels[usage.healthAlerts[0].metric] }}
        </p>
        <p v-if="usage.coverage.droppedEvents" class="font-medium">
          Desktops reported {{ count(usage.coverage.droppedEvents) }} missing events.
        </p>

        <h3 class="text-lg font-semibold">Local AI token usage</h3>
        <p class="mt-1 text-sm text-casepacket-muted">
          <template v-if="tokens.measured"
            >{{ count(tokens.prompt) }} input tokens and {{ count(tokens.generated) }} generated
            tokens.</template
          >
          Token counts were available for {{ count(tokens.measured) }} of
          {{ count(tokens.attempts) }}
          reported generation attempts. Totals include measured retries and fallbacks. Cached
          results and search embeddings are excluded. Background preparation contributes measured
          tokens only and does not count as a user request.
        </p>
        <p v-if="!tokens.measured" class="report-empty">
          No measured token counts for this period. Earlier desktop versions do not send them.
        </p>
        <p v-if="usage.tokenUsage.length" class="token-scroll-hint text-xs text-casepacket-muted">
          Scroll horizontally for all token counts.
        </p>
        <div
          v-if="usage.tokenUsage.length"
          class="ui-table-scroll"
          role="region"
          aria-label="Token usage by feature and model table"
          tabindex="0"
        >
          <table class="ui-table numeric text-sm" aria-label="Token usage by feature and model">
            <thead>
              <tr>
                <th scope="col">Feature / model</th>
                <th scope="col">Measured attempts</th>
                <th scope="col">Prompt</th>
                <th scope="col">Generated</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in usage.tokenUsage" :key="row.feature + ':' + row.model">
                <th scope="row">
                  {{ features[row.feature] ?? 'Other AI feature'
                  }}<span class="block font-normal text-casepacket-muted">{{
                    modelNames[row.model] ?? row.model
                  }}</span>
                </th>
                <td>{{ count(row.measured) }} of {{ count(row.attempts) }}</td>
                <td>{{ row.prompt === null ? 'Unavailable' : count(row.prompt) }}</td>
                <td>{{ row.generated === null ? 'Unavailable' : count(row.generated) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <section>
          <h3 class="text-lg font-semibold">Model usage</h3>
          <p v-if="!usage.models.length" class="report-empty">
            No model activity was reported in this period.
          </p>
          <template v-else>
            <p v-if="usage.models.length > 1" class="mt-1 text-sm text-casepacket-muted">
              A job contributes to the count of every model it used.
            </p>
            <p class="model-scroll-hint mt-2 text-xs text-casepacket-muted">
              Scroll horizontally for all model metrics.
            </p>
            <div
              class="ui-table-scroll mt-3"
              role="region"
              aria-label="Model usage table"
              tabindex="0"
            >
              <table class="ui-table numeric text-sm" aria-label="Model usage">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Jobs</th>
                    <th scope="col">Completed</th>
                    <th scope="col">Accounts using model</th>
                    <th scope="col">Runtime tests</th>
                    <th scope="col">Resource waits</th>
                    <th scope="col">Single model job duration</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="model in usage.models" :key="model.model">
                    <th scope="row">
                      {{ modelNames[model.model] || model.model
                      }}<span class="block font-normal text-casepacket-muted"
                        >{{ count(model.installations) }} reporting computers across
                        {{ count(model.installedAccounts) }} accounts</span
                      >
                    </th>
                    <td>{{ count(model.jobs) }}</td>
                    <td>{{ count(model.completed) }}</td>
                    <td>{{ count(model.accounts) }}</td>
                    <td>
                      {{ count(model.passed) }} passed<span
                        class="block"
                        :class="{ 'text-casepacket-danger': model.failed }"
                        >{{ count(model.failed) }} failed</span
                      >
                    </td>
                    <td>{{ count(model.deferred) }}</td>
                    <td>
                      <template v-if="model.p50 !== null && model.p95 !== null"
                        >{{ count(model.p50) }} ms median · {{ count(model.p95) }} ms p95<span
                          class="block text-xs text-casepacket-muted"
                          >{{ count(model.samples) }} observations</span
                        ></template
                      ><template v-else>Unavailable</template>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </section>
        <section v-if="usage.releases.length">
          <h3 class="text-lg font-semibold">Installed releases</h3>
          <ul class="mt-3 divide-y divide-casepacket-rule border-t border-casepacket-rule px-4">
            <li
              v-for="row in usage.releases"
              :key="row.sha256"
              class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 text-sm"
            >
              <div class="min-w-0">
                <p class="break-words font-semibold">
                  {{ modelNames[row.model] ?? row.model }}
                </p>
                <code class="text-xs text-casepacket-muted" :title="row.sha256">{{
                  row.sha256.slice(0, 12)
                }}</code>
              </div>
              <p class="text-casepacket-muted tabular-nums">
                {{ count(row.installations) }} computers · {{ count(row.accounts) }} accounts
              </p>
            </li>
          </ul>
        </section>
        <section v-if="usage.attempts.length">
          <h3 class="text-lg font-semibold">Runtime attempts by release and backend</h3>
          <ul class="mt-3">
            <li v-for="row in usage.attempts" :key="row.release + row.backend">
              <details class="border-t border-casepacket-rule">
                <summary class="cursor-pointer px-2 py-3 text-sm hover:bg-casepacket-tint">
                  <strong class="break-words">{{ modelNames[row.model] ?? row.model }}</strong>
                  <span
                    class="ml-2 rounded-full bg-casepacket-tint px-2 py-1 text-xs font-semibold"
                    >{{ row.backend === 'metal' ? 'Metal' : 'CPU' }}</span
                  >
                  <span class="mt-2 block text-casepacket-muted tabular-nums"
                    >{{ count(row.attempts) }} attempts · {{ count(row.completed) }} completed ·
                    <strong :class="{ 'text-casepacket-danger': row.failed }"
                      >{{ count(row.failed) }} failed</strong
                    ></span
                  >
                </summary>
                <dl
                  class="space-y-2 rounded-b-lg border-t border-casepacket-rule bg-casepacket-canvas p-4 text-sm"
                >
                  <div class="report-line">
                    <dt>Release</dt>
                    <dd>
                      <code :title="row.release">{{ row.release.slice(0, 12) }}</code>
                    </dd>
                  </div>
                  <div class="report-line">
                    <dt>AI ran</dt>
                    <dd>{{ count(row.executed) }}</dd>
                  </div>
                  <div class="report-line">
                    <dt>Cold load success</dt>
                    <dd>{{ count(row.loaded) }} of {{ count(row.coldLoads) }}</dd>
                  </div>
                  <div class="report-line">
                    <dt>Other results</dt>
                    <dd>
                      {{ count(row.cancelled) }} cancelled · {{ count(row.pressure) }} memory
                      pressure · {{ count(row.timedOut) }} timed out
                    </dd>
                  </div>
                  <div v-if="row.loadP50 !== null && row.loadP95 !== null" class="report-line">
                    <dt>Cold load duration</dt>
                    <dd>
                      {{ count(row.loadP50) }} ms median · {{ count(row.loadP95) }} ms p95
                      <span class="block text-xs text-casepacket-muted"
                        >{{ count(row.loadSamples) }} successful loads</span
                      >
                    </dd>
                  </div>
                  <div
                    v-if="row.inferenceP50 !== null && row.inferenceP95 !== null"
                    class="report-line"
                  >
                    <dt>Inference duration</dt>
                    <dd>
                      {{ count(row.inferenceP50) }} ms median · {{ count(row.inferenceP95) }} ms p95
                      <span class="block text-xs text-casepacket-muted"
                        >{{ count(row.inferenceSamples) }} completed attempts</span
                      >
                    </dd>
                  </div>
                </dl>
              </details>
            </li>
          </ul>
        </section>
        <div class="grid items-start gap-6 xl:grid-cols-2">
          <AiDailyChart
            compact
            class="xl:col-span-2"
            title="Failures over time"
            description="Daily download, runtime and self test failures reported by desktops."
            :days="usage.trends.healthDays"
            :series="healthTrend"
          />
          <section>
            <h3 class="text-lg font-semibold">Flagged spikes</h3>
            <p v-if="!usage.healthAlerts.length" class="report-empty">
              No hourly spikes were flagged in the reported data.
            </p>
            <template v-else>
              <p v-if="usage.healthAlerts.length === 50" class="mt-1 text-sm text-casepacket-muted">
                Showing the latest 50 alerts in this period.
              </p>
              <ul class="mt-3 space-y-2">
                <li
                  v-for="alert in usage.healthAlerts"
                  :key="alert.metric + alert.windowStart"
                  class="report-card flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm"
                >
                  <div>
                    <p class="font-semibold">{{ alertLabels[alert.metric] }}</p>
                    <p class="mt-1 text-xs text-casepacket-muted">
                      <NuxtTime
                        :datetime="alert.windowStart"
                        locale="en-IN"
                        date-style="medium"
                        time-style="short"
                        time-zone="Asia/Kolkata"
                      />
                      IST
                    </p>
                  </div>
                  <p
                    class="rounded-full bg-casepacket-tint px-3 py-1 text-xs font-semibold tabular-nums"
                  >
                    {{ count(alert.count) }} reports
                  </p>
                </li>
              </ul>
            </template>
          </section>
          <section>
            <h3 class="text-lg font-semibold">Operational signals</h3>
            <p class="mt-1 text-sm text-casepacket-muted">Event counts for the selected period.</p>
            <p v-if="!periodSignals.length" class="report-empty">
              No operational events were reported in this period.
            </p>
            <dl
              v-else
              class="mt-3 divide-y divide-casepacket-rule border-t border-casepacket-rule px-4"
            >
              <div v-for="row in periodSignals" :key="row.signal" class="report-line py-3 text-sm">
                <dt>{{ healthLabels[row.signal] || row.signal }}</dt>
                <dd>{{ count(row.count) }}</dd>
              </div>
            </dl>
            <dl v-if="rejectedThisHour !== undefined" class="report-card mt-3 text-sm">
              <div class="report-line">
                <dt>Rejected events this UTC hour</dt>
                <dd>{{ count(rejectedThisHour) }}</dd>
              </div>
            </dl>
          </section>
        </div>
        <section>
          <h3 class="text-lg font-semibold">Reporting reach</h3>
          <p class="mt-1 text-sm text-casepacket-muted">Activity outside reporting is unknown.</p>
          <dl class="mt-4 grid gap-3 sm:grid-cols-2">
            <div v-for="measure in coverageMeasures" :key="measure.label" class="report-card">
              <dt class="text-sm font-semibold">{{ measure.label }}</dt>
              <dd class="mt-2">
                <p class="text-2xl font-semibold tabular-nums">
                  {{ measure.total ? percent.format(measure.value / measure.total) : '—' }}
                </p>
                <p class="mt-1 text-sm text-casepacket-muted">
                  {{ count(measure.value) }} of {{ count(measure.total) }} {{ measure.context }}
                </p>
                <div
                  v-if="measure.total"
                  aria-hidden="true"
                  class="mt-3 h-2 overflow-hidden rounded-full bg-casepacket-tint"
                >
                  <div
                    class="h-full rounded-full bg-casepacket-accent"
                    :style="{ width: (100 * measure.value) / measure.total + '%' }"
                  />
                </div>
              </dd>
            </div>
          </dl>
        </section>
        <div class="grid items-start gap-5 xl:grid-cols-2">
          <section>
            <h3 class="text-base font-semibold">Reporting status</h3>
            <dl
              class="mt-3 divide-y divide-casepacket-rule border-t border-casepacket-rule px-4 text-sm"
            >
              <div
                v-for="metric in [
                  { label: 'Last report more than 7 days ago', value: usage.coverage.offline },
                  {
                    label: 'Never reported or never enrolled',
                    value: usage.coverage.neverReported,
                  },
                  { label: 'Reporting disabled', value: usage.coverage.disabled },
                  { label: 'Last reported Local AI enabled', value: usage.coverage.aiEnabled },
                ]"
                :key="metric.label"
                class="report-line py-3"
              >
                <dt>{{ metric.label }}</dt>
                <dd>{{ count(metric.value) }}</dd>
              </div>
            </dl>
          </section>
          <section>
            <h3 class="text-base font-semibold">Desktop and model activity</h3>
            <dl
              class="mt-3 divide-y divide-casepacket-rule border-t border-casepacket-rule px-4 text-sm"
            >
              <div
                v-for="metric in [
                  {
                    label: 'Users with desktop activity in this period',
                    value: usage.desktop.users,
                  },
                  {
                    label: 'Accounts using a model in the past 7 days',
                    value: usage.coverage.activeSevenDays,
                  },
                  {
                    label: 'Accounts using a model in the past 30 days',
                    value: usage.coverage.activeThirtyDays,
                  },
                ]"
                :key="metric.label"
                class="report-line py-3"
              >
                <dt>{{ metric.label }}</dt>
                <dd>{{ count(metric.value) }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </TabsContent>
    </TabsRoot>
  </section>
</template>

<style scoped>
.analytics {
  container-type: inline-size;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-block: 1px solid var(--border);
  row-gap: 16px;
  padding-block: 16px;
}
.summary-grid > div {
  padding-inline: 14px;
  border-inline-start: 1px solid var(--border);
}
.summary-grid > div:nth-child(odd) {
  padding-inline-start: 0;
  border: 0;
}
@container (min-width: 650px) {
  .summary-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .summary-grid > div:nth-child(3) {
    padding-inline-start: 14px;
    border-inline-start: 1px solid var(--border);
  }
}
.analytics :deep(:focus-visible) {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}
.analytics :deep(select) {
  min-width: 0;
  max-width: 100%;
}
.analytics .ui-table :is(th, td) {
  block-size: 40px;
  padding: 8px 12px;
}
.analytics .ui-table tbody tr:last-child th {
  border-bottom: 0;
}
.analytics .ui-table thead th {
  overflow-wrap: normal;
  vertical-align: bottom;
}
.analytics .ui-table td {
  overflow-wrap: normal;
}
.analytics .numeric :is(th, td):not(:first-child) {
  text-align: end;
}
@container (min-width: 30rem) {
  .token-scroll-hint {
    display: none;
  }
}
@container (min-width: 48rem) {
  .model-scroll-hint {
    display: none;
  }
}
.numeric th:first-child {
  min-width: 10rem;
}
.numeric td {
  min-width: 6rem;
}
.numeric td:last-child {
  min-width: 8rem;
}
.feature-row {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr;
  gap: 8px;
  padding: 12px 8px;
}
.feature[open] > summary {
  background: var(--bg-subtle);
}
.feature-row::-webkit-details-marker {
  display: none;
}
.feature-row > span:first-child::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  border-right: 2px solid var(--brand);
  border-bottom: 2px solid var(--brand);
  transform: rotate(-45deg);
  margin: 0 11px 2px 2px;
}
[open] .feature-row > span:first-child::before {
  transform: rotate(45deg);
}
.feature-counts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: baseline;
  text-align: end;
  gap: 4px;
}
.feature-counts strong {
  display: block;
  font-size: 1rem;
  color: var(--text);
}
.breakdown a {
  display: inline-grid;
  min-width: 24px;
  min-height: 24px;
  text-align: end;
}
.breakdown dd {
  flex-shrink: 0;
}
.summary-grid > div {
  display: grid;
  grid-template-rows: subgrid;
  grid-row: span 3;
  row-gap: 0;
}
@container (max-width: 420px) {
  .summary-grid dd:first-of-type {
    font-size: clamp(1.25rem, 7.5cqi, 1.875rem);
    line-height: 1.25;
  }
  .motion-report-tabs {
    display: grid;
    grid-template-columns: 1fr 1.1fr 1.5fr;
    column-gap: 0;
  }
  .feature-counts strong {
    display: flex;
    align-items: center;
    min-height: 40px;
  }
}
.breakdown {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
}
.breakdown > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid var(--border);
}
@container (min-width:640px) {
  .feature-row {
    grid-template-columns: minmax(0, 2fr) minmax(0, 5fr);
    column-gap: 24px;
  }
  .feature-counts {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  .volume {
    grid-column: 1;
    margin-left: 20px;
  }
}
@container (max-width:420px) {
  .analytics [role='tab'] {
    padding-inline: 4px;
    font-size: 0.8125rem;
  }
  .summary-grid dt {
    font-size: 0.8125rem;
  }
  .feature-counts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    text-align: start;
  }
}

.report-card,
.report-empty {
  border-top: 1px solid var(--rule-soft);
  padding-block: 16px;
}
.report-empty {
  margin-top: 12px;

  color: var(--body-text);
  font-size: 0.875rem;
}
.report-line {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.report-line dd {
  text-align: end;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
