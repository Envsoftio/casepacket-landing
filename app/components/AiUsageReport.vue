<script setup lang="ts">
import { aiFeatureLabels as features } from '~/utils/ai-feature-labels'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, nextTick, ref } from 'vue'
import AiDailyChart from './AiDailyChart.vue'
import { playMotion } from '~/composables/useMotion'
import type { readAiReportUsage } from '~~/server/utils/ai-reporting'

const props = defineProps<{ usage: Awaited<ReturnType<typeof readAiReportUsage>> }>()
const sectionTabs = ref<{ $el: HTMLElement }>()
let indicatorMotion: Animation | undefined

async function moveTabIndicator() {
  const current = () => sectionTabs.value?.$el.querySelector('[role="tab"][aria-selected="true"]')
  const previous = current()?.getBoundingClientRect()
  await nextTick()
  const selected = current()
  if (!previous || !selected) return
  const next = selected.getBoundingClientRect()
  if (!next.width || (previous.left === next.left && previous.top === next.top)) return
  indicatorMotion?.cancel()
  indicatorMotion = playMotion(
    selected,
    [
      {
        translate: `${previous.left - next.left}px ${previous.top - next.top}px`,
        scale: `${previous.width / next.width} 1`,
      },
      { translate: 'none', scale: 'none' },
    ],
    200,
    '::after',
  )
}

onBeforeUnmount(() => indicatorMotion?.cancel())

const appLabels: Record<string, string> = {
  matter_created: 'Matters created',
  document_imported: 'Documents imported',
  bundle_submitted: 'Bundle builds submitted',
  preflight_submitted: 'Preflight checks submitted',
  ocr_submitted: 'OCR jobs submitted',
  compression_submitted: 'Compression jobs submitted',
  ocr_review_saved: 'OCR reviews accepted',
}
const modelNames: Record<string, string> = {
  'qwen3.5-2b': 'Essential',
  'qwen3.5-4b': 'Balanced',
  'qwen3.5-9b': 'Advanced',
  'qwen3.5-27b': 'Professional',
  'multilingual-e5-small-q8': 'Search model',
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
    label: 'Active desktop users',
    value: count(props.usage.desktop.users),
    detail: 'App in the foreground at least once',
  },
  {
    label: 'Local AI users',
    value: count(props.usage.coverage.activeUsers),
    detail: 'People who ran a model, across devices',
  },
  {
    label: 'Measured tokens',
    value: tokens.value.measured ? count(tokens.value.prompt + tokens.value.generated) : '—',
    detail: tokens.value.measured
      ? count(tokens.value.prompt) + ' prompt · ' + count(tokens.value.generated) + ' generated'
      : 'No token counts reported',
  },
  {
    label: 'Accounts using AI',
    value: count(props.usage.coverage.active),
    detail: 'Reported at least one model run',
  },
  {
    label: 'AI feature requests',
    value: count(totals.value.requested),
    detail: 'Requests across all reported features',
  },
  {
    label: 'Completion rate',
    value: completionRate.value,
    detail:
      count(totals.value.completed) + ' of ' + count(totals.value.terminal) + ' reported outcomes',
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
    .map((id) => ({ id, label: features[id] ?? id }))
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
const sections = ['Features', 'App activity', 'Tokens', 'Models', 'Health', 'Coverage']
</script>

<template>
  <section class="space-y-5" aria-label="AI usage report">
    <dl class="portal-counts mt-0! grid-cols-2! lg:grid-cols-3!">
      <div v-for="metric in metrics" :key="metric.label" class="min-w-0">
        <dt class="text-sm font-medium text-casepacket-muted">{{ metric.label }}</dt>
        <dd class="mt-2 break-words text-3xl font-semibold tabular-nums">{{ metric.value }}</dd>
        <dd class="mt-1 text-xs text-casepacket-muted">{{ metric.detail }}</dd>
      </div>
    </dl>

    <div
      class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm text-casepacket-muted"
    >
      <p>
        Last {{ usage.days }} UTC days. People can use several features. Tests and diagnostics are
        excluded from feature use.
      </p>
      <p v-if="usage.healthAlerts[0]" class="font-medium">
        {{ alertCount }} health alerts · Latest {{ alertLabels[usage.healthAlerts[0].metric] }}
      </p>
      <p v-if="usage.coverage.droppedEvents" class="font-medium">
        Desktops reported {{ count(usage.coverage.droppedEvents) }} missing events.
      </p>
    </div>

    <TabsRoot
      default-value="Features"
      class="min-w-0 rounded-xl border border-casepacket-rule bg-casepacket-surface"
      @update:model-value="moveTabIndicator"
    >
      <TabsList
        ref="sectionTabs"
        aria-label="AI report sections"
        class="motion-report-tabs flex flex-wrap gap-x-2 border-b border-casepacket-rule px-2 sm:px-4"
      >
        <TabsTrigger
          v-for="section in sections"
          :key="section"
          :value="section"
          class="border-b-2 border-transparent px-2 py-3 text-sm font-medium text-casepacket-muted hover:text-casepacket-accent focus-visible:outline-2 focus-visible:-outline-offset-2 data-[state=active]:border-casepacket-accent data-[state=active]:text-casepacket-accent sm:px-3"
        >
          {{ section === 'Features' ? 'AI features' : section
          }}<span v-if="section === 'Health' && usage.healthAlerts.length" class="ml-1 tabular-nums"
            >({{ alertCount }})</span
          >
        </TabsTrigger>
      </TabsList>

      <TabsContent value="Features" class="p-4 sm:p-6">
        <AiDailyChart
          title="Feature activity over time"
          compare
          :description="
            usage.trends.featureDays.length < usage.days
              ? `Failure rate is failed jobs divided by reported outcomes for each UTC day. Gaps indicate days with no reported outcomes. Reporting history covers ${usage.trends.featureDays.length} days.`
              : 'Failure rate is failed jobs divided by reported outcomes for each UTC day. Gaps indicate days with no reported outcomes.'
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
          <div>
            <h3 class="text-lg font-semibold">Feature activity</h3>
            <p class="mt-1 text-sm text-casepacket-muted">
              Request bars are relative to the most requested feature.
            </p>
          </div>
          <label v-if="sortedFeatures.length" class="flex items-center gap-2 text-sm">
            Order by
            <select v-model="featureSort" class="portal-input w-auto! normal-case!">
              <option value="requested">Requests</option>
              <option value="users">Unique users</option>
              <option value="failed">Failures</option>
              <option value="activeAccounts">Accounts using AI</option>
            </select>
          </label>
        </div>
        <p
          v-if="!sortedFeatures.length"
          class="mt-4 rounded-lg border border-casepacket-rule p-4 text-sm text-casepacket-muted"
        >
          No AI feature activity was reported in this period.
        </p>
        <ul v-else class="mt-4 space-y-3">
          <li
            class="rounded-lg border border-casepacket-rule"
            v-for="feature in sortedFeatures"
            :key="feature.feature"
          >
            <details class="group">
              <summary
                class="cursor-pointer rounded-lg p-4 text-sm hover:bg-casepacket-tint group-open:rounded-b-none focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <span class="font-semibold">{{
                  features[feature.feature] || feature.feature
                }}</span>
                <span
                  class="mt-3 grid grid-cols-2 gap-3 text-xs text-casepacket-muted tabular-nums sm:grid-cols-4 [&_strong]:mb-1 [&_strong]:block [&_strong]:text-lg [&_strong]:text-casepacket-heading"
                >
                  <span
                    ><strong class="font-semibold">{{ count(feature.requested) }}</strong>
                    requests</span
                  >
                  <span
                    ><strong class="font-semibold">{{ count(feature.users) }}</strong> unique
                    users</span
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
                  class="mt-3 block h-1.5 overflow-hidden rounded-full bg-casepacket-tint"
                >
                  <span
                    class="block h-full rounded-full bg-casepacket-accent"
                    :style="{ width: (100 * feature.requested) / maxRequests + '%' }"
                  />
                </span>
              </summary>
              <dl
                class="grid grid-cols-2 gap-4 rounded-b-lg border-t border-casepacket-rule bg-casepacket-canvas p-4 text-sm sm:grid-cols-3"
              >
                <div
                  v-for="metric in [
                    { label: 'Users who ran a model', value: feature.modelUsers },
                    { label: 'Accounts that ran a model', value: feature.activeAccounts },
                    { label: 'Reported outcomes', value: feature.terminal },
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
                  <dd class="font-semibold tabular-nums">{{ count(metric.value) }}</dd>
                </div>
              </dl>
            </details>
          </li>
        </ul>
      </TabsContent>

      <TabsContent value="App activity" class="p-4 sm:p-6">
        <h3 class="text-lg font-semibold">Desktop actions</h3>
        <p class="mt-1 text-sm text-casepacket-muted">
          Selected actions reported by signed-in desktops. A submitted job may still fail or be
          cancelled. Each person counts once per action across devices.
        </p>
        <p v-if="!usage.appActions.length" class="report-empty">
          No desktop actions reported. Earlier app versions only report foreground activity.
        </p>
        <div v-else class="ui-table-scroll mt-4" tabindex="0">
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
                  {{ appLabels[entry.feature] ?? entry.feature }}
                </th>
                <td class="text-right!">{{ count(entry.actions) }}</td>
                <td class="text-right!">{{ count(entry.users) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-4 text-sm text-casepacket-muted">
          The app reported foreground activity on {{ count(usage.desktop.activeDays) }} distinct UTC
          days. Foreground activity does not measure time spent.
        </p>
      </TabsContent>

      <TabsContent value="Tokens" class="p-4 sm:p-6">
        <h3 class="text-lg font-semibold">Local AI token usage</h3>
        <p class="mt-1 text-sm text-casepacket-muted">
          Token counts were available for {{ count(tokens.measured) }} of
          {{ count(tokens.attempts) }}
          reported generation attempts. Totals include measured retries and fallbacks. Cached
          results and search embeddings are excluded. Background preparation contributes measured
          tokens only and does not count as a user request.
        </p>
        <p v-if="!tokens.measured" class="report-empty">
          No measured token counts for this period. Earlier desktop versions do not send them.
        </p>
        <ul v-if="usage.tokenUsage.length" class="mt-4 grid gap-3 lg:grid-cols-2">
          <li
            v-for="row in usage.tokenUsage"
            :key="row.feature + ':' + row.model"
            class="report-card min-w-0"
          >
            <h4 class="font-semibold">{{ features[row.feature] ?? row.feature }}</h4>
            <p class="text-sm text-casepacket-muted">
              {{ modelNames[row.model] ?? row.model }} · {{ count(row.measured) }} of
              {{ count(row.attempts) }} attempts measured
            </p>
            <dl
              v-if="row.prompt !== null && row.generated !== null"
              class="mt-3 grid grid-cols-2 gap-2 text-sm tabular-nums"
            >
              <div>
                <dt class="text-casepacket-muted">Prompt</dt>
                <dd class="wrap-anywhere text-lg font-semibold">{{ count(row.prompt) }}</dd>
              </div>
              <div>
                <dt class="text-casepacket-muted">Generated</dt>
                <dd class="wrap-anywhere text-lg font-semibold">{{ count(row.generated) }}</dd>
              </div>
            </dl>
            <p v-else class="mt-3 text-sm text-casepacket-muted">Counts unavailable</p>
          </li>
        </ul>
      </TabsContent>

      <TabsContent value="Models" class="space-y-6 p-4 sm:p-6">
        <section>
          <h3 class="text-lg font-semibold">Model usage</h3>
          <p v-if="!usage.models.length" class="report-empty">
            No model activity was reported in this period.
          </p>
          <template v-else>
            <p v-if="usage.models.length > 1" class="mt-1 text-sm text-casepacket-muted">
              A job contributes to the count of every model it used.
            </p>
            <ul class="mt-4 grid gap-3 xl:grid-cols-2">
              <li v-for="model in usage.models" :key="model.model" class="report-card">
                <h4 class="break-words font-semibold">
                  {{ modelNames[model.model] || model.model }}
                </h4>
                <dl class="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div
                    v-for="metric in [
                      { label: 'Jobs', value: model.jobs },
                      { label: 'Completed', value: model.completed },
                      { label: 'Accounts using model', value: model.accounts },
                    ]"
                    :key="metric.label"
                  >
                    <dt class="text-xs text-casepacket-muted">{{ metric.label }}</dt>
                    <dd class="mt-1 text-xl font-semibold tabular-nums">
                      {{ count(metric.value) }}
                    </dd>
                  </div>
                </dl>
                <dl class="mt-4 space-y-2 border-t border-casepacket-rule pt-3 text-sm">
                  <div class="report-line">
                    <dt>Reported installations</dt>
                    <dd>
                      {{ count(model.installations) }} across
                      {{ count(model.installedAccounts) }} accounts
                    </dd>
                  </div>
                  <div class="report-line">
                    <dt>Runtime tests</dt>
                    <dd>{{ count(model.passed) }} passed · {{ count(model.failed) }} failed</dd>
                  </div>
                  <div class="report-line">
                    <dt>Resource waits</dt>
                    <dd>{{ count(model.deferred) }}</dd>
                  </div>
                  <div v-if="model.p50 !== null && model.p95 !== null" class="report-line">
                    <dt>Single model job duration</dt>
                    <dd>
                      {{ count(model.p50) }} ms median · {{ count(model.p95) }} ms p95
                      <span class="block text-xs text-casepacket-muted"
                        >{{ count(model.samples) }} observations</span
                      >
                    </dd>
                  </div>
                </dl>
              </li>
            </ul>
          </template>
        </section>
        <section v-if="usage.releases.length">
          <h3 class="text-lg font-semibold">Installed releases</h3>
          <ul
            class="mt-3 divide-y divide-casepacket-rule rounded-lg border border-casepacket-rule px-4"
          >
            <li
              v-for="row in usage.releases"
              :key="row.sha256"
              class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 text-sm"
            >
              <div class="min-w-0">
                <p class="break-words font-semibold">
                  {{ row.artifactId ?? modelNames[row.model] ?? row.model }}
                </p>
                <code class="text-xs text-casepacket-muted" :title="row.sha256">{{
                  row.sha256.slice(0, 12)
                }}</code>
              </div>
              <p class="text-casepacket-muted tabular-nums">
                {{ count(row.installations) }} installations · {{ count(row.accounts) }} accounts
              </p>
            </li>
          </ul>
        </section>
        <section v-if="usage.attempts.length">
          <h3 class="text-lg font-semibold">Runtime attempts by release and backend</h3>
          <ul class="mt-3 space-y-3">
            <li v-for="row in usage.attempts" :key="row.release + row.backend">
              <details class="rounded-lg border border-casepacket-rule">
                <summary class="cursor-pointer rounded-lg p-4 text-sm hover:bg-casepacket-tint">
                  <strong class="break-words">{{
                    row.artifactId ?? modelNames[row.model] ?? row.model
                  }}</strong>
                  <span
                    class="ml-2 rounded-full bg-casepacket-tint px-2 py-1 text-xs font-semibold"
                    >{{ row.backend === 'metal' ? 'Metal' : 'CPU' }}</span
                  >
                  <span class="mt-2 block text-casepacket-muted tabular-nums"
                    >{{ count(row.attempts) }} attempts · {{ count(row.completed) }} completed ·
                    {{ count(row.failed) }} failed</span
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
                    <dt>Ran inference</dt>
                    <dd>{{ count(row.executed) }}</dd>
                  </div>
                  <div class="report-line">
                    <dt>Cold load success</dt>
                    <dd>{{ count(row.loaded) }} of {{ count(row.coldLoads) }}</dd>
                  </div>
                  <div class="report-line">
                    <dt>Other outcomes</dt>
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
      </TabsContent>

      <TabsContent value="Health" class="grid items-start gap-6 p-4 sm:p-6 xl:grid-cols-2">
        <AiDailyChart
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
            class="mt-3 divide-y divide-casepacket-rule rounded-lg border border-casepacket-rule px-4"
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
      </TabsContent>

      <TabsContent value="Coverage" class="space-y-6 p-4 sm:p-6">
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
              class="mt-3 divide-y divide-casepacket-rule rounded-lg border border-casepacket-rule px-4 text-sm"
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
              class="mt-3 divide-y divide-casepacket-rule rounded-lg border border-casepacket-rule px-4 text-sm"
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
.report-card,
.report-empty {
  border: 1px solid var(--rule-soft);
  border-radius: 8px;
  padding: 16px;
}
.report-empty {
  margin-top: 12px;
  background: var(--canvas);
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
