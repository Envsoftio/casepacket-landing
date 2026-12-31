<script setup lang="ts">
import { ChartNoAxesColumn, Funnel, ListChecks } from '@lucide/vue'
import { acquisitionChannel } from '~~/shared/acquisition'
import type { businessAnalytics } from '~~/server/utils/business-analytics'
type Report = Awaited<ReturnType<typeof businessAnalytics>>
type Row = Report['cohorts'][number]
const props = defineProps<{ report: Report; conversion: boolean }>()
const source = ref('')
const dimensions = {
  channel: 'Channel',
  source: 'Source or campaign',
  entry: 'Entry page',
  cta: 'Trial button',
}
const group = ref<keyof typeof dimensions>('channel')
const sources = computed(() => [...new Set(props.report.cohorts.map((row) => row.source))].sort())
const rows = computed(() =>
  props.report.cohorts.filter((r) => !source.value || source.value === r.source),
)
const labels: Record<string, string> = {
  unknown: 'Unknown',
  direct: 'Direct',
  search: 'Search',
  referral: 'Referral',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  ai: 'AI referrals',
  home: 'Homepage',
  feature: 'Feature page',
  guide: 'Guide',
  guides: 'Guide index',
  policy: 'Policy page',
  header: 'Header',
  hero: 'Hero',
  feature_hero: 'Feature hero',
  feature_closing: 'Feature closing',
  closing: 'Closing',
  faq: 'FAQ',
  guide_banner: 'Guide banner',
}
function label(value: string) {
  return Object.hasOwn(labels, value) ? labels[value] : value
}
const fields = [
  'registrations',
  'verified',
  'downloads',
  'opened',
  'trials',
  'matters',
  'imports',
  'built',
  'saved',
  'qualified',
  'buyers',
  'converted',
  'matured',
  'maturedPaid',
] as const
type Field = (typeof fields)[number]
function totals(items: Row[]) {
  const result = Object.fromEntries(fields.map((key) => [key, 0])) as Record<Field, number>
  for (const item of items) for (const key of fields) result[key] += item[key]
  return result
}
const total = computed(() => totals(rows.value))
const groups = computed(() => {
  const map = new Map<string, Row[]>()
  for (const row of rows.value) {
    const key = group.value === 'channel' ? acquisitionChannel(row.source) : row[group.value]
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(row)
  }
  return [...map]
    .map(([key, items]) => ({ key, ...totals(items) }))
    .sort((a, b) => b.registrations - a.registrations || a.key.localeCompare(b.key))
})
const steps: [Field, string][] = [
  ['registrations', 'Registered'],
  ['verified', 'Email confirmed'],
  ['downloads', 'Installer requested'],
  ['opened', 'Desktop opened'],
  ['trials', 'Trial started'],
  ['matters', 'Matter created'],
  ['imports', 'Document imported'],
  ['built', 'Bundle built'],
  ['saved', 'Bundle saved'],
  ['buyers', 'Paid'],
]
const trend = computed(() => {
  const values = new Map<number, Row[]>()
  for (const item of rows.value) {
    if (!values.has(item.date)) values.set(item.date, [])
    values.get(item.date)!.push(item)
  }
  const daily = props.report.calendar.map((d) => totals(values.get(d.date) ?? []))
  return (['registrations', 'verified', 'trials', 'qualified'] as const).map((key, index) => ({
    label: ['Sign-ups', 'Verified', 'Trials', 'Qualified trials'][index]!,
    values: daily.map((d) => d[key]),
  }))
})
const rates = computed<[string, number, number][]>(() => {
  const v = total.value
  return [
    ['Email verification', v.verified, v.registrations],
    ['Sign-up to trial', v.trials, v.registrations],
    ['Trial to qualified', v.qualified, v.trials],
    ['Trial to paid', v.converted, v.trials],
    ['Ended trials to paid', v.maturedPaid, v.matured],
    ['Sign-up to paid', v.buyers, v.registrations],
  ]
})
</script>
<template>
  <div class="business-report">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2>
          <ChartNoAxesColumn :size="20" aria-hidden="true" />
          {{ conversion ? 'From sign-up to first payment' : 'Where sign-ups come from' }}
        </h2>
        <p>
          New registrations in the last {{ report.days }} days, including today (IST). Invited
          members are excluded.
        </p>
      </div>
      <label v-if="conversion" class="grid gap-1"
        >Signup source
        <select v-model="source" class="portal-input">
          <option value="">All sources</option>
          <option v-for="s in sources" :key="s" :value="s">{{ label(s) }}</option>
        </select>
      </label>
      <label v-else class="grid gap-1"
        >Group by
        <select v-model="group" class="portal-input">
          <option v-for="(title, key) in dimensions" :key="key" :value="key">{{ title }}</option>
        </select>
      </label>
    </div>
    <dl class="summary">
      <div>
        <dt>Sign-ups</dt>
        <dd>{{ total.registrations }}</dd>
      </div>
      <div>
        <dt>Verified</dt>
        <dd>{{ total.verified }}</dd>
      </div>
      <div>
        <dt>Trials started</dt>
        <dd>{{ total.trials }}</dd>
      </div>
      <div>
        <dt>Qualified trials</dt>
        <dd>{{ total.qualified }}</dd>
      </div>
    </dl>
    <p v-if="!rows.length">
      No matching registrations. Try a longer period or another account type.
    </p>
    <template v-else-if="conversion">
      <div class="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section>
          <h3><ListChecks :size="20" aria-hidden="true" /> Observed milestones</h3>
          <p>Share of sign-ups reaching each milestone. Steps may be skipped.</p>
          <ol class="mt-3 divide-y divide-casepacket-rule">
            <li v-for="[key, name] in steps" :key="key" class="milestone">
              <span>{{ name }}</span><span class="bar" aria-hidden="true"
                ><span :style="{ width: (100 * total[key]) / total.registrations + '%' }"
              /></span>
              <strong>{{ total[key] }}</strong><span>{{
                businessRate(total[key], total.registrations)
              }}</span>
            </li>
          </ol>
        </section>
        <section>
          <h3><Funnel :size="20" aria-hidden="true" /> Conversion rates</h3>
          <dl class="mt-2 divide-y divide-casepacket-rule">
            <div
              v-for="[title, n, d] in rates"
              :key="title"
              class="flex items-center justify-between gap-3 py-3"
            >
              <dt>
                {{ title
                }}<span class="block text-xs text-casepacket-muted">{{ n }} of {{ d }}</span>
              </dt>
              <dd class="text-lg font-semibold">{{ businessRate(n, d) }}</dd>
            </div>
          </dl>
          <p>
            Ended trials have reached their expiry date. Later purchases count. A dash means there
            is no eligible group.
          </p>
        </section>
      </div>
    </template>
    <template v-else>
      <div class="ui-table-scroll" tabindex="0">
        <table class="ui-table" aria-label="Acquisition by registration origin">
          <thead>
            <tr>
              <th>{{ dimensions[group] }}</th>
              <th>Sign-ups</th>
              <th>Verified</th>
              <th>Trials</th>
              <th>Qualified</th>
              <th>Paid</th>
              <th>Trial to paid</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in groups" :key="item.key">
              <th scope="row">{{ label(item.key) }}</th>
              <td>{{ item.registrations }}</td>
              <td>{{ item.verified }}</td>
              <td>{{ item.trials }}</td>
              <td>{{ item.qualified }}</td>
              <td>{{ item.buyers }}</td>
              <td>{{ businessRate(item.converted, item.trials) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <AiDailyChart
        india
        compact
        title="Sign-up trend"
        description="Later outcomes appear on the original registration date."
        :days="report.calendar"
        :series="trend"
      />
    </template>
    <p>
      Each signup’s original workspace counts once per outcome. A qualified trial has a reported
      bundle save during a trial hour. Missing reports leave gaps.
      <span v-if="report.checkoutMode === 'test'">Payments use test checkout.</span>
    </p>
    <a
      v-if="!conversion"
      class="ui-action-link"
      href="https://analytics.google.com/analytics/web/#/a267246555p570446407/reports/reportinghub"
      target="_blank"
      rel="noopener noreferrer"
    >
      View website traffic in Google Analytics<span class="sr-only"> (opens in a new tab)</span>
    </a>
  </div>
</template>
<style scoped>
.milestone {
  display: grid;
  align-items: center;
  gap: 0.7rem;
  grid-template-columns: minmax(7rem, 1.25fr) minmax(1.5rem, 1fr) auto 4rem;
  padding: 0.66rem 0;
}
.milestone strong,
.milestone span:last-child {
  text-align: right;
}
</style>
