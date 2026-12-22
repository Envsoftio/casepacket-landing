<script setup lang="ts">
import { ChevronRight, CircleCheck, Download, Monitor } from '@lucide/vue'

import { detectDesktopOs } from '~/utils/detect-desktop-platform'

const desktopBrowser = ref(false)
const launchRequested = ref(false)
onMounted(() => {
  desktopBrowser.value = Boolean(detectDesktopOs(navigator))
})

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
const licence = computed(() => data.value?.licenceTerm)
const accessEnded = computed(() => data.value?.licenceEnded || trial.value?.status === 'ended')
const canManageSeats = computed(
  () =>
    data.value?.account.accountType === 'organisation' &&
    ['owner', 'admin'].includes(data.value.account.role),
)
const {
  data: devices,
  error: deviceError,
  pending: devicesPending,
  refresh: refreshDevices,
} = useDashboardFetch(`/api/accounts/${accountId}/computers`)
const { data: context } = useNuxtData<{ user: { id: string; email: string } }>('portal-context')
const viewerId = computed(() => context.value?.user.id)
const email = computed(() => context.value?.user.email)
// Keep the last successful result for this workspace and viewer during a temporary outage.
const registration = computed<{ viewer: string; registered: boolean } | undefined>((previous) => {
  const viewer = viewerId.value
  const list = devices.value
  const status = deviceError.value?.statusCode
  if (!viewer || (status && status < 500)) return
  if (list?.viewerId === viewer) {
    return { viewer, registered: list.computers.some((computer) => computer.holderId === viewer) }
  }
  return previous?.viewer === viewer ? previous : undefined
})
const hasComputer = computed(() => registration.value?.registered)
const signIn = computed(() =>
  email.value
    ? `Sign in to the desktop app as ${email.value}`
    : 'Sign in to the desktop app with this account',
)
const { linkSent, rememberDelivery } = useDownloadLinkReceipt(accountId, viewerId)
const installOptions = ref<HTMLElement>()
function focusInstallOptions() {
  const controls = installOptions.value?.querySelectorAll<HTMLElement>('a, button:enabled')
  Array.from(controls ?? [])
    .find((control) => control.getClientRects().length)
    ?.focus()
}
const showInstall = computed(() => data.value?.canActivateDesktop === true)
const billingOnly = computed(
  () => data.value?.account.role === 'billing_manager' && !licence.value?.hasSeat,
)
const awaitingActivation = computed(
  () => showInstall.value && (data.value?.canActivateDesktopTrial || hasComputer.value === false),
)
const activeTrial = computed(() =>
  trial.value?.status === 'active' && data.value?.trialAccess?.participant ? trial.value : null,
)
const confirmingSwitch = ref(false)
const switching = ref(false)
const switchError = ref('')
const checking = ref(false)
const checkMessage = ref('')

async function checkActivation(manual = false) {
  if (checking.value || switching.value || !data.value) return
  checking.value = true
  checkMessage.value = ''
  const previous = data.value
  try {
    await Promise.all([refresh({ dedupe: 'defer' }), refreshDevices({ dedupe: 'defer' })])
    if (error.value) {
      // Keep the current view on a temporary outage, never on loss of account access.
      const status = error.value.statusCode
      if (!status || status >= 500) {
        data.value = previous
        checkMessage.value = 'Couldn’t update access. Showing the last known status.'
      }
    } else if (manual && deviceError.value && !data.value?.canActivateDesktopTrial) {
      checkMessage.value = 'Couldn’t verify your computer. Try again under Registered computers.'
    } else if (manual && awaitingActivation.value) {
      checkMessage.value = data.value?.canActivateDesktopTrial
        ? 'No activation yet. Finish activating in the desktop app, then check again.'
        : 'No registered computer found. Sign in to the desktop app, then check again.'
    }
  } finally {
    checking.value = false
  }
}

onMounted(() => {
  const onReturn = () => {
    if (document.visibilityState === 'visible') void checkActivation()
  }
  window.addEventListener('focus', onReturn)
  document.addEventListener('visibilitychange', onReturn)
  // Activation can also happen on a different computer while this page stays visible.
  const timer = setInterval(() => {
    const end = licence.value?.endsAt ?? trial.value?.expiresAt
    if (
      awaitingActivation.value ||
      (showInstall.value && deviceError.value) ||
      (end && end <= Date.now() && !accessEnded.value)
    )
      onReturn()
  }, 60_000)
  onBeforeUnmount(() => {
    clearInterval(timer)
    window.removeEventListener('focus', onReturn)
    document.removeEventListener('visibilitychange', onReturn)
  })
})

async function usePersonalWorkspace() {
  if (!confirmingSwitch.value || switching.value || !data.value?.canSwitchToPersonal) return
  confirmingSwitch.value = false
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
  if (billingOnly.value) return 'You manage billing for this workspace'
  if (licence.value)
    return licence.value.hasSeat ? 'Your licence is active' : 'You need a licence seat'
  if (data.value?.licenceEnded) return 'Your licence has ended'
  if (data.value?.trialAccess?.full) return 'Both team places in the trial are taken'
  if (data.value?.trialAccess?.canJoin) return 'Join your workspace’s free trial'
  if (activeTrial.value) return 'Your trial is active'
  if (trial.value?.status === 'ended') return 'Your trial has ended'
  if (data.value?.canActivateDesktopTrial) return 'Activate your trial in CasePacket'
  return 'A free trial is unavailable for this workspace'
})
const setupSteps = computed(() => {
  const setup = data.value?.firmSetup
  if (!setup || !showInstall.value) return []
  const usedApp = hasComputer.value || !!activeTrial.value
  const steps = [
    {
      key: 'download',
      done: usedApp || setup.installerRequested,
      label: usedApp
        ? 'Desktop app set up'
        : setup.installerRequested
          ? 'Installer requested'
          : linkSent.value
            ? 'Open the emailed link on your computer'
            : 'Get the installer on your computer',
    },
  ]
  const trialStarted = trial.value?.status === 'active'
  if (trialStarted || data.value?.trialAccess?.canStart) {
    steps.push({
      key: 'trial',
      done: trialStarted,
      label: trialStarted
        ? 'Workspace trial activated'
        : 'Activate your free trial (desktop app only)',
    })
  }
  steps.push({
    key: 'invite',
    done: setup.teamInvited,
    label: (data.value?.memberCount ?? 0) > 1 ? 'Team members joined' : 'Invitation sent',
  })
  return steps
})
const completedSteps = computed(() => setupSteps.value.filter((step) => step.done).length)
const showSetup = computed(() => completedSteps.value < setupSteps.value.length)
const roleLabel = computed(() => {
  const labels: Record<string, string> = {
    owner: 'Owner',
    admin: 'Administrator',
    billing_manager: 'Billing manager',
    member: 'Member',
  }
  return labels[data.value?.account.role || ''] || data.value?.account.role
})
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending && !checking"
    name="portal"
    :description="
      error
        ? undefined
        : 'Manage your account and computers here. Work on matters and documents in the CasePacket desktop app.'
    "
    :title="
      data
        ? data.account.accountType === 'personal'
          ? 'Your workspace'
          : data.account.name
        : !error
          ? 'Your workspace'
          : 'Workspace unavailable'
    "
  >
    <div class="portal-content customer-content workspace-home">
      <template v-if="data">
        <div class="dashboard-overview">
          <div class="dashboard-main">
            <section class="dashboard-access" aria-labelledby="workspace-access">
              <div class="dashboard-access-body">
                <div aria-live="polite" class="min-w-0 wrap-anywhere">
                  <h2 id="workspace-access" class="heading-5">
                    <CircleCheck
                      v-if="activeTrial || licence?.hasSeat"
                      class="dashboard-check"
                      :size="24"
                      aria-hidden="true"
                    />
                    {{ accessTitle }}
                  </h2>
                  <p v-if="billingOnly" class="body-3">
                    Review plans and payments here. For desktop access, ask the workspace owner or
                    an administrator for a seat.
                  </p>
                  <p v-else-if="licence" class="body-3">
                    <template v-if="licence.hasSeat">{{ signIn }}.</template>
                    <template v-else-if="canManageSeats"
                      >Assign yourself a seat in Members to get desktop access.</template
                    >
                    <template v-else
                      >Send the request below to your workspace owner or an administrator.</template
                    >
                    The current licence ends
                    <NuxtTime
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                      :datetime="licence.endsAt"
                      date-style="medium"
                      time-style="short"
                    />
                    IST.
                  </p>
                  <p v-else-if="data.trialAccess?.full" class="body-3">
                    Ask your workspace owner to buy seats.
                  </p>
                  <p v-else-if="data.trialAccess?.canJoin" class="body-3">
                    {{ signIn }} to join the trial.
                  </p>
                  <p v-else-if="data.canActivateDesktopTrial" class="body-3">
                    {{ signIn }} to activate your seven-day trial.
                  </p>
                  <p v-else-if="activeTrial" class="body-3">
                    {{ signIn }}.
                    <template v-if="hasComputer"
                      >Your trial works on one computer at a time.</template
                    >
                  </p>
                  <p v-else-if="accessEnded" class="body-3">
                    {{
                      data.canBill
                        ? 'Review available plans for continued access.'
                        : 'Ask an owner or admin of your workspace for help with access.'
                    }}
                  </p>
                  <p v-else-if="data.canBill" class="body-3">
                    Choose a plan to get desktop access for this workspace.
                  </p>
                  <p v-else class="body-3">
                    Ask your workspace owner about a licence seat for desktop access.
                  </p>
                </div>
                <div class="dashboard-actions">
                  <div v-if="showInstall" ref="installOptions" class="dashboard-install">
                    <a
                      v-if="desktopBrowser"
                      href="legal.casepacket.studio:/open"
                      class="dashboard-download button-sm"
                      :class="hasComputer ? 'ui-button--primary' : 'ui-button--secondary'"
                      @click="launchRequested = true"
                    >
                      <Monitor :size="18" aria-hidden="true" />
                      Open desktop app
                    </a>
                    <div class="hidden lg:block">
                      <NuxtLink
                        :to="`${accountPath}/download`"
                        class="dashboard-download button-sm"
                        :class="
                          hasComputer === false ? 'ui-button--primary' : 'ui-button--secondary'
                        "
                      >
                        <Download :size="18" aria-hidden="true" />
                        {{
                          hasComputer
                            ? launchRequested
                              ? 'Install on this computer'
                              : 'Install on another computer'
                            : hasComputer === false
                              ? 'Download and install'
                              : 'Installation options'
                        }}
                      </NuxtLink>
                    </div>
                    <p
                      v-if="desktopBrowser && launchRequested"
                      role="status"
                      class="body-6 text-casepacket-muted max-w-sm"
                    >
                      Allow your browser to open CasePacket if prompted. If nothing opens, launch it
                      manually or install it here.
                    </p>
                    <PortalEmailDesktopDownload
                      :account-id="accountId"
                      :email="email"
                      :sent="linkSent"
                      :primary="hasComputer === false"
                      :reset-at="data.emailResetAt"
                      @sent="rememberDelivery"
                    />
                  </div>
                  <NuxtLink
                    v-if="licence && !licence.hasSeat && canManageSeats"
                    :to="`${accountPath}/members`"
                    class="ui-button ui-button--primary"
                  >
                    Manage seats
                  </NuxtLink>
                  <PortalSeatRequest
                    v-if="licence && !licence.hasSeat && !canManageSeats"
                    :account="data.account"
                    :email="email"
                  />
                  <NuxtLink
                    v-if="!showInstall && data.canBill && (!licence || billingOnly)"
                    :to="`${accountPath}/billing`"
                    class="ui-button ui-button--primary"
                  >
                    {{ billingOnly ? 'Plans & billing' : 'View plans' }}
                  </NuxtLink>
                </div>
              </div>
              <div
                v-if="awaitingActivation || checkMessage"
                class="mt-2 body-6 text-casepacket-muted"
              >
                <template v-if="awaitingActivation">
                  Already activated?
                  <button
                    type="button"
                    class="ui-action-link ml-1"
                    :disabled="checking"
                    @click="checkActivation(true)"
                  >
                    <PortalPendingLabel
                      :pending="checking"
                      label="Check activation"
                      busy-label="Checking…"
                    />
                  </button>
                </template>
                <p role="status">{{ checkMessage }}</p>
              </div>
              <PortalTrialPeriod
                v-if="activeTrial"
                :start="activeTrial.startedAt"
                :end="activeTrial.expiresAt"
                @expired="checkActivation()"
              />
            </section>

            <section v-if="showSetup" class="dashboard-setup" aria-labelledby="firm-setup">
              <header class="flex flex-wrap items-center justify-between gap-2">
                <h2 id="firm-setup" class="title-3">Set up your workspace</h2>
                <p class="body-6 text-casepacket-muted" role="status">
                  {{ completedSteps }} of {{ setupSteps.length }} complete
                </p>
              </header>
              <ol class="dashboard-setup-steps mt-4" role="list">
                <li v-for="(step, index) in setupSteps" :key="step.key">
                  <CircleCheck
                    v-if="step.done"
                    class="dashboard-check"
                    :size="18"
                    aria-hidden="true"
                  />
                  <span v-else class="text-casepacket-muted text-center title-4" aria-hidden="true"
                    >{{ index + 1 }}.</span
                  >
                  <div>
                    <span class="sr-only">{{ step.done ? 'Completed' : 'To do' }}. </span>
                    <span v-if="step.done" class="text-casepacket-muted">{{ step.label }}</span>
                    <button
                      v-else-if="step.key === 'download' && !linkSent"
                      type="button"
                      class="ui-action-link text-left"
                      @click="focusInstallOptions"
                    >
                      {{ step.label }} <ChevronRight :size="15" aria-hidden="true" />
                    </button>
                    <NuxtLink
                      v-else-if="step.key === 'invite'"
                      :to="`${accountPath}/members`"
                      class="ui-action-link"
                    >
                      Invite your team <ChevronRight :size="15" aria-hidden="true" />
                    </NuxtLink>
                    <template v-else>{{ step.label }}</template>
                  </div>
                </li>
              </ol>
            </section>

            <PortalFirmTrialParticipants v-if="data.firmTrial" :summary="data.firmTrial" />

            <PersonalUsage
              v-if="viewerId && !billingOnly"
              :key="viewerId"
              :viewer-id="viewerId"
              :account-id="accountId"
            />

            <section aria-labelledby="computers-title" class="dashboard-computers">
              <header>
                <h2 id="computers-title" class="title-3">Registered computers</h2>
                <NuxtLink
                  :to="`${accountPath}/computers`"
                  class="ui-action-link"
                  aria-label="Manage computers"
                  >Manage<ChevronRight :size="15" aria-hidden="true"
                /></NuxtLink>
              </header>
              <div v-if="deviceError" class="flex flex-wrap items-center gap-x-3">
                <p role="status" class="body-6">
                  {{
                    devicesPending ? 'Loading computers…' : 'Couldn’t load registered computers.'
                  }}
                </p>
                <button
                  type="button"
                  class="ui-action-link"
                  :disabled="devicesPending"
                  @click="refreshDevices()"
                >
                  Try again
                </button>
              </div>
              <p v-else-if="!devices" role="status" class="body-6">Loading computers…</p>
              <div v-else-if="!devices.computers.length" role="status">
                <p class="title-4">No computers registered yet</p>
                <p class="body-6 mt-1">
                  <template v-if="showInstall">
                    Your computer will appear here automatically after activation.
                  </template>
                  <template v-else>
                    Computers appear here after desktop access is activated.
                  </template>
                </p>
              </div>
              <ul v-else>
                <li
                  v-for="computer in devices.computers.slice(0, 3)"
                  :key="computer.id"
                  class="dashboard-device"
                >
                  <Monitor :size="21" aria-hidden="true" />
                  <div>
                    <p class="title-4">{{ computer.label }}</p>
                    <p v-if="data.account.accountType === 'organisation'" class="body-6">
                      {{ computer.holder }}
                    </p>
                  </div>
                  <span
                    >Last verified
                    <NuxtTime
                      time-zone="Asia/Kolkata"
                      locale="en-IN"
                      :datetime="computer.lastVerifiedAt"
                      date-style="medium"
                  /></span>
                </li>
              </ul>
              <p v-if="!deviceError && devices && devices.computers.length > 3" class="body-6">
                Showing the 3 most recently registered of {{ devices.computers.length }} computers.
              </p>
            </section>
          </div>

          <aside class="dashboard-details" aria-labelledby="workspace-details-heading">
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
                <dd><MetricCount :value="data.memberCount" /></dd>
              </div>
            </dl>
            <button
              v-if="data.canSwitchToPersonal"
              class="ui-action-link mt-4 text-sm text-left"
              :disabled="switching"
              @click="confirmingSwitch = true"
            >
              {{ switching ? 'Converting workspace…' : 'Convert to personal workspace' }}
              <ChevronRight :size="15" aria-hidden="true" />
            </button>
            <ActionReview
              v-if="confirmingSwitch && data.canSwitchToPersonal"
              title="Convert to a personal workspace?"
              confirm-label="Convert workspace"
              @cancel="confirmingSwitch = false"
              @confirm="usePersonalWorkspace"
            >
              “{{ data.account.name }}” will become your personal workspace and will be renamed
              using your profile name. You won’t be able to invite team members to this workspace.
            </ActionReview>
            <p v-if="switchError" class="portal-error" role="alert">{{ switchError }}</p>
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
