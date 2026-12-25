<script setup lang="ts">
import { Globe, MailX, Settings2 } from '@lucide/vue'
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Email domains', 'Manage email domain rules.')
const { data, error, pending, refresh } = useDashboardFetch('/api/internal/email-domains')
const domain = ref('')
const action = ref('block')
const reason = ref('')
const busy = ref(false)
const feedback = ref('')
const failure = ref('')
const review = ref(false)
async function submit() {
  if (busy.value || !review.value) return
  review.value = false
  busy.value = true
  feedback.value = ''
  failure.value = ''
  try {
    await $fetch('/api/internal/email-domains', {
      method: 'POST',
      body: { domain: domain.value, action: action.value, reason: reason.value },
    })
    feedback.value = action.value === 'remove' ? 'Domain rule removed.' : 'Domain rule saved.'
    domain.value = reason.value = ''
    await refresh()
  } catch (cause) {
    failure.value = parseApiError(cause).text
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <NuxtLayout name="portal" title="Email domains" :loading="pending && !data" :pending="pending">
    <div class="portal-content staff-page space-y-8">
      <p v-if="error" class="portal-error" role="alert">
        {{ parseApiError(error).text }}
        <button type="button" class="ui-action-link ml-2" :disabled="pending" @click="refresh()">
          Try again
        </button>
      </p>
      <div v-if="data" class="staff-detail-grid">
        <form class="ui-card staff-summary space-y-3" @submit.prevent="!busy && (review = true)">
          <h2 class="staff-title">
            <Settings2 :size="20" aria-hidden="true" /> Change a domain rule
          </h2>
          <PortalAuthField id="domain-rule-domain" v-model="domain" label="Domain" required />
          <div>
            <label for="domain-rule-action" class="portal-label">Action</label>
            <select id="domain-rule-action" v-model="action" class="portal-input">
              <option value="block">Block</option>
              <option value="allow">Allow</option>
              <option value="remove">Remove rule</option>
            </select>
          </div>
          <PortalAuthField
            id="domain-rule-reason"
            v-model="reason"
            label="Reason"
            required
            maxlength="300"
          />
          <p v-if="failure" class="portal-error" role="alert">{{ failure }}</p>
          <p v-if="feedback" class="portal-notice" role="status">{{ feedback }}</p>
          <button class="ui-button ui-button--primary" :disabled="busy">Save change</button>
        </form>
        <ActionReview
          v-if="review"
          title="Change email domain rule?"
          confirm-label="Confirm change"
          @cancel="review = false"
          @confirm="submit"
        >
          {{
            action === 'remove' ? 'Remove the override for' : action === 'block' ? 'Block' : 'Allow'
          }}
          {{ domain.trim() }}.
          {{
            action === 'remove'
              ? 'The default domain policy will apply again.'
              : 'This affects new signups and invitations using this domain.'
          }}
        </ActionReview>
        <div class="staff-detail-main staff-stack">
          <section class="space-y-3" aria-labelledby="domain-rules-heading">
            <h2 id="domain-rules-heading" class="staff-title">
              <Globe :size="20" aria-hidden="true" /> Domain rules
            </h2>
            <p v-if="!data.rules.length" class="text-sm text-casepacket-muted">
              No staff rules yet.
            </p>
            <div v-else class="ui-table-scroll staff-table-wrap" tabindex="0">
              <table class="ui-table staff-domains" aria-labelledby="domain-rules-heading">
                <thead>
                  <tr>
                    <th scope="col">Domain</th>
                    <th scope="col">Action</th>
                    <th scope="col">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="rule in data.rules" :key="String(rule.domain)">
                    <td class="font-semibold">{{ rule.domain }}</td>
                    <td>
                      <span
                        class="ui-badge"
                        :class="rule.rule === 'block' ? 'ui-status--warning' : 'ui-status--success'"
                        >{{ rule.rule }}</span
                      >
                    </td>
                    <td>{{ rule.reason }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <section class="space-y-3" aria-labelledby="domain-refusals-heading">
            <h2 id="domain-refusals-heading" class="staff-title">
              <MailX :size="20" aria-hidden="true" /> Refusals in the last 30 days
            </h2>
            <p v-if="!data.refusals.length" class="text-sm text-casepacket-muted">
              No refusals recorded.
            </p>
            <div v-else class="ui-table-scroll staff-table-wrap" tabindex="0">
              <table class="ui-table staff-domains" aria-labelledby="domain-refusals-heading">
                <thead>
                  <tr>
                    <th scope="col">Domain</th>
                    <th scope="col">Reason</th>
                    <th scope="col" class="ui-table__number">Count</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="refusal in data.refusals" :key="`${refusal.domain}-${refusal.reason}`">
                    <td class="font-semibold">{{ refusal.domain }}</td>
                    <td>
                      {{
                        refusal.reason === 'temporary' ? 'Temporary domain' : 'Cannot receive mail'
                      }}
                    </td>
                    <td class="ui-table__number">
                      <span class="sm:hidden">Count </span>{{ refusal.count }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  </NuxtLayout>
</template>
