<script setup lang="ts">
import { Activity, ChartNoAxesCombined, History, Layers, Monitor, Route } from '@lucide/vue'
import type { readUsage, timeline } from '~~/server/utils/customer-usage'
import { foregroundTime } from '~/utils/foreground-time'
import { aiFeatureLabels } from '~/utils/ai-feature-labels'
import { appLabels } from '~/utils/app-labels'
import { formatUtcDay } from '~/utils/format-date'
type Usage = NonNullable<Awaited<ReturnType<typeof readUsage>>>
type Timeline = Awaited<ReturnType<typeof timeline>>
const props = defineProps<{ userId: string }>()
const base = '/api/internal/customers/' + encodeURIComponent(props.userId)
const days = ref('30')
const { data, error, pending, refresh } = useDashboardFetch<Usage>(base + '/usage', {
  query: { days },
  watch: [days],
})
const history = ref<Timeline>({ items: [], cursor: null })
const busy = ref(true),
  problem = ref(false)
async function more() {
  busy.value = true
  problem.value = false
  try {
    const batch = await $fetch<Timeline>(base + '/timeline', {
      query: { cursor: history.value.cursor ?? undefined },
    })
    history.value = { items: [...history.value.items, ...batch.items], cursor: batch.cursor }
  } catch {
    problem.value = true
  } finally {
    busy.value = false
  }
}
onMounted(more)
const unknown = 'Not reported yet'
const platforms: Record<string, string> = {
  'macos-arm64': 'Mac (Apple silicon)',
  'macos-x64': 'Mac (Intel)',
  'windows-x64': 'Windows',
  'linux-x64': 'Linux',
}
const reasons: Record<string, string> = {
  too_large: 'too large',
  password_protected: 'password or protection',
  damaged: 'damaged',
  unsupported: 'unsupported file or script',
  no_space: 'computer out of space',
  crashed: 'stopped unexpectedly',
  other: 'other reason',
}
const date = (v: number | null) => (v === null ? unknown : formatUtcDay(v + 19800000))
const metric = (n: number | null, label: string) =>
  n == null ? label + 's — ' + unknown : n + ' ' + label + (n === 1 ? '' : 's')
const usageFacts = computed(() => {
  const u = data.value
  if (!u?.reported) return []
  return [
    { label: 'Matters', value: u.matters },
    { label: 'Documents', value: u.documents },
    { label: 'Bundles', value: u.bundles },
    { label: 'Matters ever created', value: u.ever },
    { label: 'Archived', value: u.archived },
    { label: 'Pages', value: u.pages },
  ]
})
const totals = computed(() =>
  data.value?.daily.reduce(
    (a, d) => ({
      used: a.used + Number(Object.keys(d.counts).length > 0),
      seconds: a.seconds + (d.counts.foreground_seconds ?? 0),
    }),
    { used: 0, seconds: 0 },
  ),
)
const series = computed(() =>
  Object.entries({
    used: 'Days used',
    matter_created: 'Matters created',
    document_imported: 'Documents imported',
    bundle_completed: 'Bundles built',
  })
    .filter(([key]) => key !== 'bundle_completed' || data.value?.bundles != null)
    .map(([key, label]) => ({
      label,
      values: (data.value?.daily ?? []).map((d) =>
        key === 'used' ? Number(Object.keys(d.counts).length > 0) : (d.counts[key] ?? 0),
      ),
    })),
)
const labels: Record<string, string> = {
  ...appLabels,
  active_hour: 'Hours open in front',
  ai_requested: 'AI requests',
  ai_failed: 'AI failures',
}
const hours = (n: number) => (n === 1 ? 'during 1 hour' : 'during ' + n + ' different hours')
const sentences: Record<string, (n: number) => string> = {
  foreground_seconds: (n) => 'Time in front across computers — ' + foregroundTime(n),
  active_hour: (n) => 'Had the app open in front ' + hours(n),
  app_started: (n) => 'Opened the app ' + (n === 1 ? 'once' : n + ' times'),
  workspace_created: (n) => 'Created ' + metric(n, 'workspace'),
  matter_created: (n) => 'Created ' + metric(n, 'matter'),
  matter_restored: (n) => 'Restored ' + metric(n, 'matter'),
  matter_deleted: (n) => 'Moved ' + metric(n, 'matter') + ' to trash',
  document_imported: (n) => 'Imported ' + metric(n, 'document'),
  import_failed: (n) => metric(n, 'import') + ' failed',
  bundle_submitted: (n) => 'Started ' + metric(n, 'bundle'),
  bundle_completed: (n) => 'Built ' + metric(n, 'bundle'),
  bundle_failed: (n) => metric(n, 'bundle build') + ' failed',
  bundle_saved: (n) => 'Saved ' + metric(n, 'bundle'),
  backup_saved: (n) => 'Saved ' + metric(n, 'backup'),
  document_printed: (n) => 'Printed ' + metric(n, 'document'),
  pages_edited: (n) => 'Edited pages ' + hours(n),
  chronology_edited: (n) => 'Edited a chronology ' + hours(n),
  preflight_submitted: (n) => 'Started ' + metric(n, 'pre-build check'),
  ocr_submitted: (n) => 'Started reading text in ' + metric(n, 'scan'),
  ocr_completed: (n) => 'Read the text in ' + metric(n, 'scan'),
  ocr_failed: (n) => 'Could not read the text in ' + metric(n, 'scan'),
  ocr_review_saved: (n) => 'Accepted ' + metric(n, 'text review'),
  compression_submitted: (n) => 'Started compressing ' + metric(n, 'document'),
  ai_requested: (n) => 'Asked the AI for help ' + (n === 1 ? 'once' : n + ' times'),
  ai_failed: (n) => metric(n, 'AI request') + ' failed',
}
function sentence(entry: Timeline['items'][number]) {
  if (!entry.actions) return entry.label
  return Object.entries(entry.actions)
    .sort(([a], [b]) => Number(a === 'active_hour') - Number(b === 'active_hour'))
    .map(([action, n]) => {
      const causes = entry.reasons.filter((r) => r.action === action)
      const why = causes
        .map((r) => (causes.length > 1 ? r.count + ' ' : '') + (reasons[r.reason] ?? reasons.other))
        .join(', ')
      return (
        (sentences[action]?.(n) ?? labels[action] + ': ' + n) + (why ? ' (' + why + ')' : '') + '.'
      )
    })
    .join(' ')
}
</script>
<template>
  <div class="usage mt-4" :aria-busy="pending">
    <p v-if="error" role="alert">
      Could not load app usage. <button class="portal-link" @click="refresh()">Try again</button>
    </p>
    <p v-else-if="!data" role="status">Loading usage…</p>
    <template v-else>
      <section class="usage-summary">
        <header class="flex items-center flex-wrap gap-3">
          <h2><Activity :size="20" aria-hidden="true" /> Customer activity</h2>
          <span class="ui-badge">{{ data.reported ? data.activity : data.stage }}</span>
        </header>
        <p v-if="data.deleted" class="mt-2">Reports deleted</p>
        <p v-else-if="!data.reported" class="mt-2">No usage received yet</p>
        <p v-else class="mt-2">
          {{ data.lastUsed == null ? 'Last use unknown' : 'Last used ' + date(data.lastUsed) }} ·
          {{ metric(data.computers.length, 'computer') }}
        </p>
        <p v-if="data.attention" class="mt-2 font-semibold">{{ data.attention }}</p>
        <dl v-if="data.reported" class="usage-facts">
          <div v-for="item in usageFacts" :key="item.label">
            <dt>{{ item.label }}</dt>
            <dd :class="{ 'text-casepacket-muted': item.value == null }">
              {{ item.value ?? unknown }}
            </dd>
          </div>
        </dl>
        <p v-if="data.partial" class="mt-3">
          Counts without a workspace report cover actions since reporting began.
        </p>
        <h2 class="mt-6"><Route :size="20" aria-hidden="true" /> Journey</h2>
        <dl class="journey">
          <div v-for="step in data.journey" :key="step.label">
            <dt>{{ step.label }}</dt>
            <dd>
              {{ step.date != null ? date(step.date) : step.missing }}
            </dd>
          </div>
        </dl>
      </section>
      <section class="usage-section">
        <header class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-semibold">
            <ChartNoAxesCombined :size="20" aria-hidden="true" /> Activity over time
          </h2>
          <CasePacketSelect
            id="usage-days"
            v-model="days"
            aria-label="Usage period"
            :options="
              ['7', '30', '90', '365'].map((value) => ({ value, label: 'Last ' + value + ' days' }))
            "
            class="portal-input w-auto!"
          />
        </header>
        <div v-if="data.lastUsed != null" class="trend">
          <AiDailyChart
            india
            title="Daily activity"
            description="Days are in India time."
            :days="data.daily"
            :series="series"
          />
          <div>
            <strong>Days used</strong>
            <p class="text-2xl">{{ totals?.used }}</p>
            <strong>Time the app was in front</strong>
            <p class="text-2xl">{{ foregroundTime(totals?.seconds ?? 0) }}</p>
            <p>
              Adds up time the app had focus on each computer. Older versions only reported clock
              hours and are excluded.
            </p>
          </div>
        </div>
        <p v-else>{{ data.deleted ? 'Reports deleted' : unknown }}</p>
        <h2 class="mt-6 text-lg font-semibold">
          <Layers :size="20" aria-hidden="true" /> What they used
        </h2>
        <p>
          AI features use UTC dates{{ days === '365' ? ' and cover only the last 90 days' : '' }}.
        </p>
        <div
          v-if="data.features.length"
          class="ui-table-scroll mt-3"
          tabindex="0"
          role="region"
          aria-label="Feature usage"
        >
          <table class="ui-table text-sm">
            <thead>
              <tr>
                <th>Feature</th>
                <th>Times used</th>
                <th>Last used</th>
                <th>Problems</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="f in data.features" :key="f.feature">
                <th scope="row">
                  {{ f.ai ? (aiFeatureLabels[f.feature] ?? 'AI assistance') : labels[f.feature] }}
                </th>
                <td>{{ f.n }}</td>
                <td>{{ formatUtcDay(f.latest) }}</td>
                <td :class="{ 'text-casepacket-danger': f.failures > 0 }">{{ f.failures }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else>No features reported in this period.</p>
      </section>
      <section class="usage-section">
        <h2 class="text-lg font-semibold"><History :size="20" aria-hidden="true" /> Timeline</h2>
        <ol>
          <li v-for="(event, index) in history.items" :key="index">
            <strong v-if="date(event.at) !== date(history.items[index - 1]?.at ?? null)">{{
              date(event.at)
            }}</strong><span>{{ sentence(event) }}</span>
          </li>
        </ol>
        <p v-if="busy" role="status">Loading timeline…</p>
        <p v-else-if="problem" role="alert">
          Could not load the timeline. <button class="portal-link" @click="more">Try again</button>
        </p>
        <button v-else-if="history.cursor" class="ui-button" @click="more">Load more</button>
        <p v-else-if="!history.items.length">No history yet.</p>
      </section>
      <section class="usage-section">
        <h2 class="text-lg font-semibold"><Monitor :size="20" aria-hidden="true" /> Computers</h2>
        <p v-if="!data.computers.length">{{ data.deleted ? 'Reports deleted' : unknown }}</p>
        <div v-for="(c, i) in data.computers" :key="i" class="computer">
          <strong>{{ c.account }} · {{ platforms[c.platform ?? ''] ?? unknown }}</strong
          ><span
            >Version {{ c.version ?? unknown }}
            <b v-if="'update' in c && c.update">Update available</b></span
          ><span>First seen {{ date(c.first) }}</span
          ><span>Last seen {{ date(c.last) }}</span>
        </div>
      </section>
    </template>
  </div>
</template>
<style scoped>
.usage {
  display: grid;
  gap: 24px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.usage-section {
  min-width: 0;
  border-top: 1px solid var(--border);
  padding: 24px 0 0;
}
.usage-summary {
  min-width: 0;
  container-type: inline-size;
}
.usage-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 24px;
  margin-top: 16px;
}
.usage-facts div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding-block: 10px;
  border-bottom: 1px solid var(--border);
}
.usage-facts dd {
  text-align: end;
  font-weight: 600;
}
.usage-facts dd.text-casepacket-muted {
  font-size: var(--type-13);
  font-weight: 400;
}
@container (max-width:600px) {
  .usage-facts {
    grid-template-columns: minmax(0, 1fr);
  }
}
.journey,
.computer {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  gap: 0.8rem 1.5rem;
  margin-top: 1rem;
}
.journey dd {
  font-weight: 550;
  margin-top: 4px;
}
.journey div,
.computer,
.trend {
  border-top: 1px solid var(--rule-soft);
  padding-top: 0.8rem;
}
.journey dt,
.trend p:last-child,
.usage section > p {
  font-size: var(--type-13);
  color: var(--text-muted);
}
.trend {
  margin-top: 1rem;
  display: grid;
  gap: 24px;
}
.trend p {
  margin-bottom: 0.9rem;
}
.usage li {
  display: grid;
  gap: 0.25rem;
  margin-block: 0.5rem;
}
.usage li strong {
  margin-top: 0.6rem;
}
.usage .ui-table thead th {
  text-transform: none;
}
@media (min-width: 920px) {
  .trend {
    grid-template-columns: minmax(0, 1fr) 14rem;
  }
  .usage li {
    grid-template-columns: 8rem 1fr;
  }
  .usage li span {
    grid-column: 2;
  }
  .usage li strong {
    margin: 0;
  }
}
@media (max-width: 760px) {
  .usage table {
    table-layout: fixed;
    width: 100%;
    min-width: 0;
  }
  .usage table :is(th, td) {
    padding: 0.55rem 0.2rem;
    white-space: normal;
    min-width: 0;
    font-size: 0.8rem;
  }
  .usage th:first-child {
    width: 32%;
  }
  .journey {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
