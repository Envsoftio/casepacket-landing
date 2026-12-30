<script setup lang="ts">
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
usePrivatePageSeo('Cloud AI', 'Review Cloud AI activity, estimated costs and archived exchanges.')

const request = (query: { page: number } | { id: string }) =>
  $fetch('/api/internal/cloud-ai', { query, retry: 0, cache: 'no-store' })
type Result = Awaited<ReturnType<typeof request>>
const report = shallowRef<Result['report']>()
const exchange = shallowRef<Result['exchange']>()
const heading = ref<HTMLElement>()
const page = ref(1)
const pending = ref(false)
const error = ref('')
const amount = (micro: number | null) =>
  micro == null
    ? '—'
    : '₹' +
      (micro / 1e6).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
const show = (value: unknown) =>
  value == null ? 'No response recorded' : JSON.stringify(value, null, 2)
async function load(target: number | string) {
  if (pending.value) return
  pending.value = true
  error.value = ''
  exchange.value = null
  try {
    const result = await request(typeof target === 'number' ? { page: target } : { id: target })
    if (typeof target === 'number') {
      report.value = result.report
      page.value = target
    } else {
      exchange.value = result.exchange
      await nextTick()
      heading.value?.focus()
    }
  } catch (e) {
    report.value = undefined
    error.value = parseApiError(e).text
  } finally {
    pending.value = false
  }
}
onMounted(() => load(1))
</script>

<template>
  <NuxtLayout
    name="portal"
    title="Cloud AI"
    description="Review usage, estimated provider costs and saved exchanges."
    :pending="pending"
  >
    <div class="portal-content staff-page space-y-5">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-xl font-semibold">Request archive</h2>
        <button class="ui-button ui-button--secondary" :disabled="pending" @click="load(page)">
          Refresh
        </button>
      </div>
      <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
      <p v-else-if="!report" role="status">Loading archive…</p>
      <template v-else>
        <dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div
            v-for="(value, label) in {
              Requests: report.requests,
              'Model calls': report.calls,
              'Input / output tokens': (report.inputs ?? '—') + ' / ' + (report.outputs ?? '—'),
              'Estimated cost': amount(report.cost),
            }"
            :key="label"
            class="ui-card p-4"
          >
            <dt class="text-sm">{{ label }}</dt>
            <dd class="mt-1 text-xl font-semibold">{{ value }}</dd>
          </div>
        </dl>
        <p class="text-sm">
          Estimates use benchmark rates before tax. {{ report.unpriced }} calls have no estimate.
          Opening an exchange records your access.
        </p>
        <p v-if="!report.rows.length">No requests on this page.</p>
        <div v-else class="ui-table-scroll" tabindex="0">
          <table class="ui-table text-sm">
            <thead>
              <tr>
                <th scope="col">Time (IST)</th>
                <th scope="col">Account / user</th>
                <th scope="col">Task / model</th>
                <th scope="col">Status</th>
                <th scope="col">Tokens in / out</th>
                <th scope="col">Estimate</th>
                <th scope="col">Exchange</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in report.rows" :key="row.id">
                <td>
                  {{ new Date(row.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) }}
                </td>
                <td>{{ row.account }}<br />{{ row.actor }}</td>
                <td>{{ row.feature }}<br />{{ row.models }}</td>
                <td>
                  {{ row.status }}<br /><span v-if="row.latency != null">{{ row.latency }} ms</span>
                </td>
                <td>{{ row.inputs ?? '—' }} / {{ row.outputs ?? '—' }}</td>
                <td>{{ amount(row.cost) }}</td>
                <td>
                  <button
                    class="ui-action-link"
                    :aria-label="'View request ' + row.id"
                    :disabled="pending"
                    @click="load(row.id)"
                  >
                    View
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <nav aria-label="Request pages" class="flex items-center gap-4">
          <button
            class="ui-button ui-button--secondary"
            :disabled="pending || page === 1"
            @click="load(page - 1)"
          >
            Previous
          </button>
          <span>Page {{ page }}</span>
          <button
            class="ui-button ui-button--secondary"
            :disabled="pending || !report.more"
            @click="load(page + 1)"
          >
            Next
          </button>
        </nav>
        <section v-if="exchange" class="ui-card space-y-4 p-5 wrap-anywhere">
          <div class="flex justify-between gap-3">
            <h2 ref="heading" tabindex="-1" class="text-lg font-semibold">
              Request {{ exchange.id }}
            </h2>
            <button class="ui-action-link" @click="exchange = null">Close</button>
          </div>
          <p>Matter reference {{ exchange.matter }}</p>
          <h3>Submitted question or instructions and evidence</h3>
          <pre>{{ show(exchange.input) }}</pre>
          <h3>Answer delivered to the app</h3>
          <pre>{{ show(exchange.delivered) }}</pre>
          <details v-for="call in exchange.calls" :key="call.ordinal">
            <summary class="cursor-pointer font-semibold">
              Call {{ call.ordinal }} · {{ call.model }}
            </summary>
            <h3>Sent to model</h3>
            <pre>{{ show(call.sent) }}</pre>
            <h3>Original response and usage</h3>
            <pre>{{ show(call.received) }}</pre>
          </details>
        </section>
      </template>
    </div>
  </NuxtLayout>
</template>

<style scoped>
h3 {
  font-weight: 600;
  margin-top: 1rem;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
  line-height: 1.6;
  max-height: 32rem;
  overflow: auto;
  padding: 1rem;
  background: color-mix(in srgb, currentColor 4%, transparent);
  border-radius: 0.5rem;
}
</style>
