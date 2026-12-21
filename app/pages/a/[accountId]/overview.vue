<script setup lang="ts">
import {
  Check,
  ChevronRight,
  CreditCard,
  Download,
  LifeBuoy,
  Monitor,
  ScrollText,
  Users,
} from '@lucide/vue'

definePageMeta({
  layout: false,
  pageTransition: false,
})
usePrivatePageSeo('Workspace', 'View your access to CasePacket and get support.')

const route = useRoute()
const accountId = String(route.params.accountId)
const accountPath = `/a/${accountId}`
const { data, error, refresh, pending } = useDashboardFetch(`/api/accounts/${accountId}/overview`)
const trial = computed(() => data.value?.trial)
const switching = ref(false)
const switchError = ref('')
async function usePersonalWorkspace() {
  switching.value = true
  switchError.value = ''
  try {
    await $fetch(`/api/membership/accounts/${accountId}/use-personal`, { method: 'POST' })
    await refreshNuxtData('portal-context')
    await refresh()
  } catch (cause) {
    switchError.value = parseApiError(cause).text
  } finally {
    switching.value = false
  }
}

const accessTitle = computed(() => {
  if (data.value?.trialAccess.full) return 'Your firm’s free trial already has 3 people'
  if (data.value?.trialAccess.canJoin) return 'Join your firm’s free trial'
  if (trial.value?.status === 'active' && data.value?.trialAccess.participant)
    return 'Your trial is active'
  if (trial.value?.status === 'ended') return 'Your trial has ended'
  if (data.value?.canActivateDesktopTrial) return 'Activate your trial in CasePacket'
  return 'Use the desktop app'
})
const accessStatus = computed(() => {
  if (trial.value?.status === 'active' && data.value?.trialAccess.participant) return 'Trial active'
  if (trial.value?.status === 'ended') return 'Trial ended'
  if (data.value?.canActivateDesktopTrial) return 'Not started'
  return ''
})
const roleLabel = computed(() => {
  const labels: Record<string, string> = {
    owner: 'Owner',
    admin: 'Administrator',
    billing_manager: 'Billing manager',
    member: 'Member',
  }
  return labels[data.value?.account.role || ''] || data.value?.account.role
})

const workspaceLinks = computed(() => {
  const links = []
  if (data.value?.canBill) {
    links.push({
      label: 'Plans & billing',
      description: 'View available plans and trial details.',
      path: 'billing',
      icon: CreditCard,
    })
  }
  if (
    data.value?.account.accountType === 'organisation' &&
    ['owner', 'admin'].includes(data.value.account.role)
  ) {
    links.push(
      {
        label: 'Members',
        description: 'Invite colleagues and manage their roles.',
        path: 'members',
        icon: Users,
      },
      {
        label: 'Activity log',
        description: 'Review changes to your chamber or firm.',
        path: 'activity',
        icon: ScrollText,
      },
    )
  }
  links.push({
    label: 'Support',
    description: 'Get help with your account or the desktop app.',
    path: 'tickets',
    icon: LifeBuoy,
  })
  return links
})
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    :title="
      data
        ? data.account.accountType === 'personal'
          ? 'Your workspace'
          : data.account.name
        : !error
          ? 'Your workspace'
          : 'Workspace unavailable'
    "
    :description="data ? 'Manage your access to CasePacket.' : undefined"
  >
    <div class="portal-content customer-content">
      <template v-if="data">
        <div class="dashboard-overview">
          <div class="dashboard-main">
            <section
              class="dashboard-access"
              :data-trial="trial?.status"
              aria-labelledby="desktop-access-heading"
            >
              <div class="dashboard-access-header">
                <h2 id="desktop-access-heading" class="dashboard-access-title">
                  <Monitor :size="20" aria-hidden="true" />Desktop access
                </h2>
                <span
                  v-if="accessStatus"
                  class="dashboard-access-status ui-badge caption-3"
                  :class="trial?.status"
                  :data-live-status="trial?.status === 'active' ? '' : undefined"
                >
                  <Check v-if="trial?.status === 'active'" :size="14" aria-hidden="true" />{{
                    accessStatus
                  }}
                </span>
              </div>
              <div class="dashboard-access-body">
                <div aria-live="polite">
                  <h3 id="workspace-access" class="heading-5">
                    {{ accessTitle }}
                  </h3>
                  <p v-if="data.trialAccess.full" class="body-3">
                    Ask your firm’s owner to buy seats.
                  </p>
                  <p v-else-if="data.trialAccess.canJoin" class="body-3">
                    Open CasePacket on your computer to join the trial.
                  </p>
                  <p v-else-if="data.canActivateDesktopTrial" class="body-3">
                    Sign in to CasePacket and activate your seven-day trial on your computer.
                  </p>
                  <p
                    v-else-if="trial?.status === 'active' && data.trialAccess.participant"
                    class="body-3"
                  >
                    Open CasePacket on your computer and sign in with this account. Full access ends
                    <NuxtTime
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                      :datetime="trial.expiresAt"
                      date-style="medium"
                      time-style="short"
                    />.
                  </p>
                  <p v-else-if="trial?.status === 'ended'" class="body-3">
                    {{
                      data.canBill
                        ? 'Review available plans for continued access.'
                        : 'Ask an owner or admin of your chamber or firm for help with access.'
                    }}
                  </p>
                  <p v-else class="body-3">
                    Open CasePacket on your computer and sign in with this account.
                    <template
                      v-if="
                        data.account.accountType === 'organisation' &&
                        data.account.role === 'member'
                      "
                    >
                      Ask an owner or admin of your chamber or firm for help with access.
                    </template>
                  </p>
                </div>
                <div v-if="!data.showFirmSetup" class="dashboard-install">
                  <NuxtLink
                    :to="`${accountPath}/download`"
                    class="dashboard-download button-sm"
                    :class="
                      trial?.status === 'ended' && data.canBill
                        ? 'ui-button--secondary'
                        : 'ui-button--primary'
                    "
                  >
                    <Download :size="18" aria-hidden="true" />Download and install
                  </NuxtLink>
                  <PortalEmailDesktopDownload :account-id="accountId" />
                </div>
                <NuxtLink
                  v-if="trial?.status === 'ended' && data.canBill"
                  :to="`${accountPath}/billing`"
                  class="ui-button ui-button--primary"
                >
                  View plans
                </NuxtLink>
              </div>
            </section>

            <section
              v-if="data.showFirmSetup"
              class="ui-card dashboard-setup"
              aria-labelledby="firm-setup"
            >
              <h2 id="firm-setup" class="title-3">Get your chamber started</h2>
              <ol class="dashboard-setup-steps mt-4">
                <li>
                  <NuxtLink :to="`${accountPath}/download`" class="ui-action-link"
                    >Download CasePacket</NuxtLink
                  >
                  <PortalEmailDesktopDownload :account-id="accountId" class="mt-3" />
                </li>
                <li v-if="data.trialAccess.canStart">
                  Activate your free trial in the desktop app
                </li>
                <li v-else-if="accessStatus">{{ accessTitle }}</li>
                <li>
                  <NuxtLink :to="`${accountPath}/members`" class="ui-action-link"
                    >Invite your team</NuxtLink
                  >
                </li>
              </ol>
              <button
                v-if="data.canSwitchToPersonal"
                class="ui-button ui-button--secondary mt-4"
                :disabled="switching"
                @click="usePersonalWorkspace"
              >
                {{ switching ? 'Switching workspace…' : 'Use CasePacket just for me' }}
              </button>
              <p v-if="switchError" class="portal-error" role="alert">{{ switchError }}</p>
            </section>
            <LicenceSeats :account-id="accountId" summary />

            <PortalFirmTrialParticipants v-if="data.firmTrial" :summary="data.firmTrial" />

            <section class="dashboard-management" aria-labelledby="workspace-management">
              <h2 id="workspace-management" class="title-3">Account management</h2>
              <ul class="dashboard-links">
                <li v-for="link in workspaceLinks" :key="link.path">
                  <NuxtLink :to="`${accountPath}/${link.path}`" class="dashboard-link">
                    <component
                      :is="link.icon"
                      :size="20"
                      class="dashboard-link-icon"
                      aria-hidden="true"
                    />
                    <span class="dashboard-link-copy">
                      <span class="title-4">{{ link.label }}</span>
                      <span class="body-6">{{ link.description }}</span>
                    </span>
                    <ChevronRight :size="16" class="dashboard-link-chevron" aria-hidden="true" />
                  </NuxtLink>
                </li>
              </ul>
            </section>
          </div>

          <aside class="dashboard-details ui-card" aria-labelledby="workspace-details-heading">
            <h2 id="workspace-details-heading" class="title-3">Workspace details</h2>
            <dl class="dashboard-facts body-6">
              <div>
                <dt>Type</dt>
                <dd>
                  {{ data.account.accountType === 'personal' ? 'Personal' : 'Chamber or firm' }}
                </dd>
              </div>
              <div>
                <dt>Your role</dt>
                <dd>{{ roleLabel }}</dd>
              </div>
              <div v-if="data.memberCount !== null">
                <dt>Members</dt>
                <dd>{{ data.memberCount }}</dd>
              </div>
            </dl>
            <div class="dashboard-desktop-note">
              <h3 class="title-4">Documents and matters</h3>
              <p class="body-6">Your documents and matter files are managed in the desktop app.</p>
            </div>
          </aside>
        </div>
      </template>
      <div v-else-if="pending" class="dashboard-loading" role="status" aria-busy="true">
        <span class="sr-only">Loading workspace</span>
        <div class="dashboard-overview" aria-hidden="true">
          <div class="dashboard-main">
            <div class="dashboard-skeleton-panel" />
            <div class="dashboard-skeleton-list" />
          </div>
          <div class="dashboard-skeleton-details" />
        </div>
      </div>
      <div v-else role="alert">
        <p class="mt-3 text-casepacket-muted">
          {{
            error?.statusCode === 404
              ? 'This workspace is not available to you.'
              : parseApiError(error).text
          }}
        </p>
        <NuxtLink v-if="error?.statusCode === 404" to="/portal" class="ui-action-link mt-6"
          >Go to your workspace</NuxtLink
        >
        <button v-else class="portal-button mt-6" @click="refresh()">Try again</button>
      </div>
    </div>
  </NuxtLayout>
</template>
