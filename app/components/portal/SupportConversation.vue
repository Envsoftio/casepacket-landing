<script setup lang="ts">
import { ArrowLeft, Ticket, MessagesSquare } from '@lucide/vue'
import { parseApiError } from '~/utils/api-error'
import { supportCategoryLabel, supportStatusLabel } from '~/utils/support-labels'
const props = defineProps<{ apiPath: string; staff?: boolean; backTo: string; backLabel: string }>()
type Conversation = {
  ticket: {
    id: string
    subject: string
    category: string
    status: string
    accountName?: string
    creatorEmail?: string
    createdAt: number
    updatedAt: number
  }
  messages: {
    id: string
    authorType: string
    body: string
    submissionKey: string | null
    createdAt: number
  }[]
  hasMoreMessages: boolean
}
const { data, error, pending, refresh } = useDashboardFetch<Conversation>(() => props.apiPath, {
  watch: [() => props.apiPath],
})
const body = ref(''),
  key = ref(crypto.randomUUID()),
  busy = ref(false),
  replyError = ref(''),
  uncertain = ref(false)
const status = ref('')
const earlier = ref<Conversation['messages']>([])
const hasEarlier = ref(false)
const loadingEarlier = ref(false)
const historyError = ref('')
watch(
  [() => props.apiPath, data],
  () => {
    earlier.value = []
    hasEarlier.value = !!data.value?.hasMoreMessages
    historyError.value = ''
  },
  { immediate: true },
)
async function loadEarlier() {
  const current = data.value
  const path = props.apiPath
  const before = (earlier.value[0] ?? current?.messages[0])?.id
  if (!current || !before || loadingEarlier.value) return
  loadingEarlier.value = true
  historyError.value = ''
  try {
    const page = await $fetch<Conversation>(path, { query: { before } })
    if (current !== data.value || path !== props.apiPath) return
    earlier.value = [...page.messages, ...earlier.value]
    hasEarlier.value = page.hasMoreMessages
  } catch (error) {
    if (current === data.value) historyError.value = parseApiError(error).text
  } finally {
    loadingEarlier.value = false
  }
}
watch(
  () => data.value?.ticket.status,
  (value) => {
    if (value) status.value = value
  },
  { immediate: true },
)
async function reply() {
  if (busy.value || uncertain.value) return
  busy.value = true
  replyError.value = ''
  try {
    await $fetch(`${props.apiPath}/replies`, {
      method: 'POST',
      body: { body: body.value, submissionKey: key.value },
    })
    body.value = ''
    key.value = crypto.randomUUID()
    await refresh()
  } catch (cause) {
    const problem = parseApiError(cause)
    uncertain.value = problem.ambiguous
    replyError.value = uncertain.value
      ? `${problem.text} Check this conversation before sending again.`
      : problem.text
  } finally {
    busy.value = false
  }
}
async function checkConversation() {
  if (busy.value) return
  busy.value = true
  try {
    await refresh()
    if (error.value) {
      replyError.value = parseApiError(error.value).text
      return
    }
    if (data.value?.messages.some((message) => message.submissionKey === key.value)) {
      body.value = ''
      key.value = crypto.randomUUID()
      replyError.value = ''
    } else
      replyError.value = 'The reply is not visible yet. You can retry with the same submission.'
    uncertain.value = false
  } catch (cause) {
    replyError.value = parseApiError(cause).text
  } finally {
    busy.value = false
  }
}
async function changeStatus() {
  if (busy.value || !data.value || !status.value || status.value === data.value.ticket.status)
    return
  busy.value = true
  replyError.value = ''
  try {
    await $fetch(`${props.apiPath}/status`, {
      method: 'PATCH',
      body: { status: status.value, expectedUpdatedAt: data.value.ticket.updatedAt },
    })
    await refresh()
  } catch (cause) {
    if (parseApiError(cause).status === 409) {
      await refresh()
      status.value = data.value?.ticket.status ?? ''
      replyError.value =
        'This conversation changed. Review the latest messages before changing its status.'
    } else replyError.value = `${parseApiError(cause).text} Refresh to check the current status.`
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
    :title="error ? 'Ticket unavailable' : data?.ticket.subject || 'Support ticket'"
  >
    <template v-if="data && !error" #description>
      <div class="support-conversation-meta">
        <span
          :class="
            staff
              ? [
                  'ui-badge',
                  {
                    'ui-status--info': ['open', 'awaiting_customer'].includes(data.ticket.status),
                    'ui-status--warning': data.ticket.status === 'awaiting_support',
                    'ui-status--success': data.ticket.status === 'resolved',
                  },
                ]
              : ['customer-status', 'caption-3', `ticket-${data.ticket.status}`]
          "
        >
          {{ supportStatusLabel(data.ticket.status) }}
        </span>
        <span>{{ supportCategoryLabel(data.ticket.category) }}</span>
        <span
          >Created
          <NuxtTime
            time-zone="Asia/Kolkata"
            locale="en-IN"
            :datetime="data.ticket.createdAt"
            date-style="medium"
        /></span>
      </div>
    </template>
    <div class="portal-content" :class="staff ? 'staff-page' : 'customer-content customer-page'">
      <NuxtLink :to="backTo" class="ui-action-link"
        ><ArrowLeft :size="16" aria-hidden="true" />{{ backLabel }}</NuxtLink
      >
      <div v-if="error" role="alert">
        <p class="portal-error mt-4">{{ parseApiError(error).text }}</p>
        <button class="portal-button-secondary mt-4" @click="refresh()">Try again</button>
      </div>
      <div v-else-if="pending && !data" role="status">Loading conversation…</div>
      <div v-else-if="data" :class="staff ? 'staff-detail-grid' : 'customer-conversation'">
        <aside v-if="staff" class="ui-card staff-summary" aria-labelledby="staff-ticket-details">
          <h2 id="staff-ticket-details" class="staff-title">
            <Ticket :size="20" aria-hidden="true" /> Ticket details
          </h2>
          <dl class="staff-summary-list mt-4">
            <div>
              <dt>Account</dt>
              <dd>{{ data.ticket.accountName }}</dd>
            </div>
            <div>
              <dt>Customer email</dt>
              <dd>{{ data.ticket.creatorEmail }}</dd>
            </div>
          </dl>
          <form
            class="mt-5 grid gap-3 border-t border-casepacket-rule pt-4"
            @submit.prevent="changeStatus"
          >
            <div>
              <label class="portal-label" for="ticket-status">Status</label
              ><CasePacketSelect
                id="ticket-status"
                v-model="status"
                class="portal-input"
                :options="['open', 'awaiting_support', 'awaiting_customer', 'resolved', 'closed']"
              />
            </div>
            <button
              class="ui-button ui-button--secondary"
              :disabled="busy || !status || status === data.ticket.status"
            >
              Update status
            </button>
          </form>
        </aside>
        <div :class="staff ? 'staff-detail-main ui-card staff-thread' : 'ui-card customer-chat'">
          <section
            aria-label="Conversation"
            :class="staff ? 'staff-thread-messages' : 'support-thread'"
          >
            <h2 :class="staff ? 'staff-title' : 'title-3'">
              <MessagesSquare :size="20" aria-hidden="true" />Conversation
            </h2>
            <button
              v-if="hasEarlier"
              type="button"
              class="ui-button ui-button--secondary mt-3"
              :disabled="loadingEarlier"
              @click="loadEarlier"
            >
              {{ loadingEarlier ? 'Loading…' : 'Load earlier messages' }}
            </button>
            <p v-if="historyError" role="alert" class="portal-error">{{ historyError }}</p>
            <TransitionGroup
              tag="ol"
              name="motion-message"
              class="space-y-4"
              :class="{ 'mt-4 support-messages': !staff }"
            >
              <li
                v-for="message in [...earlier, ...data.messages]"
                :key="message.id"
                :class="staff ? 'staff-message' : 'support-message'"
                :data-author="message.authorType"
              >
                <span class="ui-avatar" aria-hidden="true">
                  {{ message.authorType === 'staff' ? 'S' : staff ? 'C' : 'Y' }}
                </span>
                <div :class="staff ? 'staff-message-body' : 'customer-chat-message'">
                  <p class="text-sm font-semibold">
                    {{ message.authorType === 'staff' ? 'Support' : staff ? 'Customer' : 'You' }}
                    <span class="font-normal text-casepacket-muted"
                      ><template v-if="staff">· </template
                      ><NuxtTime
                        time-zone="Asia/Kolkata"
                        locale="en-IN"
                        :datetime="message.createdAt"
                        date-style="medium"
                        time-style="medium"
                    /></span>
                  </p>
                  <p class="mt-3 whitespace-pre-wrap break-words text-sm">{{ message.body }}</p>
                </div>
              </li>
            </TransitionGroup>
          </section>
          <form
            v-if="!['resolved', 'closed'].includes(data.ticket.status)"
            :class="staff ? 'staff-reply' : 'support-reply'"
            @submit.prevent="reply"
          >
            <label class="portal-label" for="ticket-reply">Reply</label
            ><CasePacketField>
              <textarea
                id="ticket-reply"
                v-model="body"
                :readonly="busy || uncertain"
                class="portal-input"
                :class="{ 'min-h-36': !staff }"
                aria-describedby="reply-privacy"
                required
                maxlength="10000"
              />
            </CasePacketField>
            <p id="reply-privacy" class="mt-1 text-xs text-casepacket-muted">
              Replies are visible to the ticket creator and support staff. Keep case files and
              confidential matter details out of replies.
            </p>
            <p v-if="replyError" role="alert" class="portal-error mt-4">{{ replyError }}</p>
            <div :class="staff ? 'staff-reply-actions' : 'customer-chat-actions'">
              <button class="ui-button ui-button--primary" :disabled="busy || uncertain">
                {{ busy ? 'Sending…' : 'Send reply' }}</button><button
                v-if="uncertain"
                type="button"
                class="ui-button ui-button--secondary"
                @click="checkConversation"
              >
                Check conversation
              </button>
            </div>
          </form>
          <p
            v-else
            class="text-sm text-casepacket-muted"
            :class="staff ? 'staff-reply' : 'support-reply'"
          >
            This ticket is {{ data.ticket.status }}. Replies are unavailable.
          </p>
          <p
            v-if="replyError && ['resolved', 'closed'].includes(data.ticket.status)"
            role="alert"
            class="portal-error mt-4"
          >
            {{ replyError }}
          </p>
          <p v-if="pending" role="status" class="mt-4 px-4 pb-4 text-sm">
            Refreshing conversation…
          </p>
        </div>
      </div>
    </div>
  </NuxtLayout>
</template>
