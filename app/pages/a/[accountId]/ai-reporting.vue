<script setup lang="ts">
import { formatDateTime } from '~/utils/format-date'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo(
  'Usage reporting',
  'View installation activity and delete usage reports for your CasePacket account.',
)

const route = useRoute()
const url = `/api/accounts/${String(route.params.accountId)}/ai-reporting` as const
const { data, error, pending, refresh } = useDashboardFetch(url)
const busy = ref(false)
const confirmDelete = ref(false)
const problem = ref('')
const notice = ref('')

async function deleteReports() {
  if (busy.value) return
  busy.value = true
  problem.value = ''
  notice.value = ''
  try {
    await $fetch(url, { method: 'POST', body: { action: 'delete' } })
    confirmDelete.value = false
    notice.value = 'Your usage reports were deleted.'
    await refresh()
  } catch (error) {
    problem.value = parseApiError(error).text
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <NuxtLayout
    name="portal"
    title="Usage reporting"
    description="Manage Usage reporting for this account."
    :loading="pending && !data"
    :pending="pending"
  >
    <div class="portal-content customer-content customer-page">
      <p v-if="error" class="portal-error" role="alert">
        {{ parseApiError(error).text }}
        <button class="portal-link ml-2" type="button" @click="refresh()">Try again</button>
      </p>
      <section
        v-else-if="data"
        class="ui-card usage-reporting-panel"
        aria-labelledby="reporting-installations"
      >
        <h2 id="reporting-installations" class="title-3">Your desktop installations</h2>
        <p v-if="!data.installations.length" class="ui-empty mt-3">
          You have no Usage reporting installations for this account.
        </p>
        <template v-else>
          <div class="ui-table-scroll mt-4" tabindex="0">
            <table class="ui-table text-sm" aria-labelledby="reporting-installations">
              <thead>
                <tr>
                  <th scope="col">Installation</th>
                  <th scope="col">Last reported</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="installation in data.installations" :key="installation.id">
                  <td class="font-semibold">Installation {{ installation.id.slice(0, 8) }}</td>
                  <td>
                    {{
                      installation.lastReport
                        ? `Last reported ${formatDateTime(installation.lastReport)} IST`
                        : 'No report on record'
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <p class="usage-reporting-note text-sm">
          Signed-in desktops report when the app is in use, selected actions such as document
          imports and bundle submissions, AI feature usage and setup diagnostics. Newer versions
          also report the number of input and generated tokens for measured local AI runs. These
          reports are linked to your installation and account. They exclude prompts, answers, files
          and case details. Reports never include names or file contents. They include the app
          version, the first time the app opened if known, counts of matters, documents, pages and
          bundles, and whether bundle builds, text recognition (OCR) and imports worked. Failures
          use fixed reasons. Only super administrators can see usage by person. We log each view. We
          keep daily activity for up to 365 days and all-time counts and first and last dates until
          you delete your reports or the account is deleted.
        </p>
        <p class="usage-reporting-note text-sm">
          Deleting clears the usage reports, counts and daily summaries held by CasePacket. Future
          activity continues to be reported.
        </p>
        <p v-if="problem" class="portal-error mt-4" role="alert">{{ problem }}</p>
        <p v-if="notice" class="portal-notice mt-4" role="status">{{ notice }}</p>
        <div class="customer-form-actions mt-4">
          <button
            v-if="data.installations.length && !confirmDelete"
            type="button"
            class="ui-button ui-button--danger"
            :disabled="busy"
            @click="confirmDelete = true"
          >
            Delete my usage reports
          </button>
          <template v-if="confirmDelete">
            <button
              type="button"
              class="ui-button ui-button--danger"
              :disabled="busy"
              @click="deleteReports()"
            >
              Confirm deletion
            </button>
            <button
              type="button"
              class="ui-button ui-button--secondary"
              :disabled="busy"
              @click="confirmDelete = false"
            >
              Keep my reports
            </button>
          </template>
        </div>
      </section>
    </div>
  </NuxtLayout>
</template>
