<script setup lang="ts">
import { Ticket, MessageSquarePlus } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
import { supportCategoryLabel, supportStatusLabel } from '~/utils/support-labels'
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Support', 'Open and manage support tickets for your CasePacket account.')
const route = useRoute()
const router = useRouter()
const accountId = computed(() => String(route.params.accountId))
const page = ref(1)
const { data, error, pending, refresh } = useDashboardFetch<{
  tickets: { id: string; subject: string; category: string; status: string; updatedAt: number }[]
  hasMore: boolean
}>(() => `/api/accounts/${accountId.value}/tickets`, { query: { page }, watch: [accountId, page] })
const category = ref('question'),
  subject = ref(''),
  body = ref('')
const busy = ref(false),
  formError = ref(''),
  uncertain = ref(false)
const key = ref(crypto.randomUUID())
async function create() {
  if (busy.value || uncertain.value) return
  const submittedAccountId = accountId.value,
    submittedPath = route.path
  busy.value = true
  formError.value = ''
  try {
    const result = await $fetch<{ ticketId: string }>(
      `/api/accounts/${submittedAccountId}/tickets`,
      {
        method: 'POST',
        body: {
          category: category.value,
          subject: subject.value,
          body: body.value,
          submissionKey: key.value,
        },
      },
    )
    if (router.currentRoute.value.path === submittedPath)
      await navigateTo(`/a/${submittedAccountId}/tickets/${result.ticketId}`)
  } catch (cause) {
    const problem = parseApiError(cause)
    if (problem.ambiguous) uncertain.value = true
    formError.value = problem.ambiguous
      ? `${problem.text} Check your ticket list before sending again.`
      : problem.text
  } finally {
    busy.value = false
  }
}
async function checkTickets() {
  if (busy.value) return
  busy.value = true
  try {
    await refresh()
    if (error.value) {
      formError.value = parseApiError(error.value).text
      return
    }
    // Keep the key and payload: the creation may have committed outside this page of results.
    uncertain.value = false
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Support"
    description="Tickets are visible only to you and support staff."
  >
    <div class="portal-content customer-content customer-page">
      <div v-if="data?.tickets.length" class="portal-page-actions support-jump">
        <a href="#contact-support-heading" class="ui-button ui-button--secondary"
          >Contact support</a
        >
      </div>
      <div class="support-layout">
        <section class="support-inbox" aria-labelledby="tickets-heading">
          <h2 id="tickets-heading" class="title-3">
            <Ticket :size="20" aria-hidden="true" />Your tickets
          </h2>
          <div v-if="error" role="alert" class="customer-section">
            <p class="portal-error">{{ parseApiError(error).text }}</p>
            <button class="ui-button ui-button--secondary customer-retry" @click="refresh()">
              Try again
            </button>
          </div>
          <div v-else class="support-ticket-list" aria-live="polite">
            <div
              v-if="pending && !data"
              class="customer-loading-panel"
              role="status"
              aria-busy="true"
            >
              <span class="sr-only">Loading tickets</span>
            </div>
            <div v-else-if="!data?.tickets.length" class="support-empty">
              <h3 class="title-4">No tickets yet</h3>
              <p class="body-6">
                Send a request using the contact form. Your conversations will appear here.
              </p>
            </div>
            <div v-else class="ui-table-scroll customer-ticket-table" tabindex="0">
              <table class="ui-table text-sm" aria-labelledby="tickets-heading">
                <thead>
                  <tr>
                    <th scope="col">Ticket</th>
                    <th scope="col">Status</th>
                    <th scope="col">Updated</th>
                  </tr>
                </thead>
                <TransitionGroup tag="tbody" name="motion-row">
                  <tr v-for="ticket in data.tickets" :key="ticket.id">
                    <td>
                      <NuxtLink
                        class="ui-data-link wrap-anywhere"
                        :to="`/a/${accountId}/tickets/${ticket.id}`"
                        >{{ ticket.subject }}</NuxtLink
                      >
                      <span class="ui-table__detail">{{
                        supportCategoryLabel(ticket.category)
                      }}</span>
                    </td>
                    <td>
                      <span
                        class="customer-status ui-badge caption-3"
                        :class="`ticket-${ticket.status}`"
                      >
                        {{ supportStatusLabel(ticket.status) }}
                      </span>
                    </td>
                    <td>
                      <span class="ticket-date-label">Updated </span>
                      <NuxtTime
                        time-zone="Asia/Kolkata"
                        locale="en-IN"
                        :datetime="ticket.updatedAt"
                        month="short"
                        day="numeric"
                        year="numeric"
                      />
                    </td>
                  </tr>
                </TransitionGroup>
              </table>
            </div>
            <nav
              v-if="data && (page > 1 || data.hasMore)"
              aria-label="Ticket pages"
              class="ui-pagination support-pagination body-6"
            >
              <button
                class="ui-button ui-button--secondary"
                :disabled="page === 1 || pending"
                @click="page--"
              >
                Previous
              </button>
              <span>Page {{ page }}</span>
              <button
                class="ui-button ui-button--secondary"
                :disabled="!data.hasMore || pending"
                @click="page++"
              >
                Next
              </button>
            </nav>
          </div>
        </section>
        <form
          class="support-compose"
          aria-labelledby="contact-support-heading"
          @submit.prevent="create"
        >
          <h2 id="contact-support-heading" class="title-3" tabindex="-1">
            <MessageSquarePlus :size="20" aria-hidden="true" />Contact support
          </h2>
          <div class="support-fields">
            <div class="customer-field">
              <label for="ticket-category" class="title-4">Category</label>
              <CasePacketSelect
                id="ticket-category"
                v-model="category"
                :disabled="busy || uncertain"
                class="portal-input"
                :options="['question', 'bug', 'billing', 'feedback']"
              />
            </div>
            <div class="customer-field">
              <label for="ticket-subject" class="title-4">Subject</label>
              <CasePacketField
                ><input
                  id="ticket-subject"
                  v-model="subject"
                  :disabled="busy || uncertain"
                  class="portal-input"
                  required
                  maxlength="120"
              /></CasePacketField>
            </div>
            <div class="customer-field">
              <label for="ticket-body" class="title-4">Description</label>
              <CasePacketField>
                <textarea
                  id="ticket-body"
                  v-model="body"
                  :disabled="busy || uncertain"
                  class="portal-input"
                  aria-describedby="ticket-privacy"
                  required
                  maxlength="10000"
                />
              </CasePacketField>
              <p id="ticket-privacy" class="customer-muted caption-5">
                Up to 10,000 characters. Do not include documents or private matter content.
              </p>
            </div>
            <p v-if="formError" role="alert" class="portal-error">{{ formError }}</p>
            <div class="customer-form-actions">
              <button
                class="ui-button ui-button--primary"
                :disabled="busy || uncertain"
                :aria-busy="busy"
              >
                {{ busy ? 'Sending…' : 'Send ticket' }}
              </button>
              <button
                v-if="uncertain"
                type="button"
                class="portal-link body-6"
                @click="checkTickets"
              >
                Check tickets
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  </NuxtLayout>
</template>
