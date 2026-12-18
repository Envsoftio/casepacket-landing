<script setup lang="ts">
import { aiFeatureLabels as featureLabels } from '~/utils/ai-feature-labels'
import { parseApiError } from '~/utils/api-error'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('AI models', 'Manage local AI model downloads for CasePacket.')

const { data, error, refresh, pending } = useDashboardFetch('/api/internal/ai-models')
const ocrPending = ref(false)
const ocrError = ref('')
const reviewOcr = ref<{ control: 'download' | 'execution'; enabled: boolean }>()
async function changeOcrRecovery() {
  if (!reviewOcr.value || ocrPending.value) return
  const { control, enabled } = reviewOcr.value
  reviewOcr.value = undefined
  ocrPending.value = true
  ocrError.value = ''
  try {
    await $fetch('/api/internal/ai-models', {
      method: 'POST',
      body: { action: 'ocr_recovery_policy', control, enabled },
    })
    await refresh()
  } catch (error) {
    ocrError.value = parseApiError(error).text
  } finally {
    ocrPending.value = false
  }
}
const reportDays = ref('30')
const reportPage = ref(1)
const reportInstallation = ref('')
const reportDetailHeading = useTemplateRef<HTMLElement>('reportDetailHeading')
const reportAccount = ref<{ id: string; name: string } | null>(null)
const reportFeature = ref('')
const reportModel = ref('')
const reportRelease = ref('')
const reportPlatform = ref('')
const reportState = ref('')
const {
  data: reports,
  error: reportError,
  pending: reportsPending,
  execute: viewReports,
} = useDashboardFetch('/api/internal/ai-reporting', {
  immediate: false,
  server: false,
  query: computed(() => ({
    scope: 'installations',
    days: reportDays.value,
    page: reportPage.value,
    installation: reportInstallation.value || undefined,
    account: reportAccount.value?.id,
    feature: reportFeature.value || undefined,
    model: reportModel.value || undefined,
    release: reportRelease.value.trim() || undefined,
    platform: reportPlatform.value || undefined,
    state: reportState.value || undefined,
  })),
  watch: false,
})
const {
  data: usage,
  error: usageError,
  pending: usagePending,
  execute: viewUsage,
} = useDashboardFetch('/api/internal/ai-analytics', {
  immediate: false,
  server: false,
  watch: false,
  query: computed(() => ({ days: reportDays.value })),
})
function loadReports(reset = false) {
  if (reset) {
    reportPage.value = 1
    reportInstallation.value = ''
  }
  return Promise.all([viewUsage(), viewReports()])
}
const reportLabels: Record<string, string> = {
  installed: 'Installed',
  removed: 'Removed',
  test_passed: 'Test passed',
  test_failed: 'Test failed',
  resource_wait: 'Waiting for resources',
}
const modelFilters = computed(() =>
  Object.fromEntries(
    (data.value?.models ?? [])
      .filter(({ tier }) => tier)
      .map(({ id, displayName }) => [id, displayName]),
  ),
)
async function reportDetails(id: string) {
  reportInstallation.value = reportInstallation.value === id ? '' : id
  await viewReports()
  if (reportInstallation.value === id && reports.value?.detail && !reportError.value) {
    await nextTick()
    reportDetailHeading.value?.focus()
  }
}
function filterReports() {
  reportPage.value = 1
  reportInstallation.value = ''
  void viewReports()
}
function filterReportsByAccount(account: typeof reportAccount.value) {
  reportAccount.value = account
  filterReports()
}
function pageReports(offset: number) {
  reportPage.value = Math.max(1, reportPage.value + offset)
  reportInstallation.value = ''
  void viewReports()
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="AI models"
    description="Manage approved models and review desktop reports."
  >
    <div class="portal-content staff-page">
      <div v-if="error" role="alert" class="portal-error">
        {{ parseApiError(error).text }}
        <button type="button" class="ui-action-link ml-2" @click="refresh()">Try again</button>
      </div>
      <PortalAiModelRegistry
        v-else-if="data"
        :models="data.models"
        :variants="data.variants"
        :solo-approval="data.soloApproval"
        :refresh="refresh"
      />
      <section v-if="data?.ocrRecovery" class="ui-card mt-6" aria-labelledby="ocr-recovery-heading">
        <h2 id="ocr-recovery-heading" class="text-xl font-semibold">Better scan search</h2>
        <p class="mt-1 text-sm text-casepacket-muted">
          Helps users find more text in faint Hindi and English scans. It runs on supported Windows
          PCs and Macs, and the scans stay on the user's device.
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-between gap-4">
          <p class="text-sm">
            Downloads are {{ data.ocrRecovery.download_enabled ? 'allowed' : 'paused' }}. People who
            already downloaded it can keep using it if use is allowed.
          </p>
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="ocrPending"
            @click="
              reviewOcr = { control: 'download', enabled: !data.ocrRecovery.download_enabled }
            "
          >
            {{ data.ocrRecovery.download_enabled ? 'Pause downloads' : 'Allow downloads' }}
          </button>
        </div>
        <div class="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p class="text-sm">
              Better scan search is {{ data.ocrRecovery.execution_enabled ? 'on' : 'paused' }} for
              users who have downloaded it.
            </p>
            <p class="text-sm text-casepacket-muted">
              Installed copies can keep working offline if use was allowed at their last online
              check. If you pause use, each device gets the change the next time it checks online.
            </p>
          </div>
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="ocrPending"
            @click="
              reviewOcr = { control: 'execution', enabled: !data.ocrRecovery.execution_enabled }
            "
          >
            {{ data.ocrRecovery.execution_enabled ? 'Pause use' : 'Allow use' }}
          </button>
        </div>
        <ActionReview
          v-if="reviewOcr"
          title="Change better scan search for all users?"
          confirm-label="Confirm change"
          @cancel="reviewOcr = undefined"
          @confirm="changeOcrRecovery"
        >
          {{ reviewOcr.enabled ? 'Allow' : 'Pause' }}
          {{ reviewOcr.control === 'download' ? 'downloads' : 'use on installed devices' }}.
          {{
            reviewOcr.control === 'download'
              ? 'This does not change whether existing copies can run.'
              : 'Devices receive this change at their next online check.'
          }}
        </ActionReview>
        <p v-if="ocrError" role="alert" class="portal-error mt-4">{{ ocrError }}</p>
      </section>
      <section class="ui-card mt-6" aria-labelledby="ai-report-heading">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 id="ai-report-heading" class="text-xl font-semibold">App and AI usage</h2>
            <p class="mt-1 text-sm text-casepacket-muted">
              Desktop activity, AI feature usage and model diagnostics from signed in workspaces.
            </p>
          </div>
          <button
            type="button"
            class="ui-button ui-button--secondary"
            :disabled="reportsPending || usagePending"
            @click="loadReports()"
          >
            {{
              reportsPending || usagePending
                ? 'Loading…'
                : reports
                  ? 'Refresh reports'
                  : 'View reports'
            }}
          </button>
        </div>
        <p v-if="reportError" role="alert" class="portal-error mt-4">
          {{ parseApiError(reportError).text }}
        </p>
        <template v-if="reports">
          <div class="mt-4 flex flex-wrap items-center gap-4 text-sm">
            <label>
              Reporting period
              <select class="ui-input" v-model="reportDays" @change="loadReports(true)">
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
              </select>
            </label>
            <p v-if="usage && usage.days === Number(reportDays) && !usageError">
              All accounts · Refreshed
              <NuxtTime
                time-zone="Asia/Kolkata"
                locale="en-IN"
                :datetime="usage.refreshedAt"
                date-style="medium"
                time-style="short"
              />
            </p>
          </div>
          <p v-if="usageError" class="portal-error" role="alert">
            {{ parseApiError(usageError).text }}
          </p>
          <AiUsageReport v-else-if="usage && usage.days === Number(reportDays)" :usage="usage" />
          <h3 class="mt-4 font-semibold">Last reported setup by device</h3>
          <p class="mt-1 text-sm text-casepacket-muted">
            Filters below apply only to the device list. The totals above cover all accounts.
          </p>
          <form class="staff-toolbar mt-3 text-sm" @submit.prevent="filterReports()">
            <label class="grid gap-1">
              Feature
              <select class="ui-input" v-model="reportFeature">
                <option value="">All features</option>
                <option v-for="(label, id) in featureLabels" :key="id" :value="id">
                  {{ label }}
                </option>
              </select>
            </label>
            <label class="grid gap-1">
              Reported model
              <select class="ui-input" v-model="reportModel">
                <option value="">All models</option>
                <option v-for="(label, id) in modelFilters" :key="id" :value="id">
                  {{ label }}
                </option>
              </select>
            </label>
            <label class="grid gap-1">
              Release SHA-256
              <input
                class="ui-input"
                v-model="reportRelease"
                type="text"
                maxlength="64"
                pattern="[a-f0-9]{64}"
              />
            </label>
            <label class="grid gap-1">
              Platform
              <select class="ui-input" v-model="reportPlatform">
                <option value="">All platforms</option>
                <option value="macos-arm64">Apple Silicon</option>
                <option value="macos-x64">Intel Mac</option>
                <option value="windows-x64">Windows x64</option>
                <option value="linux-x64">Linux x64</option>
              </select>
            </label>
            <label class="grid gap-1">
              Reporting state
              <select class="ui-input" v-model="reportState">
                <option value="">All reporting states</option>
                <option value="enabled">Enabled</option>
                <option value="disabled">Disabled</option>
                <option value="never">Never reported</option>
              </select>
            </label>
            <button type="submit" class="ui-button ui-button--secondary" :disabled="reportsPending">
              Filter devices
            </button>
            <button
              v-if="reportAccount"
              type="button"
              class="ui-action-link"
              :disabled="reportsPending"
              @click="filterReportsByAccount(null)"
            >
              Clear account filter for {{ reportAccount.name }}
            </button>
          </form>
          <p v-if="!reports.installations.length" class="mt-4 text-sm text-casepacket-muted">
            No installations match these filters.
          </p>
          <ul v-else class="mt-4 divide-y divide-casepacket-rule">
            <li
              v-for="entry in reports.installations"
              :key="entry.id"
              class="grid gap-2 py-3 text-sm sm:grid-cols-4"
            >
              <div>
                <button
                  type="button"
                  class="ui-action-link font-semibold"
                  :disabled="reportsPending"
                  :aria-expanded="reportInstallation === entry.id"
                  @click="reportDetails(entry.id)"
                >
                  {{ entry.advocate }}
                </button>
                <button
                  type="button"
                  class="ui-action-link block"
                  :disabled="reportsPending"
                  :aria-label="`Filter to account ${entry.account}`"
                  @click="filterReportsByAccount({ id: entry.accountId, name: entry.account })"
                >
                  {{ entry.account }}
                </button>
              </div>
              <p>Model · {{ reportLabels[entry.setup || ''] || 'Unknown' }}</p>
              <p>Diagnostics · {{ reportLabels[entry.diagnostic || ''] || 'Unknown' }}</p>
              <p v-if="!entry.enabled">Reporting disabled</p>
              <p v-else-if="!entry.lastReport">Never reported</p>
              <p v-else>
                <span v-if="Date.now() - entry.lastReport > 7 * 86_400_000">Stale · </span>
                <NuxtTime
                  time-zone="Asia/Kolkata"
                  locale="en-IN"
                  :datetime="entry.lastReport"
                  date-style="medium"
                />
              </p>
            </li>
          </ul>
          <div
            v-if="reports.page > 1 || reports.installations.length === 100"
            class="mt-4 flex gap-3"
          >
            <button
              type="button"
              class="ui-button ui-button--secondary"
              :disabled="reports.page <= 1 || reportsPending"
              @click="pageReports(-1)"
            >
              Previous page
            </button>
            <button
              type="button"
              class="ui-button ui-button--secondary"
              :disabled="
                reports.page >= 10000 || reports.installations.length < 100 || reportsPending
              "
              @click="pageReports(1)"
            >
              Next page
            </button>
          </div>
          <section v-if="reports.detail" class="mt-6 border border-casepacket-rule p-4">
            <h3 ref="reportDetailHeading" tabindex="-1" class="scroll-mt-40 font-semibold">
              {{ reports.detail.advocate }} · {{ reports.detail.account }}
            </h3>
            <p class="text-sm">
              {{ reports.detail.enabled ? 'Reporting enabled' : 'Reporting disabled' }}
            </p>
            <h4 class="mt-4 font-semibold">User activity across installations</h4>
            <template v-if="reports.detail.desktop.lastActivity !== null">
              <dl class="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <div>
                  <dt>Active days</dt>
                  <dd class="font-semibold tabular-nums">
                    {{ reports.detail.desktop.activeDays }}
                  </dd>
                </div>
                <div>
                  <dt>Hours with foreground activity</dt>
                  <dd class="font-semibold tabular-nums">
                    {{ reports.detail.desktop.foregroundHours }}
                  </dd>
                </div>
                <div>
                  <dt>Last observed activity</dt>
                  <dd class="font-semibold">
                    <NuxtTime
                      locale="en-IN"
                      :datetime="reports.detail.desktop.lastActivity"
                      date-style="medium"
                      time-style="short"
                      time-zone="Asia/Kolkata"
                    />
                    IST
                  </dd>
                </div>
              </dl>
              <p class="mt-2 text-sm text-casepacket-muted">
                Foreground activity counts clock hours when CasePacket was observed in focus.
              </p>
            </template>
            <p v-else class="mt-2 text-sm">
              No desktop foreground activity reported in this period.
            </p>
            <div
              v-if="reports.detail.features.length"
              class="mt-3 overflow-x-auto"
              role="region"
              aria-labelledby="reported-feature-usage"
              tabindex="0"
            >
              <table class="ui-table text-sm">
                <caption id="reported-feature-usage" class="p-2 text-left font-semibold">
                  AI feature usage across installations
                </caption>
                <thead class="border-b border-casepacket-rule">
                  <tr>
                    <th scope="col" class="py-2 pl-2 pr-4 text-left">Feature</th>
                    <th scope="col" class="py-2 pr-4 text-right">Requests</th>
                    <th scope="col" class="py-2 pr-4 text-right">Finished</th>
                    <th scope="col" class="py-2 pr-4 text-right">Ran inference</th>
                    <th scope="col" class="py-2 pr-4 text-right">Completed</th>
                    <th scope="col" class="py-2 pr-2 text-right">Failed</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-casepacket-rule">
                  <tr v-for="row in reports.detail.features" :key="row.feature">
                    <th scope="row" class="py-2 pl-2 pr-4 text-left font-medium">
                      {{ featureLabels[row.feature] ?? row.feature }}
                    </th>
                    <td class="py-2 pr-4 text-right tabular-nums">{{ row.requested }}</td>
                    <td class="py-2 pr-4 text-right tabular-nums">{{ row.terminal }}</td>
                    <td class="py-2 pr-4 text-right tabular-nums">{{ row.executed }}</td>
                    <td class="py-2 pr-4 text-right tabular-nums">{{ row.completed }}</td>
                    <td class="py-2 pr-2 text-right tabular-nums">{{ row.failed }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="mt-2 text-sm">No AI feature usage reported in this period.</p>
            <template v-if="reports.detail.inventory">
              <h4 class="mt-4 font-semibold">Last reported model inventory</h4>
              <p class="text-sm">
                <NuxtTime
                  locale="en-IN"
                  :datetime="reports.detail.inventory.reportedAt"
                  date-style="medium"
                  time-zone="Asia/Kolkata"
                />
                · {{ reports.detail.inventory.platform }} ·
                {{ reports.detail.inventory.aiEnabled ? 'Local AI enabled' : 'Local AI disabled' }}
              </p>
              <p v-if="!reports.detail.inventory.releases.length" class="text-sm">
                No verified models reported.
              </p>
              <ul v-else class="mt-2 text-sm">
                <li
                  v-for="release in reports.detail.inventory.releases"
                  :key="release.releaseSha256"
                >
                  {{ release.artifactId ?? modelFilters[release.modelId] ?? 'Unknown model' }} ·
                  <code :title="release.releaseSha256">{{
                    release.releaseSha256.slice(0, 12)
                  }}</code>
                </li>
              </ul>
            </template>
            <p
              v-if="!reports.detail.activity.length && !reports.detail.attempts.length"
              class="mt-3 text-sm"
            >
              No activity reported in this period.
            </p>
            <ul v-if="reports.detail.activity.length" class="mt-3 divide-y divide-casepacket-rule">
              <li
                v-for="(entry, index) in reports.detail.activity"
                :key="index"
                class="py-2 text-sm"
              >
                <NuxtTime
                  locale="en-IN"
                  :datetime="entry.day"
                  date-style="medium"
                  time-zone="UTC"
                />
                <span v-if="entry.executionKind"> · {{ entry.executionKind }}</span>
                <span v-else-if="entry.kind !== 'job_requested' && entry.kind !== 'review_counts'">
                  · {{ modelFilters[entry.model] ?? 'Unknown model' }}</span
                >
                ·
                {{
                  entry.feature
                    ? featureLabels[entry.feature] || entry.feature
                    : reportLabels[entry.kind] || entry.kind
                }}
                <span v-if="entry.review">
                  · {{ entry.review.accepted }} accepted · {{ entry.review.edited }} edited ·
                  {{ entry.review.rejected }} dismissed
                </span>
                <span v-else>
                  · {{ entry.count }}
                  {{ entry.outcome || (entry.kind === 'job_requested' ? 'requested' : '') }}
                </span>
              </li>
            </ul>
            <template v-if="reports.detail.attempts.length">
              <h4 class="mt-4 font-semibold">Model runtime attempts</h4>
              <ul class="mt-2 divide-y divide-casepacket-rule">
                <li
                  v-for="row in reports.detail.attempts"
                  :key="row.release + row.backend"
                  class="py-2 text-sm"
                >
                  {{ row.artifactId ?? modelFilters[row.model] ?? 'Unknown model' }} ·
                  {{ row.backend === 'metal' ? 'Metal' : 'CPU' }} · {{ row.attempts }} attempts ·
                  {{ row.executed }} ran inference · {{ row.completed }} completed
                </li>
              </ul>
            </template>
          </section>
        </template>
      </section>
    </div>
  </NuxtLayout>
</template>
