<script setup lang="ts">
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
    class="ui-card licence-seats-panel"
  >
    <h2 class="title-3">{{ data?.canManage ? 'Licence seats' : 'Your licence seat' }}</h2>
    <p v-if="error" class="portal-error mt-3" role="alert">{{ parseApiError(error).text }}</p>
    <p v-else-if="pending && !data" class="mt-3 text-sm" role="status">Loading licence seats…</p>
    <template v-else-if="data?.canManage">
      <p class="mt-2 text-sm">{{ assigned.length }} of {{ data.seatQuantity }} seats in use.</p>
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
      <p v-if="problem" class="portal-error mt-3" role="alert">{{ problem }}</p>
      <p v-if="notice" class="portal-notice mt-3" role="status">{{ notice }}</p>
      <ul v-if="data.seatQuantity" class="licence-seat-list mt-3 divide-y divide-casepacket-rule">
        <li v-for="seat in data.seats" :key="seat.userId" class="licence-seat-row">
          <span class="font-semibold">{{ seat.name }}</span>
          <template v-if="seat.assigned">
            <button
              type="button"
              class="ui-button ui-button--danger ui-button--sm"
              :disabled="busy"
              @click="update('revoke', seat.userId)"
            >
              Remove seat
            </button>
            <form
              v-if="available.length"
              class="licence-seat-transfer"
              @submit.prevent="update('reassign', selection[seat.userId] || '', seat.userId)"
            >
              <select
                class="ui-input"
                v-model="selection[seat.userId]"
                :aria-label="`Transfer ${seat.name}’s seat to`"
                required
              >
                <option disabled value="">Select a member</option>
                <option v-for="member in available" :key="member.userId" :value="member.userId">
                  {{ member.name }}
                </option>
              </select>
              <button
                type="submit"
                class="ui-button ui-button--secondary ui-button--sm"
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
          : data.seats[0]?.assigned
            ? 'You have a seat for the current licence.'
            : 'You have no seat for the current licence.'
      }}
    </p>
  </section>
</template>
