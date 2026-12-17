<script setup lang="ts">
import { Monitor } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

const props = defineProps<{ accountId: string; staff?: boolean; embedded?: boolean }>()
type Computer = {
  id: string
  holderId: string
  holder: string
  label: string
  registeredAt: number
  lastVerifiedAt: number
  nextCheckAt: number
}
type View = {
  viewerId: string
  computers: Computer[]
  members?: { id: string; name: string; email: string }[]
}
const url = computed(() =>
  props.staff
    ? `/api/internal/computers/${encodeURIComponent(props.accountId)}`
    : `/api/accounts/${encodeURIComponent(props.accountId)}/computers`,
)
const { data, error, pending, refresh } = useDashboardFetch<View>(url)
const selected = ref<Computer | null>(null)
const reason = ref('')
const approvalUser = ref('')
const approvalReason = ref('')
const busy = ref(false)
const problem = ref('')
const notice = ref('')
const needsReason = computed(() => props.staff || selected.value?.holderId !== data.value?.viewerId)

function reviewRemoval(computer: Computer) {
  selected.value = computer
  reason.value = ''
}

async function apply(body: Record<string, unknown>) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  problem.value = ''
  try {
    await $fetch(url.value, { method: 'POST', body })
    selected.value = null
    reason.value = ''
    approvalReason.value = ''
    notice.value =
      body.action === 'approve' ? 'Replacement approved for 24 hours.' : 'Computer removed.'
    await refresh()
  } catch (error) {
    problem.value = parseApiError(error).text
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    :class="
      embedded
        ? 'min-w-0 rounded-lg border border-casepacket-rule bg-casepacket-tint p-4'
        : 'customer-section py-4'
    "
  >
    <component :is="embedded ? 'h3' : 'h2'" class="title-3 flex items-center gap-2">
      <Monitor v-if="embedded" :size="18" aria-hidden="true" />
      Registered computers
      <span
        v-if="embedded && data && !error"
        class="rounded-full bg-casepacket-chip px-2 py-0.5 text-xs"
      >
        {{ data.computers.length }}
      </span>
    </component>
    <p v-if="error" class="portal-error mt-3" role="alert">{{ parseApiError(error).text }}</p>
    <p v-else-if="pending && !data" class="mt-3 text-sm" role="status">Loading computers…</p>
    <template v-else-if="data">
      <p
        v-if="!data.computers.length"
        :class="staff ? 'mt-3 text-sm text-casepacket-muted' : 'ui-empty mt-3'"
      >
        No registered computers.
      </p>
      <ul
        v-else
        class="mt-3"
        :class="staff ? 'divide-y divide-casepacket-rule' : 'customer-computer-list'"
      >
        <li
          v-for="computer in data.computers"
          :key="computer.id"
          class="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
          :class="{ 'customer-computer-entry': !staff }"
        >
          <div v-if="embedded" class="min-w-0">
            <p class="wrap-anywhere font-semibold">{{ computer.label }}</p>
            <p class="mt-1 wrap-anywhere text-casepacket-muted">{{ computer.holder }}</p>
            <dl class="mt-3 grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
              <dt class="text-casepacket-muted">Registered</dt>
              <dd>
                <NuxtTime
                  time-zone="Asia/Kolkata"
                  locale="en-IN"
                  :datetime="computer.registeredAt"
                  date-style="medium"
                />
              </dd>
              <dt class="text-casepacket-muted">Last checked</dt>
              <dd>
                <NuxtTime
                  time-zone="Asia/Kolkata"
                  locale="en-IN"
                  :datetime="computer.lastVerifiedAt"
                  date-style="medium"
                  time-style="short"
                />
              </dd>
              <dt class="text-casepacket-muted">Next check</dt>
              <dd>
                <NuxtTime
                  time-zone="Asia/Kolkata"
                  locale="en-IN"
                  :datetime="computer.nextCheckAt"
                  date-style="medium"
                  time-style="short"
                />
              </dd>
            </dl>
          </div>
          <div v-else class="min-w-0 wrap-anywhere">
            <p class="font-semibold">{{ computer.label }} · {{ computer.holder }}</p>
            <p>
              Registered
              <NuxtTime
                time-zone="Asia/Kolkata"
                locale="en-IN"
                :datetime="computer.registeredAt"
                date-style="medium"
              />
            </p>
            <p>
              Last checked
              <NuxtTime
                time-zone="Asia/Kolkata"
                locale="en-IN"
                :datetime="computer.lastVerifiedAt"
                date-style="medium"
                time-style="short"
              />
            </p>
            <p>
              Next check
              <NuxtTime
                time-zone="Asia/Kolkata"
                locale="en-IN"
                :datetime="computer.nextCheckAt"
                date-style="medium"
                time-style="short"
              />
            </p>
          </div>
          <button
            type="button"
            class="portal-button-secondary"
            :disabled="busy"
            @click="reviewRemoval(computer)"
          >
            Remove computer
          </button>
        </li>
      </ul>
      <form
        v-if="selected"
        class="mt-4 grid gap-3 p-4"
        :class="staff ? 'border border-casepacket-rule' : 'ui-callout ui-status--warning'"
        @submit.prevent="apply({ action: 'remove', computerId: selected.id, reason })"
      >
        <p class="font-semibold">Remove {{ selected.label }}?</p>
        <p class="text-sm">
          This computer can keep working offline until its current grant expires.
        </p>
        <label v-if="needsReason" class="grid gap-1 text-sm"
          >Reason
          <input v-model="reason" class="portal-input" minlength="3" maxlength="500" required
        /></label>
        <p v-else class="text-sm">
          To remove your own computer, sign in within the last 10 minutes.
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="portal-button-secondary"
            :disabled="busy"
            @click="selected = null"
          >
            Cancel
          </button>
          <button
            type="submit"
            :class="staff ? 'portal-button' : 'ui-button ui-button--danger'"
            :disabled="busy"
          >
            Confirm removal
          </button>
        </div>
      </form>
      <component
        v-if="staff && data.members?.length"
        :is="embedded ? 'details' : 'div'"
        class="mt-4"
      >
        <summary v-if="embedded" class="cursor-pointer rounded-sm text-sm font-semibold">
          Approve a replacement
        </summary>
        <form
          class="mt-4 grid gap-3 max-w-sm"
          @submit.prevent="
            apply({ action: 'approve', userId: approvalUser, reason: approvalReason })
          "
        >
          <label class="grid gap-1 text-sm">
            Member
            <select v-model="approvalUser" class="portal-input" required>
              <option value="" disabled>Select a member</option>
              <option v-for="member in data.members" :key="member.id" :value="member.id">
                {{ member.name }} ({{ member.email }})
              </option>
            </select>
          </label>
          <label class="grid gap-1 text-sm"
            >Reason for approval
            <input
              v-model="approvalReason"
              class="portal-input"
              minlength="3"
              maxlength="500"
              required
          /></label>
          <button type="submit" class="portal-button-secondary justify-self-start" :disabled="busy">
            Approve one replacement
          </button>
        </form>
      </component>
      <p v-if="problem" class="portal-error mt-3" role="alert">{{ problem }}</p>
      <p v-if="notice" class="portal-notice mt-3" role="status">{{ notice }}</p>
    </template>
  </section>
</template>
