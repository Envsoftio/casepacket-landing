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

const request = (query: Record<string, string | number | undefined>) =>
  $fetch('/api/internal/cloud-ai', { query, retry: 0, cache: 'no-store' })
type Result = Awaited<ReturnType<typeof request>>
const report = shallowRef<Result['report']>()
const exchange = shallowRef<Result['exchange']>()
const members = shallowRef<Result['members']>()
const search = ref('')
const account = ref<string>()
const actor = ref<string>()
const days = ref('0')
const status = ref('')
const model = ref('')
const balance = computed(() => report.value?.balance)
const findings = computed(() => {
  const points: unknown = exchange.value?.delivered?.points
  return Array.isArray(points) ? points : null
})
const credits = (milli: number) => (milli / 1000).toLocaleString('en-IN')
const time = (at: number) => new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
const heading = ref<HTMLElement>()
const page = ref(1)
const pending = ref(false)
const error = ref('')
const notice = ref('')
type ChangeAction = 'add' | 'deduct' | 'refund'
type RequestRow = NonNullable<Result['report']>['rows'][number]
const change = ref<{
  action: ChangeAction
  operationId: string
  archiveId?: string
  refundMilli?: number
}>()
const changeHeading = ref<HTMLElement>()
const quantity = ref('')
const reason = ref('')
const changeMilli = computed(() => {
  if (change.value?.action === 'refund') return change.value.refundMilli ?? 0
  if (!/^\d+(?:\.\d{1,3})?$/.test(quantity.value)) return 0
  const value = Math.round(Number(quantity.value) * 1000)
  return Number.isSafeInteger(value) ? value : 0
})
const after = computed(
  () =>
    (balance.value?.pool.poolMilli ?? 0) +
    (change.value?.action === 'deduct' ? -1 : 1) * changeMilli.value,
)
async function beginChange(action: ChangeAction, row?: RequestRow) {
  if (pending.value) return
  if (row && account.value !== row.account) await select(row.account)
  if (!balance.value?.pool.kind) {
    if (!error.value) error.value = 'This account has no active credit allowance.'
    return
  }
  error.value = notice.value = quantity.value = reason.value = ''
  change.value = {
    action,
    operationId: crypto.randomUUID(),
    archiveId: row?.id,
    refundMilli: row?.chargedMilli ?? undefined,
  }
  await nextTick()
  changeHeading.value?.focus()
}
async function applyChange() {
  const pool = balance.value?.pool
  if (
    !change.value ||
    !pool ||
    !account.value ||
    pending.value ||
    !reason.value.trim() ||
    !changeMilli.value ||
    after.value < 0
  )
    return
  pending.value = true
  let message = ''
  let failure = ''
  try {
    const { action, operationId, archiveId } = change.value
    const result = await $fetch('/api/internal/cloud-ai', {
      method: 'POST',
      retry: 0,
      body: {
        account: account.value,
        action,
        operationId,
        archiveId,
        reason: reason.value.trim(),
        amountMilli: changeMilli.value,
        poolMilli: pool.poolMilli,
        resetsAt: pool.resetsAt,
      },
    })
    message = 'Credit change recorded. Account balance ' + credits(result.poolMilli) + ' credits.'
  } catch (e) {
    const issue = parseApiError(e)
    failure =
      issue.status === 409
        ? 'The balance changed or this request is no longer refundable. Check the latest history before trying again.'
        : issue.text
  } finally {
    pending.value = false
  }
  await load(page.value)
  notice.value = message
  if (failure) error.value = failure
}
const amount = (micro: number | null) =>
  micro == null
    ? '—'
    : '₹' +
      (micro / 1e6).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
const show = (value: unknown) =>
  value == null ? 'No response recorded' : JSON.stringify(value, null, 2)
function select(accountId?: string, userId?: string) {
  account.value = accountId
  actor.value = userId
  members.value = null
  search.value = ''
  return load(1)
}
async function load(target: number | string | null) {
  if (pending.value) return
  change.value = undefined
  notice.value = ''
  pending.value = true
  error.value = ''
  exchange.value = null
  try {
    if (target === null) {
      members.value = (await request({ q: search.value.trim() })).members
      return
    }
    const result = await request(
      typeof target === 'number'
        ? {
            page: target,
            account: account.value,
            actor: actor.value,
            days: days.value,
            status: status.value || undefined,
            model: model.value || undefined,
          }
        : { id: target },
    )
    if (typeof target === 'number') {
      report.value = result.report
      page.value = target
    } else {
      exchange.value = result.exchange
      await nextTick()
      heading.value?.focus()
    }
  } catch (e) {
    if (typeof target === 'number') report.value = undefined
    members.value = null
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
    description="Check balances, usage, estimated costs and saved exchanges."
    :pending="pending"
  >
    <div class="portal-content staff-page space-y-5">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-xl font-semibold">Credit balances</h2>
        <button class="ui-button ui-button--secondary" :disabled="pending" @click="load(page)">
          Refresh
        </button>
      </div>
      <form class="flex flex-wrap items-center gap-2" @submit.prevent="load(null)">
        <label for="cloud-search" class="sr-only">Account, user name, email or ID</label>
        <input
          id="cloud-search"
          v-model="search"
          type="search"
          :disabled="pending"
          maxlength="160"
          required
          class="portal-input min-w-0! flex-1 basis-56 normal-case!"
          autocomplete="off"
          placeholder="Account, name, email or ID"
          @input="members = null"
        />
        <button class="ui-button ui-button--secondary" :disabled="pending || !search.trim()">
          Find customer
        </button>
        <button
          v-if="account || members"
          type="button"
          class="ui-action-link"
          :disabled="pending"
          @click="select()"
        >
          All accounts
        </button>
      </form>
      <div v-if="members" class="ui-card space-y-2 p-4 text-sm" aria-live="polite">
        <p v-if="!members.rows.length">No matching members found.</p>
        <p v-else>Choose an account or member to view their balance and requests.</p>
        <div
          v-for="m in members.rows"
          :key="m.account + '/' + m.actor"
          class="flex flex-wrap justify-between gap-2 wrap-anywhere"
        >
          <button class="ui-action-link" :disabled="pending" @click="select(m.account)">
            {{ m.accountName }}
          </button>
          <button class="ui-action-link" :disabled="pending" @click="select(m.account, m.actor)">
            {{ m.name }} · {{ m.email }}
          </button>
        </div>
        <p v-if="members.more">Showing 12 matches. Narrow your search to find other members.</p>
      </div>
      <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
      <p v-if="notice" role="status" class="portal-notice">{{ notice }}</p>
      <p v-if="pending && !report" role="status">Loading archive…</p>
      <template v-if="report">
        <section
          v-if="balance"
          class="ui-card space-y-3 p-4 wrap-anywhere"
          aria-label="Current credit balance"
        >
          <h3 class="font-semibold">
            {{ balance.name }} ·
            <span class="capitalize">{{
              balance.pool.pass?.replaceAll('-', ' ') || balance.pool.kind || 'No active allowance'
            }}</span>
          </h3>
          <p v-if="actor" class="text-sm">
            {{ balance.memberName || actor }} {{ balance.email }} ·
            <button class="ui-action-link" :disabled="pending" @click="select(account)">
              View whole account
            </button>
          </p>
          <dl class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div
              v-for="(value, label) in {
                'Available in account': balance.pool.poolMilli,
                'Included allowance': balance.pool.includedMilli,
                'Top-ups left': balance.pool.topUpMilli,
                'On hold': balance.pool.heldMilli,
                'Member can spend': balance.firm ? balance.member?.availableMilli : undefined,
                'Member cap': balance.firm ? balance.member?.capMilli : undefined,
              }"
              :key="label"
            >
              <template v-if="value !== undefined"
                ><dt class="text-sm">{{ label }}</dt>
                <dd class="font-semibold">
                  {{ value == null ? 'No cap' : credits(value) }}
                </dd></template
              >
            </div>
          </dl>
          <p v-if="actor && !balance.member?.kind" class="text-sm">
            This member has no current credit access.
          </p>
          <p v-if="balance.pool.resetsAt" class="text-sm">
            Current allowance ends {{ time(balance.pool.resetsAt) }} IST.
            <span
              v-if="balance.pool.nextExpiry && balance.pool.nextExpiry !== balance.pool.resetsAt"
              >Next credit expiry {{ time(balance.pool.nextExpiry) }} IST.</span
            >
          </p>
          <div v-if="balance.pool.kind && !change" class="flex flex-wrap gap-2">
            <button
              class="ui-button ui-button--secondary"
              :disabled="pending"
              @click="beginChange('add')"
            >
              Add credits
            </button>
            <button
              class="ui-button ui-button--secondary"
              :disabled="pending || !balance.pool.poolMilli"
              @click="beginChange('deduct')"
            >
              Deduct credits
            </button>
          </div>
          <form v-if="change" class="space-y-3 text-sm" @submit.prevent="applyChange">
            <h3 ref="changeHeading" tabindex="-1" class="capitalize">
              {{ change.action }} credits · {{ balance.name }}
            </h3>
            <p v-if="balance.firm">This changes the shared Chamber balance for all members.</p>
            <p v-if="change.action === 'refund'">
              Return {{ credits(changeMilli) }} credits for request {{ change.archiveId }} to the
              original sources. All charged sources must still be active. No money will be
              transferred.
            </p>
            <template v-else>
              <p>
                {{
                  change.action === 'add'
                    ? 'Added credits expire with the current allowance.'
                    : 'Deductions use the earliest expiring credits first. Reserved credits stay on hold.'
                }}
              </p>
              <label for="credit-amount" class="portal-label">Credits</label>
              <input
                id="credit-amount"
                v-model="quantity"
                class="portal-input"
                type="text"
                inputmode="decimal"
                required
                placeholder="0.001"
                :disabled="pending"
              />
              <p v-if="quantity && !changeMilli" role="alert">
                Enter a positive amount with up to three decimal places.
              </p>
            </template>
            <label class="portal-label" for="credit-reason">Reason or ticket reference</label>
            <input
              id="credit-reason"
              v-model="reason"
              required
              maxlength="500"
              class="portal-input normal-case!"
              :disabled="pending"
              placeholder="Leave out confidential case details"
            />
            <p v-if="after < 0" role="alert">This exceeds the available balance.</p>
            <p v-else aria-live="polite">
              Account balance after this change · {{ credits(after) }} credits
            </p>
            <div class="flex flex-wrap gap-2">
              <button
                class="ui-button ui-button--primary"
                :disabled="pending || !reason.trim() || !changeMilli || after < 0"
              >
                Confirm {{ change.action }} · {{ credits(changeMilli) }} credits
              </button>
              <button
                type="button"
                class="ui-button ui-button--secondary"
                :disabled="pending"
                @click="change = undefined"
              >
                Cancel
              </button>
            </div>
          </form>
          <details v-if="balance.history.length" class="text-sm">
            <summary class="cursor-pointer font-semibold">Recent credit changes (last 20)</summary>
            <ol class="space-y-3 mt-3">
              <li v-for="item in balance.history" :key="item.id">
                <strong class="capitalize"
                  >{{ item.action }} · {{ credits(Math.abs(item.deltaMilli)) }} credits</strong
                >
                · {{ time(item.at) }} IST · {{ item.by }}
                <p>
                  {{ item.reason }} · Balance {{ credits(item.beforeMilli) }} →
                  {{ credits(item.afterMilli) }}
                </p>
                <p v-if="item.archiveId">Request {{ item.archiveId }}</p>
              </li>
            </ol>
          </details>
        </section>
        <p v-else-if="account" class="text-sm">
          No current balance for {{ account }} {{ actor }}. Showing archived requests.
        </p>
        <p v-else class="text-sm">
          Find a customer or select a name in the archive to see their current credits.
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="mr-auto text-xl font-semibold">Usage and costs</h2>
          <select
            v-model="days"
            class="portal-input w-auto! normal-case!"
            aria-label="Request period"
            :disabled="pending"
            @change="load(1)"
          >
            <option value="0">All time</option>
            <option v-for="n in [7, 30, 90]" :key="n" :value="String(n)">Last {{ n }} days</option>
          </select>
          <select
            v-model="model"
            class="portal-input w-auto! normal-case!"
            aria-label="Model"
            :disabled="pending"
            @change="load(1)"
          >
            <option value="">All models</option>
            <option value="glm5.3-flash">GLM 5.3 Flash</option>
            <option value="deepseekv4.1-flash-1017">DeepSeek Flash</option>
          </select>
          <select
            v-model="status"
            class="portal-input w-auto! normal-case!"
            aria-label="Status"
            :disabled="pending"
            @change="load(1)"
          >
            <option value="">All statuses</option>
            <option value="complete">Complete</option>
            <option value="failed">Failed</option>
            <option value="reserved">Reserved</option>
          </select>
        </div>
        <dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div
            v-for="(value, label) in {
              Requests: report.requests,
              Completed: report.completed,
              Failed: report.failed,
              'Model calls': report.calls,
              'Net credits charged': credits(report.chargedMilli - report.refundedMilli),
              'Credits on hold': credits(report.heldMilli),
              'Input / output tokens': (report.inputs ?? '—') + ' / ' + (report.outputs ?? '—'),
              'Estimated cost': amount(report.cost),
            }"
            :key="label"
            class="ui-card min-w-0 wrap-anywhere p-4"
          >
            <dt class="text-sm">{{ label }}</dt>
            <dd class="mt-1 text-xl font-semibold">{{ value }}</dd>
          </div>
        </dl>
        <p class="text-sm">
          Updated {{ time(report.at) }} IST. Estimates use benchmark rates before tax and exclude
          calls without pricing ({{ report.unpriced }}). Refunded
          {{ credits(report.refundedMilli) }} of {{ credits(report.chargedMilli) }} credits charged
          on these requests.
        </p>
        <h2 class="text-xl font-semibold">Request archive</h2>
        <p class="text-sm">Opening an exchange records your access.</p>
        <p v-if="!report.rows.length">No requests on this page.</p>
        <div v-else class="ui-table-scroll" tabindex="0">
          <table class="ui-table text-sm">
            <thead>
              <tr>
                <th scope="col">Time (IST)</th>
                <th scope="col">Account / user</th>
                <th scope="col">Task / model</th>
                <th scope="col">Status</th>
                <th scope="col">Credits</th>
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
                <td>
                  <button class="ui-action-link" :disabled="pending" @click="select(row.account)">
                    {{ row.accountName }}</button><br />
                  <button
                    class="ui-action-link"
                    :disabled="pending"
                    @click="select(row.account, row.actor)"
                  >
                    {{ row.actorName }} {{ row.email }}
                  </button>
                </td>
                <td>{{ row.feature }}<br />{{ row.models }}</td>
                <td>
                  {{ row.status }}<br /><span v-if="row.latency != null">{{ row.latency }} ms</span>
                </td>
                <td>
                  {{
                    row.heldMilli
                      ? credits(row.heldMilli) + ' held'
                      : row.chargedMilli != null
                        ? credits(row.chargedMilli)
                        : '—'
                  }}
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
                  <span v-if="row.refundedMilli" class="ml-2">Refunded</span>
                  <button
                    v-else-if="row.status === 'complete' && row.chargedMilli && !row.heldMilli"
                    class="ui-action-link ml-2"
                    :disabled="pending"
                    @click="beginChange('refund', row)"
                  >
                    Refund credits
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
          <p v-if="exchange.requestId !== exchange.id">Customer request {{ exchange.requestId }}</p>
          <h3>User question or instructions</h3>
          <pre>{{ exchange.question || exchange.input.kind }}</pre>
          <h3>Answer delivered to the app</h3>
          <pre v-if="exchange.delivered?.draft">{{ exchange.delivered.draft }}</pre>
          <template v-else-if="findings">
            <p v-if="!findings.length">No supported findings returned.</p>
            <div v-for="(point, i) in findings" :key="i">
              <p>
                <strong>{{ point.section }}</strong> · {{ point.text }}
              </p>
              <blockquote class="text-sm">Page {{ point.page }} · {{ point.quote }}</blockquote>
            </div>
          </template>
          <pre v-else>{{ show(exchange.delivered) }}</pre>
          <details>
            <summary class="cursor-pointer font-semibold">
              Submitted evidence and full exchange
            </summary>
            <pre>{{ show(exchange.input) }}</pre>
            <pre>{{ show(exchange.delivered) }}</pre>
          </details>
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
