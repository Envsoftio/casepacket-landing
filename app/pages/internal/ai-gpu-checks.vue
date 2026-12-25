<script setup lang="ts">
import { ChartColumn, Cpu, MonitorCheck, ChevronDown } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

definePageMeta({
  layout: false,
  pageTransition: false,
  middleware: async (to) => {
    const response = await useRequestFetch().raw('/api/portal/context', {
      ignoreResponseError: true,
    })
    if (response.status === 401) {
      return navigateTo({ path: '/sign-in', query: { returnTo: to.fullPath } })
    }
    if (response.status !== 200 || response._data?.staffRole !== 'super_admin') {
      return navigateTo(response._data?.isStaff ? staffHome(response._data.staffRole) : '/portal', {
        replace: true,
      })
    }
  },
})
usePrivatePageSeo('GPU checks', 'Review local AI graphics diagnostics in the staff workspace.')

const labels: Record<string, string> = {
  ok: 'Available',
  loader_missing: 'Loader missing',
  zero_adapters: 'No adapters',
  software_only: 'Software only',
  timeout: 'Timed out',
  crashed: 'Worker crashed',
  invalid_reply: 'Invalid reply',
  catalog_unpublished: 'Model unavailable on graphics',
  insufficient_vram: 'Insufficient graphics memory',
  integrated_slower: 'Processor was faster',
  ram_below_floor: 'Insufficient installed RAM',
  probe_failed: 'Graphics check failed',
  selected: 'Selected',
  vulkan_worker_launch_failed: 'Vulkan worker could not start',
  vulkan_device_lost: 'Vulkan device lost',
  vulkan_timeout: 'Vulkan runtime timed out',
  metal_working_set_refused: 'Metal memory limit reached',
}
const filter = reactive({
  outcome: '',
  vendor: '',
  model: '',
  driver: '',
  appVersion: '',
  osBuild: '',
  from: '',
  to: '',
})
const page = ref(1)
const reportId = ref('')
const installation = ref('')
const filterPanel = useTemplateRef<HTMLDetailsElement>('filterPanel')
const detailHeading = useTemplateRef<HTMLHeadingElement>('detailHeading')
const { data, error, pending, execute } = useDashboardFetch('/api/internal/ai-gpu-checks', {
  server: false,
  immediate: false,
  query: computed(() => ({
    ...filter,
    page: page.value,
    report: reportId.value,
    installation: installation.value,
  })),
  watch: false,
})
onMounted(() => {
  void execute()
})
const show = (value: number | string | boolean | null) =>
  value === null
    ? 'Unavailable'
    : typeof value === 'boolean'
      ? value
        ? 'Yes'
        : 'No'
      : String(value)
const label = (value: string | null) => (value ? (labels[value] ?? value) : 'No probe')
const hex = (value: number | null) => (value === null ? 'Unavailable' : `0x${value.toString(16)}`)
const apiVersion = (value: number | null) =>
  value === null
    ? 'Unavailable'
    : `${(value >>> 22) & 127}.${(value >>> 12) & 1023}.${value & 4095}`
const bytes = (value: number | null) =>
  value === null ? 'Unavailable' : `${(value / 1024 ** 3).toFixed(2)} GiB`
async function select(id: string, source: string) {
  reportId.value = id
  installation.value = source
  await execute()
  await nextTick()
  detailHeading.value?.focus()
}
function refreshList(nextPage = 1) {
  if (filterPanel.value) filterPanel.value.open = false
  page.value = nextPage
  reportId.value = ''
  installation.value = ''
  void execute()
}
</script>

<template>
  <NuxtLayout
    name="portal"
    :loading="!data && !error"
    :pending="pending"
    title="GPU checks"
    description="Review graphics checks and runtime fallbacks reported by the desktop app."
  >
    <div class="portal-content staff-page">
      <p v-if="error" role="alert" class="portal-error">
        {{ parseApiError(error).text }}
        <button type="button" class="ui-action-link" @click="execute()">Try again</button>
      </p>
      <template v-else-if="data">
        <section class="gpu-reports" aria-labelledby="gpu-report-list">
          <h2 id="gpu-report-list" class="text-xl font-semibold">
            <MonitorCheck :size="20" aria-hidden="true" /> Reports
          </h2>
          <details class="mt-1" ref="filterPanel">
            <summary class="ui-action-link min-h-10 cursor-pointer">
              Filter reports <ChevronDown :size="16" aria-hidden="true" />
            </summary>
            <form class="staff-gpu-filters" @submit.prevent="refreshList()">
              <label
                >Outcome
                <select v-model="filter.outcome" class="ui-input w-full">
                  <option value="">All outcomes</option>
                  <option
                    v-for="key in [
                      'ok',
                      'loader_missing',
                      'zero_adapters',
                      'software_only',
                      'timeout',
                      'crashed',
                      'invalid_reply',
                    ]"
                    :key="key"
                    :value="key"
                  >
                    {{ label(key) }}
                  </option>
                </select>
              </label>
              <label
                >Vendor ID<input
                  v-model.trim="filter.vendor"
                  class="ui-input w-full"
                  placeholder="0x10de"
                  maxlength="10"
              /></label>
              <label
                >GPU model<input v-model.trim="filter.model" class="ui-input w-full" maxlength="80"
              /></label>
              <label
                >Driver version<input
                  v-model.trim="filter.driver"
                  class="ui-input w-full"
                  maxlength="10"
              /></label>
              <label
                >App version<input
                  v-model.trim="filter.appVersion"
                  class="ui-input w-full"
                  maxlength="80"
              /></label>
              <label
                >OS build<input
                  v-model.trim="filter.osBuild"
                  class="ui-input w-full"
                  maxlength="80"
              /></label>
              <label
                >From (UTC)<input v-model="filter.from" class="ui-input w-full" type="date"
              /></label>
              <label
                >Through (UTC)<input v-model="filter.to" class="ui-input w-full" type="date"
              /></label>
              <button class="ui-button ui-button--secondary" type="submit" :disabled="pending">
                Apply filters
              </button>
            </form>
          </details>
          <p v-if="!data.rows.length" class="mt-3">
            No reports match these filters. Computers that have not reported yet and deleted reports
            are excluded.
          </p>
          <div v-else tabindex="0" class="mt-3 ui-table-scroll border-0! rounded-none!">
            <table class="ui-table text-sm">
              <thead>
                <tr>
                  <th scope="col">Time (UTC)</th>
                  <th scope="col">Account</th>
                  <th scope="col">GPU</th>
                  <th scope="col">Outcome</th>
                  <th scope="col">Backend</th>
                  <th scope="col">App / OS build</th>
                  <th scope="col">Report</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in data.rows" :key="`${entry.installation}:${entry.id}`">
                  <td data-label="Time (UTC)">
                    <NuxtTime
                      :datetime="entry.at"
                      locale="en-IN"
                      date-style="medium"
                      time-style="short"
                      time-zone="UTC"
                    />
                  </td>
                  <td data-label="Account">
                    <NuxtLink :to="entry.accountHref" class="ui-action-link">{{
                      entry.account
                    }}</NuxtLink>
                  </td>
                  <td data-label="GPU">
                    {{ entry.report.adapterNames.join(', ') || 'No adapter' }}
                  </td>
                  <td data-label="Outcome">
                    {{
                      entry.report.failure
                        ? label(entry.report.failure)
                        : label(entry.report.outcome)
                    }}
                  </td>
                  <td data-label="Backend">{{ entry.report.selectedBackend.toUpperCase() }}</td>
                  <td data-label="App / OS build">
                    {{ entry.report.appVersion }} / {{ show(entry.report.osBuild) }}
                  </td>
                  <td data-label="Report">
                    <button
                      class="ui-action-link"
                      type="button"
                      :aria-label="`Details for ${entry.account} at ${new Date(entry.at).toISOString()}`"
                      @click="select(entry.id, entry.installation)"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <nav
            v-if="page > 1 || data.hasNext"
            class="ui-pagination mt-5"
            aria-label="GPU report pages"
          >
            <button
              class="ui-button ui-button--secondary"
              type="button"
              :disabled="pending || page <= 1"
              @click="refreshList(page - 1)"
            >
              Previous
            </button>
            <span>Page {{ page }}</span>
            <button
              class="ui-button ui-button--secondary"
              type="button"
              :disabled="pending || !data.hasNext"
              @click="refreshList(page + 1)"
            >
              Next
            </button>
          </nav>
        </section>

        <section v-if="data.detail" class="ui-card mt-5">
          <h2 ref="detailHeading" class="text-xl font-semibold" tabindex="-1">
            <Cpu :size="20" aria-hidden="true" /> GPU check details
          </h2>
          <NuxtLink :to="data.detail.accountHref" class="ui-action-link">{{
            data.detail.account
          }}</NuxtLink>
          <dl class="staff-summary-list gpu-facts mt-4">
            <div
              v-for="[key, value] in [
                ['App', data.detail.report.appVersion],
                ['OS', data.detail.report.os],
                ['OS build', show(data.detail.report.osBuild)],
                ['CPU model', show(data.detail.report.cpuModel)],
                ['Physical cores', show(data.detail.report.physicalCores)],
                ['Performance cores', show(data.detail.report.performanceCores)],
                ['Logical cores', show(data.detail.report.logicalCores)],
                ['Installed RAM', bytes(data.detail.report.installedRamBytes)],
                ['CPU worker', show(data.detail.report.cpuWorker)],
                ['Vulkan worker file checksum', show(data.detail.report.vulkanWorkerSha256)],
                ['Loader present', show(data.detail.report.loaderPresent)],
                ['Probe outcome', label(data.detail.report.outcome)],
                ['Probe time (ms)', show(data.detail.report.probeMs)],
                ['Exit code / NTSTATUS', hex(data.detail.report.workerExitCode)],
                ['Selected backend', data.detail.report.selectedBackend.toUpperCase()],
                ['Reason', label(data.detail.report.reason)],
              ]"
              :key="key"
            >
              <dt>{{ key }}</dt>
              <dd class="wrap-anywhere">{{ value }}</dd>
            </div>
          </dl>
          <div v-for="adapter in data.detail.report.adapters" :key="adapter.index" class="mt-4">
            <h3 class="font-semibold">{{ adapter.name || `Adapter ${adapter.index}` }}</h3>
            <p class="text-sm">
              {{ adapter.kind }} · Vendor {{ hex(adapter.vendorId) }} · Device
              {{ hex(adapter.deviceId) }} · Driver {{ show(adapter.driverVersion) }} · Vulkan API
              {{ apiVersion(adapter.apiVersion) }} · {{ bytes(adapter.availableBytes) }} of
              {{ bytes(adapter.totalBytes) }} available
            </p>
          </div>
          <p v-if="data.detail.report.runtimeFailure" class="mt-4">
            Job {{ data.detail.report.runtimeFailure.jobId }} ·
            {{ data.detail.report.runtimeFailure.stage }} ·
            {{ label(data.detail.report.runtimeFailure.code) }}
          </p>
          <p v-if="data.detail.report.integratedCheck" class="mt-4">
            Integrated GPU check · Adapter {{ data.detail.report.integratedCheck.adapterIndex }} ·
            Processor {{ data.detail.report.integratedCheck.cpuElapsedMs }} ms · Graphics
            {{
              data.detail.report.integratedCheck.gpuElapsedMs === null
                ? 'check did not complete'
                : `${data.detail.report.integratedCheck.gpuElapsedMs} ms · ${data.detail.report.integratedCheck.faster ? 'Graphics was faster' : 'Processor was at least as fast'}`
            }}
          </p>
        </section>
        <section v-if="data.groups.length" class="gpu-reports mt-6">
          <h2 class="text-xl font-semibold">
            <ChartColumn :size="20" aria-hidden="true" /> Counts by GPU, driver and outcome
          </h2>
          <div tabindex="0" class="mt-3 ui-table-scroll border-0! rounded-none!">
            <table class="ui-table text-sm">
              <thead>
                <tr>
                  <th scope="col">GPU model</th>
                  <th scope="col">Vendor / device</th>
                  <th scope="col">Driver</th>
                  <th scope="col">Outcome</th>
                  <th scope="col">Reports</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(group, index) in data.groups" :key="index">
                  <td data-label="GPU model">{{ group.model || 'Unspecified' }}</td>
                  <td data-label="Vendor / device">
                    {{ hex(group.vendor) }} / {{ hex(group.device) }}
                  </td>
                  <td data-label="Driver">{{ show(group.driver) }}</td>
                  <td data-label="Outcome">{{ label(group.outcome) }}</td>
                  <td data-label="Reports">{{ group.count }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
      <p v-else role="status">Loading GPU checks…</p>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.gpu-facts {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
}
.gpu-facts > div {
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.gpu-reports {
  container: gpu / inline-size;
}
.gpu-reports td {
  overflow-wrap: anywhere;
}
@container gpu (max-width: 860px) {
  .ui-table {
    min-width: 0;
  }
  .ui-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .ui-table,
  .ui-table tbody {
    display: block;
  }
  .ui-table tr {
    display: grid;
    gap: 6px 16px;
    padding: 14px 0;
    border-top: 1px solid var(--border);
  }
  .ui-table tr td {
    display: grid;
    grid-template-columns: minmax(100px, 32%) minmax(0, 1fr);
    gap: 12px;
    align-items: baseline;
    padding: 0;
    block-size: auto;
    border: none;
    white-space: normal;
  }
  .ui-table tr td::before {
    content: attr(data-label);
    font-size: var(--type-13);
    color: var(--text-muted);
  }
  .ui-table td .ui-action-link {
    justify-self: start;
    min-height: 36px;
  }
}
@container gpu (min-width:580px) and (max-width:860px) {
  .ui-table tr {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
