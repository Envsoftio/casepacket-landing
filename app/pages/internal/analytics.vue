<script setup lang="ts">
import { TabsRoot, TabsList, TabsTrigger, TabsContent } from 'reka-ui'
import { parseApiError } from '~/utils/api-error'
import { formatDateTime } from '~/utils/format-date'
import type { businessAnalytics } from '~~/server/utils/business-analytics'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo(
  'Business analytics',
  'Review registrations, trials, payments and customer activity.',
)
const route = useRoute()
const days = ref(
  ['7', '30', '90'].includes(String(route.query.days)) ? String(route.query.days) : '30',
)
const kind = ref('all')
const sections = ['Acquisition', 'Conversion', 'Revenue', 'Retention', 'Customer health']
const section = ref(sections[0]!)
type Report = Awaited<ReturnType<typeof businessAnalytics>>
const { data, pending, error, refresh } = useDashboardFetch<Report>(
  '/api/internal/business-analytics',
  { query: { days, kind } },
)
</script>
<template>
  <NuxtLayout
    name="portal"
    title="Business analytics"
    description="Follow registrations through trial, payment and continued use."
    :pending="pending"
  >
    <div class="portal-content staff-page business-page space-y-5">
      <div class="flex flex-wrap items-end gap-3">
        <label class="grid gap-1 text-sm font-medium"
          >Report period
          <select v-model="days" class="portal-input w-auto! normal-case!">
            <option v-for="n in [7, 30, 90]" :key="n" :value="String(n)">Last {{ n }} days</option>
          </select>
        </label>
        <label class="grid gap-1 text-sm font-medium"
          >Account type
          <select v-model="kind" class="portal-input w-auto! normal-case!">
            <option value="all">All types</option>
            <option value="personal">Personal</option>
            <option value="organisation">Organisation</option>
          </select>
        </label>
        <button class="ui-button ui-button--secondary" :disabled="pending" @click="refresh()">
          <PortalPendingLabel :pending="pending" label="Refresh" busy-label="Refreshing…" />
        </button>
        <span v-if="data" role="status" class="ml-auto py-2 text-xs text-casepacket-muted"
          >Updated {{ formatDateTime(data.now) }} IST</span
        >
      </div>
      <p v-if="error" role="alert" class="portal-error">
        {{ parseApiError(error).text }} Use Refresh to retry.
      </p>
      <TabsRoot v-model="section" class="min-w-0">
        <TabsList
          aria-label="Business reports"
          class="flex flex-wrap gap-x-1 border-b border-casepacket-rule"
        >
          <TabsTrigger
            v-for="name in sections"
            :key="name"
            :value="name"
            class="border-b-2 border-transparent px-2 py-3 text-sm font-medium text-casepacket-muted hover:text-casepacket-accent focus-visible:outline-2 focus-visible:-outline-offset-2 data-[state=active]:border-casepacket-accent data-[state=active]:text-casepacket-accent sm:px-3"
            >{{ name }}</TabsTrigger
          >
        </TabsList>
        <p v-if="!data && pending" class="py-6" role="status">Loading business reports…</p>
        <template v-if="data && !error && data.days === Number(days) && data.kind === kind">
          <TabsContent
            v-for="tab in sections"
            :key="tab"
            :value="tab"
            class="min-w-0 pt-5"
            :aria-busy="pending"
          >
            <BusinessSignups
              v-if="tab === 'Acquisition' || tab === 'Conversion'"
              :report="data"
              :conversion="tab === 'Conversion'"
            />
            <BusinessOutcomes v-else :report="data" :section="tab" />
          </TabsContent>
        </template>
      </TabsRoot>
    </div>
  </NuxtLayout>
</template>
<style>
.portal .portal-content.business-page select.portal-input {
  padding-inline-end: 38px;
  min-inline-size: 9rem;
  max-width: 100%;
}
.business-page label {
  max-width: 100%;
  min-width: 0;
}
@media (max-width: 540px) {
  .business-page > div:first-child {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .business-page > div:first-child > span {
    text-align: right;
  }
  .portal .portal-content.business-page > div:first-child select.portal-input {
    min-inline-size: 0;
  }
}

.staff-page .business-report {
  min-width: 0;
  font-variant-numeric: tabular-nums;
  font-size: var(--type-14);
}
.business-report > * + * {
  margin-top: 1.25rem;
}
.business-report h2,
.business-report h3 {
  font-weight: 600;
  font-size: var(--type-18);
}
.business-report p {
  color: var(--text-muted);
  line-height: 1.6;
}
.business-report h2 + p,
.business-report h3 + p {
  margin-top: 0.25rem;
}
.business-report .summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-block: 1px solid var(--border);
  padding-block: 1rem;
  gap: 1rem;
}
.business-report .summary dt {
  color: var(--text-muted);
}
.business-report .summary dd {
  margin-top: 4px;
  font-size: clamp(1.2rem, 2vw, 1.75rem);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.business-report .ui-table :is(td, th):not(:first-child) {
  text-align: right;
  white-space: nowrap;
}
.business-report .ui-table tbody th {
  font-weight: 500;
  overflow-wrap: anywhere;
  min-width: 8rem;
}
.business-report .ui-table tbody tr:last-child th {
  border-bottom: none;
}
.business-report .ui-table-scroll {
  max-height: 30rem;
}
.business-report .ui-table thead th {
  z-index: 1;
}
.business-report .bar {
  display: block;
  height: 7px;
  background: var(--bg-subtle);
  border-radius: 4px;
  overflow: hidden;
}
.business-report .bar span {
  display: block;
  height: 100%;
  background: var(--accent);
  border-radius: 4px;
}
.business-report .portal-input {
  min-width: 0;
  width: auto;
  max-width: 100%;
  text-transform: none;
}
@media (max-width: 800px) {
  .business-report .summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
