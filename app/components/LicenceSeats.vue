<script setup lang="ts">
import { ContactRound } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

const props = defineProps<{ accountId: string; summary?: boolean }>()
const url = computed(
  () => `/api/accounts/${encodeURIComponent(props.accountId)}/licence-seats` as const,
)
const { data, error, pending, refresh } = useDashboardFetch(url)
const selection = ref<Record<string, string>>({})
const busy = ref(false)
const problem = ref('')
const notice = ref('')

const assigned = computed(() => data.value?.seats.filter((seat) => seat.assigned) ?? [])
const available = computed(() => data.value?.seats.filter((seat) => !seat.assigned) ?? [])

const billingContact = computed(
  () =>
    data.value?.seats.find((s) => s.role === 'billing_manager') ??
    data.value?.seats.find((s) => s.role === 'owner'),
)
const removal = ref<string>()
const removing = computed(() => assigned.value.find((s) => s.userId === removal.value))
watch(url, () => {
  removal.value = undefined
})
function removeSeat() {
  const id = removing.value?.userId
  removal.value = undefined
  if (id) void update('revoke', id)
}

defineExpose({
  refresh: async () => {
    selection.value = {}
    notice.value = ''
    problem.value = ''
    await refresh()
  },
})

async function update(
  action: 'assign' | 'revoke' | 'reassign',
  userId: string,
  previousUserId?: string,
) {
  if (busy.value) return
  busy.value = true
  problem.value = ''
  notice.value = ''
  try {
    await $fetch(url.value, { method: 'POST', body: { action, userId, previousUserId } })
    notice.value = action === 'revoke' ? 'Seat removed.' : 'Seat assignment saved.'
    selection.value = {}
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
    v-if="!summary || (data && !data.canManage && data.seatQuantity)"
    class="licence-seats-panel"
    :class="{ 'ui-card': summary }"
  >
    <h2 class="title-3">
      <ContactRound :size="20" aria-hidden="true" />{{
        data?.canManage ? 'Licence seats' : 'Your licence seat'
      }}
    </h2>
    <p v-if="error" class="portal-error mt-3" role="alert">{{ parseApiError(error).text }}</p>
    <p v-else-if="pending && !data" class="mt-3 text-sm" role="status">Loading licence seats…</p>
    <template v-else-if="data?.canManage">
      <p class="mt-2 text-sm">{{ assigned.length }} assigned · {{ data.seatQuantity }} licensed</p>
      <p
        v-if="data.seatQuantity && assigned.length > data.seatQuantity"
        class="portal-error mt-3"
        role="alert"
      >
        Your licence covers {{ data.seatQuantity }}
        {{ data.seatQuantity === 1 ? 'seat' : 'seats' }}. Remove
        {{ assigned.length - data.seatQuantity }} to choose who keeps access. Until then, the people
        given a seat most recently can’t use the desktop app.
      </p>
      <p v-if="!data.seatQuantity" class="mt-2 text-sm">
        An active licence is required to assign seats.
      </p>
      <ActionReview
        v-if="removing"
        title="Remove licence seat?"
        confirm-label="Confirm removal"
        @cancel="removal = undefined"
        @confirm="removeSeat"
      >
        {{ removing.name }} ({{ removing.email }}) will lose this seat. They will remain a member of
        the workspace. Offline access can continue until the current grant expires.
      </ActionReview>
      <p
        v-if="
          billingContact?.email &&
          data.seatQuantity &&
          assigned.length >= data.seatQuantity &&
          available.length
        "
        class="mt-3 text-sm"
      >
        All seats are assigned. For more seats, contact
        <a
          class="ui-action-link wrap-anywhere"
          :href="`mailto:${encodeURIComponent(billingContact.email).replace('%40', '@')}`"
          >{{ billingContact.name }} ({{ billingContact.email }})</a
        >.
      </p>
      <p v-if="problem" class="portal-error mt-3" role="alert">{{ problem }}</p>
      <p v-if="notice" class="portal-notice mt-3" role="status">{{ notice }}</p>
      <ul
        v-if="data.seatQuantity || assigned.length"
        class="licence-seat-list mt-3 divide-y divide-casepacket-rule"
      >
        <li
          v-for="seat in data.seatQuantity ? data.seats : assigned"
          :key="seat.userId"
          class="licence-seat-row"
        >
          <span class="wrap-anywhere font-semibold"
            >{{ seat.name }}
            <span class="block text-xs font-normal text-casepacket-muted">{{ seat.email }}</span>
            <span v-if="seat.assigned && !seat.active" class="block text-xs"
              >Assigned without current access</span
            >
          </span>
          <template v-if="seat.assigned">
            <button
              type="button"
              class="ui-button ui-button--danger ui-button--sm"
              :disabled="busy"
              :aria-label="`Remove seat from ${seat.name} (${seat.email})`"
              @click="removal = seat.userId"
            >
              Remove seat
            </button>
            <form
              v-if="available.length && assigned.length <= data.seatQuantity"
              class="licence-seat-transfer min-w-0 max-w-full"
              @submit.prevent="update('reassign', selection[seat.userId] || '', seat.userId)"
            >
              <select
                class="ui-input"
                v-model="selection[seat.userId]"
                :aria-label="`Transfer seat from ${seat.name} (${seat.email}) to`"
                required
              >
                <option disabled :value="undefined">Select a member</option>
                <option v-for="member in available" :key="member.userId" :value="member.userId">
                  {{ member.name }} ({{ member.email }})
                </option>
              </select>
              <button
                type="submit"
                class="ui-button ui-button--secondary ui-button--sm"
                :aria-label="`Transfer seat from ${seat.name} (${seat.email})`"
                :disabled="busy || !selection[seat.userId]"
              >
                Transfer seat
              </button>
            </form>
          </template>
          <button
            v-else
            type="button"
            class="ui-button ui-button--secondary ui-button--sm"
            :aria-label="`Assign seat to ${seat.name} (${seat.email})`"
            :disabled="busy || assigned.length >= data.seatQuantity"
            @click="update('assign', seat.userId)"
          >
            Assign seat
          </button>
        </li>
      </ul>
    </template>
    <p v-else-if="data" class="mt-2 text-sm">
      {{
        !data.seatQuantity
          ? 'This workspace has no licence yet.'
          : data.seats[0]?.active
            ? 'You have a seat for the current licence.'
            : 'You have no seat for the current licence.'
      }}
    </p>
  </section>
</template>
