<script setup lang="ts">
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Email domains', 'Manage email domain rules.')
const { data, error, pending, refresh } = useDashboardFetch('/api/internal/email-domains')
const domain = ref('')
const action = ref('block')
const reason = ref('')
const busy = ref(false)
const feedback = ref('')
const failure = ref('')
async function submit() {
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
  <NuxtLayout name="portal" title="Email domains" :pending="pending">
    <div class="portal-content space-y-8">
      <p v-if="error" class="portal-error" role="alert">{{ parseApiError(error).text }}</p>
      <template v-if="data">
        <form class="max-w-lg space-y-3" @submit.prevent="submit">
          <h2 class="title-3">Change a domain rule</h2>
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
          <button class="portal-button" :disabled="busy">Save change</button>
        </form>
        <section class="space-y-3">
          <h2 class="title-3">Domain rules</h2>
          <p v-if="!data.rules.length" class="text-sm text-casepacket-muted">No staff rules yet.</p>
          <ul v-else class="divide-y divide-casepacket-rule">
            <li v-for="rule in data.rules" :key="String(rule.domain)" class="py-3">
              <strong>{{ rule.domain }}</strong> · {{ rule.rule }}
              <p class="text-sm text-casepacket-muted">{{ rule.reason }}</p>
            </li>
          </ul>
        </section>
        <section class="space-y-3">
          <h2 class="title-3">Refusals in the last 30 days</h2>
          <p v-if="!data.refusals.length" class="text-sm text-casepacket-muted">
            No refusals recorded.
          </p>
          <ul v-else class="divide-y divide-casepacket-rule">
            <li
              v-for="refusal in data.refusals"
              :key="`${refusal.domain}-${refusal.reason}`"
              class="flex flex-wrap justify-between gap-3 py-3"
            >
              <strong>{{ refusal.domain }}</strong>
              <span
                >{{ refusal.reason === 'temporary' ? 'Temporary domain' : 'Cannot receive mail' }} ·
                {{ refusal.count }}</span
              >
            </li>
          </ul>
        </section>
      </template>
    </div>
  </NuxtLayout>
</template>
