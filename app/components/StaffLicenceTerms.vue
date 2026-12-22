<script setup lang="ts">
import { formatDateTime } from '~/utils/format-date'
import { ScrollText } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'

const props = defineProps<{
  accountId: string
  accountName?: string
  personal?: boolean
  embedded?: boolean
}>()
const url = computed(
  () => `/api/internal/licence-terms/${encodeURIComponent(props.accountId)}` as const,
)
const { data, error, pending, refresh } = useDashboardFetch(url)
const action = ref<'grant' | 'revise' | 'revoke'>('grant')
const previousId = ref('')
const quantity = ref(1)
const starts = ref('')
const ends = ref('')
const reference = ref('')
const reason = ref('')
const reviewing = ref(false)
const submitting = ref(false)
const problem = ref('')
const notice = ref('')

const terms = computed(() => data.value?.terms.filter((term) => term.revokedAt === null) ?? [])
const previous = computed(() => terms.value.find((term) => term.id === previousId.value))

const reviewedSeats = computed(() =>
  props.personal ? (action.value === 'grant' ? 1 : previous.value?.seatQuantity) : quantity.value,
)

function localDate(value: number) {
  const date = new Date(value)
  return new Date(value - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

watch(previous, (term) => {
  if (!term) return
  quantity.value = term.seatQuantity
  starts.value = localDate(term.startsAt)
  ends.value = localDate(term.endsAt)
  reference.value = term.reference
})

function preview() {
  problem.value = ''
  if (
    action.value !== 'revoke' &&
    new Date(ends.value).getTime() <= new Date(starts.value).getTime()
  ) {
    problem.value = 'The end date must be after the start date.'
    return
  }
  reviewing.value = true
}

async function submit() {
  if (submitting.value) return
  submitting.value = true
  problem.value = ''
  notice.value = ''
  try {
    await $fetch(url.value, {
      method: 'POST',
      body: {
        action: action.value,
        previousId: previousId.value,
        seatQuantity: props.personal ? 1 : Number(quantity.value),
        startsAt: new Date(starts.value).getTime(),
        endsAt: new Date(ends.value).getTime(),
        reference: reference.value,
        reason: reason.value,
      },
    })
    reviewing.value = false
    notice.value = action.value === 'revoke' ? 'Licence revoked.' : 'Licence term saved.'
    action.value = 'grant'
    previousId.value = ''
    reason.value = ''
    await refresh()
  } catch (error) {
    problem.value = parseApiError(error).text
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section
    class="min-w-0 border border-casepacket-rule p-4"
    :class="embedded ? 'rounded-lg bg-casepacket-tint' : 'staff-terms rounded-xl sm:p-6'"
  >
    <h3 class="title-3 flex items-center gap-2">
      <ScrollText v-if="embedded" :size="18" aria-hidden="true" />
      {{ accountName ? `Licence terms for ${accountName}` : 'Licence terms' }}
    </h3>
    <p v-if="error" class="portal-error mt-3" role="alert">{{ parseApiError(error).text }}</p>
    <p v-else-if="pending && !data" role="status" class="mt-3 text-sm">Loading licence terms…</p>
    <template v-else-if="data">
      <p v-if="!data.terms.length" class="mt-3 text-sm text-casepacket-muted">
        No paid licence or staff grant is on record.
      </p>
      <ul v-else class="mt-3 divide-y divide-casepacket-rule">
        <li v-for="term in data.terms" :key="term.id" class="py-2 text-sm">
          {{ term.source === 'purchase' ? 'Purchased' : 'Staff grant' }} · {{ term.seatQuantity }}
          {{ term.seatQuantity === 1 ? 'seat' : 'seats' }} · {{ formatDateTime(term.startsAt) }} to
          {{ formatDateTime(term.endsAt) }} IST
          <span v-if="term.revokedAt"> · Revoked</span>
          <span v-else-if="term.reason === 'Ended by verified purchase'"> · Ended by purchase</span>
        </li>
      </ul>
      <component :is="embedded ? 'details' : 'div'" class="mt-4">
        <summary v-if="embedded" class="cursor-pointer rounded-sm text-sm font-semibold">
          {{ terms.length ? 'Manage licence terms' : 'Grant a licence term' }}
        </summary>
        <form
          v-if="!reviewing"
          class="mt-4 grid gap-3"
          :class="embedded ? 'sm:max-w-sm' : 'staff-term-form'"
          @submit.prevent="preview"
        >
          <label class="grid gap-1 text-sm"
            >Action
            <select v-model="action" class="portal-input">
              <option value="grant">Grant a term</option>
              <option v-if="terms.length" value="revise">
                {{ personal ? 'Change dates' : 'Change dates or seats' }}
              </option>
              <option v-if="terms.length" value="revoke">Revoke a term</option>
            </select>
          </label>
          <label v-if="action !== 'grant'" class="grid gap-1 text-sm"
            >Term
            <select v-model="previousId" class="portal-input" required>
              <option disabled value="">Select a term</option>
              <option v-for="term in terms" :key="term.id" :value="term.id">
                {{ formatDateTime(term.startsAt) }} · {{ term.seatQuantity }}
                {{ term.seatQuantity === 1 ? 'seat' : 'seats' }}
              </option>
            </select>
          </label>
          <template v-if="action !== 'revoke'">
            <label v-if="!personal" class="grid gap-1 text-sm"
              >Seats
              <input
                v-model="quantity"
                class="portal-input"
                type="number"
                min="1"
                max="100"
                required
            /></label>
            <label class="grid gap-1 text-sm"
              >Start in your device time zone
              <input v-model="starts" class="portal-input" type="datetime-local" required
            /></label>
            <label class="grid gap-1 text-sm"
              >End in your device time zone
              <input v-model="ends" class="portal-input" type="datetime-local" required
            /></label>
            <label class="grid gap-1 text-sm"
              >Reference <input v-model="reference" class="portal-input" maxlength="80" required
            /></label>
          </template>
          <label class="grid gap-1 text-sm"
            >Reason
            <input v-model="reason" class="portal-input" minlength="3" maxlength="500" required
          /></label>
          <button type="submit" class="portal-button-secondary justify-self-start">
            Review change
          </button>
        </form>
        <div
          v-else
          class="mt-4 rounded-md border border-casepacket-rule bg-casepacket-surface p-4 text-sm"
        >
          <p v-if="action === 'revoke' && previous">
            Revoke the term with {{ previous.seatQuantity }}
            {{ previous.seatQuantity === 1 ? 'seat' : 'seats' }} ending
            {{ formatDateTime(previous.endsAt) }} IST.
          </p>
          <p v-else>
            {{ reviewedSeats }} {{ reviewedSeats === 1 ? 'seat' : 'seats' }} from
            {{ formatDateTime(new Date(starts)) }} to {{ formatDateTime(new Date(ends)) }} IST.
          </p>
          <p class="mt-2 break-words">{{ reason }}</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              class="portal-button-secondary"
              :disabled="submitting"
              @click="reviewing = false"
            >
              Edit
            </button>
            <button type="button" class="portal-button" :disabled="submitting" @click="submit">
              Confirm {{ action === 'revoke' ? 'revocation' : 'licence term' }}
            </button>
          </div>
        </div>
        <p v-if="problem" class="portal-error mt-3" role="alert">{{ problem }}</p>
      </component>
      <p v-if="notice" class="portal-notice mt-3" role="status">{{ notice }}</p>
    </template>
  </section>
</template>
