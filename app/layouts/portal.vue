<script setup lang="ts">
import '~/assets/css/portal.css'
import '~/assets/css/customer-dashboard.css'
import '~/assets/css/customer-pages.css'
import '~/assets/css/portal-page-header.css'
import '~/assets/css/staff.css'
import '~/assets/css/dashboard-motion.css'
import '~/assets/css/workspace.css'
import { parseApiError } from '~/utils/api-error'
import { playMotion } from '~/composables/useMotion'
import {
  DropdownMenuRoot,
  DropdownMenuTrigger,
  DropdownMenuPortal,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  FocusScope,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
  TooltipPortal,
  TooltipContent,
} from 'reka-ui'
import {
  ShieldCheck,
  ChevronsLeft,
  ChevronsRight,
  Globe,
  LayoutDashboard,
  ChartNoAxesCombined,
  ChartColumn,
  Monitor,
  MonitorCheck,
  LogOut,
  Menu,
  X,
  Users,
  ContactRound,
  LifeBuoy,
  CreditCard,
  Download,
  Cpu,
  House,
  LockKeyhole,
  ScrollText,
  Settings2,
} from '@lucide/vue'
import { detectDesktopOs } from '~/utils/detect-desktop-platform'
import { authClient } from '~~/lib/auth-client'

withDefaults(
  defineProps<{
    title?: string
    description?: string
    loading?: boolean
    pending?: boolean
    inlineActions?: boolean
  }>(),
  { title: 'Workspace' },
)
useHead({ htmlAttrs: { 'data-workspace': 'true' } })
const nuxtApp = useNuxtApp()
const slots = useSlots()
const route = useRoute()
const router = useRouter()
const currentPath = computed(() => router.currentRoute.value.path)
const contextRequest = useDashboardFetch('/api/portal/context', {
  key: 'portal-context',
})
const { data: context, error, refresh: refreshContext, pending: loadingContext } = contextRequest
const isInternal = computed(
  () =>
    route.path.startsWith('/internal/') ||
    (route.path === '/portal/security' && context.value?.isStaff === true),
)
async function checkAccess() {
  if (error.value && (error.value as { statusCode?: number }).statusCode === 401) {
    clearDashboardData()
    await navigateTo({ path: '/sign-in', query: { returnTo: route.fullPath } })
  } else if (context.value && !context.value.isStaff && isInternal.value) {
    await navigateTo('/portal', { replace: true })
  } else if (
    context.value?.isStaff &&
    route.path !== '/portal' &&
    (!isInternal.value ||
      (context.value.staffRole === 'product_analyst' &&
        ['/internal/overview', '/internal/analytics'].includes(route.path)))
  ) {
    await navigateTo(staffHome(context.value.staffRole), { replace: true })
  }
}
if (import.meta.server) {
  await contextRequest
  await checkAccess()
} else watch([context, error, () => route.path], checkAccess, { immediate: true })
const mobileOpen = ref(false)
// A narrower viewport should not animate the old desktop rail over the page.
const drawerUsed = ref(false)
const desktopBrowser = ref(false)
const launchRequested = ref(false)
watch(currentPath, () => {
  launchRequested.value = false
})
const desktopNavigation = ref(false)
const sidebarCollapsed = useState('portal-sidebar-collapsed', () => false)
const navigationTrigger = ref<HTMLButtonElement | null>(null)
const sidebar = ref<HTMLElement | null>(null)
const shellMain = ref<HTMLElement | null>(null)
const signOutError = ref('')
let collapseAnimation: Animation | undefined
let sidebarAnimation: Animation | undefined

async function toggleSidebar() {
  const previousLeft = document.documentElement.classList.contains('motion-ready')
    ? shellMain.value?.getBoundingClientRect().left
    : undefined
  collapseAnimation?.cancel()
  sidebarAnimation?.cancel()
  sidebarCollapsed.value = !sidebarCollapsed.value
  await nextTick()
  if (previousLeft === undefined || !shellMain.value || !sidebar.value) return
  const shift = previousLeft - shellMain.value.getBoundingClientRect().left
  if (shift) {
    // Commit the new grid once, then animate the position without resizing the grid per frame.
    collapseAnimation = playMotion(shellMain.value, [
      { translate: shift + 'px 0' },
      { translate: 'none' },
    ])
    if (shift < 0)
      sidebarAnimation = playMotion(sidebar.value, [
        { clipPath: 'inset(0 ' + -shift + 'px 0 0)' },
        { clipPath: 'inset(0)' },
      ])
  }
}

onBeforeUnmount(() => {
  collapseAnimation?.cancel()
  sidebarAnimation?.cancel()
})
onMounted(() => {
  desktopBrowser.value = Boolean(detectDesktopOs(navigator))
  const media = window.matchMedia('(min-width: 1024px)')
  // The browser may blur a newly hidden control before dispatching the media change.
  let blurred: Element | null = null
  const rememberBlur = (event: FocusEvent) => {
    if (
      !event.relatedTarget &&
      media.matches !== desktopNavigation.value &&
      event.target instanceof Element
    )
      blurred = event.target
  }
  const update = () => {
    // A breakpoint change can hide the focused trigger or the entire rail.
    // Cancel desktop transforms before the narrow layout takes over.
    collapseAnimation?.cancel()
    sidebarAnimation?.cancel()
    const focused = document.activeElement === document.body ? blurred : document.activeElement
    blurred = null
    const restore = media.matches
      ? focused === navigationTrigger.value ||
        focused?.classList.contains('portal-close-navigation')
      : desktopNavigation.value && sidebar.value?.contains(focused)
    desktopNavigation.value = media.matches
    if (media.matches) {
      mobileOpen.value = false
      drawerUsed.value = false
    }
    if (restore)
      void nextTick(() => {
        const target = media.matches
          ? sidebar.value?.querySelector<HTMLButtonElement>('.portal-rail-toggle')
          : navigationTrigger.value
        target?.focus({ preventScroll: true })
      })
  }
  update()
  media.addEventListener('change', update)
  document.addEventListener('focusout', rememberBlur)
  onBeforeUnmount(() => {
    media.removeEventListener('change', update)
    document.removeEventListener('focusout', rememberBlur)
  })
})
async function openNavigation() {
  drawerUsed.value = true
  mobileOpen.value = true
  await nextTick()
  if (mobileOpen.value)
    sidebar.value
      ?.querySelector<HTMLButtonElement>('.portal-close-navigation')
      ?.focus({ preventScroll: true })
}
async function closeNavigation() {
  if (!mobileOpen.value) return
  mobileOpen.value = false
  await nextTick()
  navigationTrigger.value?.focus()
}
const currentAccount = computed(() => {
  const accountId = router.currentRoute.value.params.accountId
  const accounts = context.value?.accounts
  return accountId ? accounts?.find((account) => account.id === accountId) : accounts?.[0]
})
const accountPath = computed(() => (currentAccount.value ? `/a/${currentAccount.value.id}` : ''))
const workspaceName = computed(() => {
  if (currentAccount.value?.accountType === 'personal') return 'Personal workspace'
  return currentAccount.value?.name || 'Workspaces'
})
const customerLinks = computed(() => {
  if (!currentAccount.value) return []
  return [
    { path: 'overview', label: 'Home', icon: House },
    { path: 'download', label: 'Download app', icon: Download },
    { path: 'computers', label: 'Computers', icon: Cpu },
    ...(['owner', 'billing_manager'].includes(currentAccount.value.role)
      ? [{ path: 'billing', label: 'Plans & billing', icon: CreditCard }]
      : []),
    ...(currentAccount.value.accountType === 'organisation' &&
    ['owner', 'admin'].includes(currentAccount.value.role)
      ? [
          { path: 'members', label: 'Members', icon: Users },
          { path: 'activity', label: 'Activity log', icon: ScrollText },
        ]
      : []),
    { path: 'tickets', label: 'Support', icon: LifeBuoy },
  ]
})
const staffGroups = computed(() => {
  const role = context.value?.staffRole
  const superAdmin = role === 'super_admin'
  return [
    {
      label: 'Operations',
      links: [
        { path: 'overview', label: 'Home', icon: LayoutDashboard, allowed: superAdmin },
        { path: 'customers', label: 'Customers', icon: ContactRound, allowed: superAdmin },
        { path: 'organisations', label: 'Organisations', icon: Users, allowed: superAdmin },
        {
          path: 'ai-analytics',
          label: 'App usage',
          icon: ChartNoAxesCombined,
          allowed: superAdmin || role === 'product_analyst',
        },
        { path: 'cloud-ai', label: 'Cloud AI', icon: Cpu, allowed: superAdmin },
        { path: 'tickets', label: 'Support tickets', icon: LifeBuoy, allowed: superAdmin },
      ],
    },
    {
      label: 'Business',
      links: [
        { path: 'analytics', label: 'Analytics', icon: ChartColumn, allowed: superAdmin },
        { path: 'plans', label: 'Licence plans', icon: CreditCard, allowed: superAdmin },
        { path: 'email-domains', label: 'Email domains', icon: Globe, allowed: superAdmin },
      ],
    },
    {
      label: 'Technical',
      links: [
        { path: 'ai-models', label: 'AI models', icon: Cpu, allowed: superAdmin },
        { path: 'ai-gpu-checks', label: 'GPU checks', icon: MonitorCheck, allowed: superAdmin },
      ],
    },
  ].map((group) => ({ ...group, links: group.links.filter((link) => link.allowed) }))
})
function isStaffLinkCurrent(path: string) {
  return (
    currentPath.value === `/internal/${path}` || currentPath.value.startsWith(`/internal/${path}/`)
  )
}
function isCustomerLinkCurrent(path: string) {
  const destination = `${accountPath.value}/${path}`
  return currentPath.value === destination || currentPath.value.startsWith(`${destination}/`)
}
const initials = computed(
  () =>
    context.value?.user.name
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '…',
)
watch(
  () => router.currentRoute.value.fullPath,
  async (destination) => {
    if (mobileOpen.value) {
      mobileOpen.value = false
      nuxtApp.hooks.hookOnce('page:finish', async () => {
        await nextTick()
        if (
          router.currentRoute.value.fullPath === destination &&
          document.activeElement === document.body
        ) {
          document.getElementById('main-content')?.focus()
        }
      })
      await nextTick()
      document.getElementById('main-content')?.focus()
    }
  },
)

function clearDashboardData() {
  // Include requests that are still in flight and have no payload data yet.
  clearNuxtData([...Object.keys(nuxtApp.payload.data), ...Object.keys(nuxtApp.payload._errors)])
}

async function signOut() {
  signOutError.value = ''
  try {
    const result = await authClient.signOut()
    if (result.error) {
      signOutError.value = 'Sign out could not be confirmed. Please try again.'
      return
    }
    clearDashboardData()
    await navigateTo('/sign-in')
  } catch {
    signOutError.value = 'Sign out could not be confirmed. Check your connection and try again.'
  }
}
</script>

<template>
  <div
    class="portal min-h-screen bg-casepacket-canvas text-casepacket-heading"
    :class="{ 'customer-portal': !isInternal }"
  >
    <a class="portal-skip" href="#main-content">Skip to content</a>
    <div v-if="error && !context" class="mx-auto max-w-xl px-5 py-20">
      <h1 id="main-content" tabindex="-1" class="portal-page-title">Workspace unavailable</h1>
      <p class="mt-3 text-casepacket-muted">{{ parseApiError(error).text }}</p>
      <button class="portal-button mt-5 mr-4" :disabled="loadingContext" @click="refreshContext()">
        Try again
      </button>
      <NuxtLink class="portal-link mt-5 inline-block" to="/sign-in">Go to sign in</NuxtLink>
    </div>
    <div v-else class="portal-shell" :data-collapsed="sidebarCollapsed">
      <div
        aria-hidden="true"
        :data-open="mobileOpen"
        class="portal-mobile-scrim fixed inset-0 z-30 bg-[var(--scrim)] lg:hidden"
        @click="closeNavigation"
      />
      <FocusScope
        as-child
        :present="mobileOpen"
        :trapped="mobileOpen"
        :loop="mobileOpen"
        @unmount-auto-focus.prevent
      >
        <aside
          id="portal-navigation"
          ref="sidebar"
          :inert="!desktopNavigation && !mobileOpen"
          :role="mobileOpen ? 'dialog' : undefined"
          :aria-modal="mobileOpen || undefined"
          aria-label="Navigation"
          @keydown.esc="closeNavigation"
          class="portal-sidebar"
          :data-drawer-used="drawerUsed || undefined"
          :data-open="mobileOpen"
        >
          <div class="portal-sidebar-brand">
            <NuxtLink
              :to="
                isInternal
                  ? staffHome(context?.staffRole)
                  : accountPath
                    ? `${accountPath}/overview`
                    : '/portal'
              "
              class="portal-logo"
              aria-label="CasePacket"
            >
              <BrandLogo class="portal-wordmark" />
              <img
                class="portal-logo-mark"
                src="/brand/casepacket-mark.svg"
                alt=""
                width="28"
                height="28"
              />
            </NuxtLink>
            <button
              type="button"
              class="portal-icon-button portal-close-navigation"
              aria-label="Close navigation"
              @click="closeNavigation"
            >
              <X :size="20" aria-hidden="true" />
            </button>
          </div>

          <div v-if="!isInternal" class="portal-sidebar-picker">
            <PortalWorkspaceSwitch
              :name="workspaceName"
              :accounts="context?.accounts"
              :current-id="currentAccount?.id"
              :personal="currentAccount?.accountType === 'personal'"
              @select="navigateTo($event)"
            />
          </div>
          <div class="portal-sidebar-scroll">
            <template v-if="isInternal">
              <div class="portal-staff-context">
                <ShieldCheck :size="20" aria-hidden="true" />
                <strong>Administration</strong>
                <span v-if="context?.staffRole">
                  {{
                    context.staffRole === 'super_admin'
                      ? 'Super Admin'
                      : context.staffRole.replaceAll('_', ' ')
                  }}
                </span>
              </div>
              <nav aria-label="Workspace" class="portal-sidebar-nav">
                <template v-for="group in staffGroups" :key="group.label">
                  <div v-if="group.links.length" class="portal-nav-group">
                    <p class="portal-nav-label">{{ group.label }}</p>
                    <TooltipProvider :delay-duration="250"
                      ><TooltipRoot
                        v-for="link in group.links"
                        :key="link.path"
                        :disabled="!desktopNavigation || !sidebarCollapsed"
                      >
                        <TooltipTrigger as-child>
                          <NuxtLink
                            :to="`/internal/${link.path}`"
                            class="portal-nav-link ui-nav-link"
                            :aria-label="link.label"
                            :title="sidebarCollapsed && desktopNavigation ? undefined : link.label"
                            :aria-current="isStaffLinkCurrent(link.path) ? 'page' : undefined"
                          >
                            <component :is="link.icon" :size="18" aria-hidden="true" />
                            <span class="portal-nav-text">{{ link.label }}</span>
                          </NuxtLink>
                        </TooltipTrigger>
                        <TooltipPortal
                          ><TooltipContent side="right" :side-offset="8" class="ui-tooltip">{{
                            link.label
                          }}</TooltipContent></TooltipPortal
                        >
                      </TooltipRoot></TooltipProvider
                    >
                  </div>
                </template>
              </nav>
            </template>
            <nav v-else class="portal-sidebar-nav" aria-label="Workspace">
              <div class="portal-nav-group">
                <TooltipProvider :delay-duration="250"
                  ><TooltipRoot
                    v-for="link in customerLinks"
                    :key="link.path"
                    :disabled="!desktopNavigation || !sidebarCollapsed"
                  >
                    <TooltipTrigger as-child>
                      <NuxtLink
                        :to="`${accountPath}/${link.path}`"
                        class="portal-nav-link customer-side-link ui-nav-link"
                        :aria-label="link.label"
                        :title="sidebarCollapsed && desktopNavigation ? undefined : link.label"
                        :aria-current="isCustomerLinkCurrent(link.path) ? 'page' : undefined"
                      >
                        <component :is="link.icon" :size="18" aria-hidden="true" />
                        <span class="portal-nav-text">{{ link.label }}</span>
                      </NuxtLink>
                    </TooltipTrigger>
                    <TooltipPortal
                      ><TooltipContent side="right" :side-offset="8" class="ui-tooltip">{{
                        link.label
                      }}</TooltipContent></TooltipPortal
                    >
                  </TooltipRoot></TooltipProvider
                >
              </div>
            </nav>
          </div>
          <div class="portal-sidebar-end">
            <template v-if="desktopBrowser && !isInternal && accountPath">
              <a
                href="legal.casepacket.studio:/open"
                class="portal-nav-link portal-launch"
                aria-label="Open desktop app"
                title="Open desktop app"
                @click="launchRequested = true"
              >
                <Monitor :size="18" aria-hidden="true" />
                <span class="portal-nav-text">Open desktop app</span>
              </a>
              <div v-if="launchRequested" role="status">
                <NuxtLink
                  :to="accountPath + '/download'"
                  class="portal-nav-link"
                  title="Install on this computer"
                  aria-label="Install on this computer"
                  @click="closeNavigation"
                >
                  <Download :size="18" aria-hidden="true" />
                  <span class="portal-nav-text">Didn’t open? <u>Install here</u></span>
                </NuxtLink>
              </div>
            </template>
            <NuxtLink
              v-if="!isInternal"
              to="/portal/accounts"
              class="portal-nav-link customer-side-link ui-nav-link"
              aria-label="Manage workspaces"
              title="Manage workspaces"
              :aria-current="currentPath === '/portal/accounts' ? 'page' : undefined"
            >
              <Settings2 :size="18" aria-hidden="true" />
              <span class="portal-nav-text">Manage workspaces</span>
            </NuxtLink>
            <button
              type="button"
              class="portal-nav-link portal-rail-toggle"
              :aria-label="sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'"
              :title="sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'"
              :aria-expanded="!sidebarCollapsed"
              aria-controls="portal-navigation"
              @click="toggleSidebar"
            >
              <ChevronsRight v-if="sidebarCollapsed" :size="18" aria-hidden="true" />
              <ChevronsLeft v-else :size="18" aria-hidden="true" />
              <span class="portal-nav-text">Collapse navigation</span>
            </button>
          </div>
        </aside>
      </FocusScope>

      <div ref="shellMain" class="portal-shell-main" :inert="mobileOpen">
        <header
          class="portal-topbar portal-page-header sticky top-0 z-20 border-b border-casepacket-rule"
          :class="{
            'portal-page-header--inline-actions': inlineActions,
          }"
        >
          <button
            ref="navigationTrigger"
            type="button"
            class="portal-icon-button portal-navigation-trigger"
            aria-label="Open navigation"
            aria-controls="portal-navigation"
            :aria-expanded="mobileOpen"
            @click="openNavigation"
          >
            <Menu :size="20" aria-hidden="true" />
          </button>
          <div class="portal-header-heading">
            <h1 id="portal-page-heading" class="heading-5">{{ title }}</h1>
            <div v-if="description || slots.description" class="portal-header-description body-6">
              <slot name="description">{{ description }}</slot>
            </div>
          </div>
          <div v-if="slots.actions" class="portal-header-actions"><slot name="actions" /></div>
          <div class="portal-header-controls">
            <div v-if="!isInternal" class="portal-mobile-picker">
              <PortalWorkspaceSwitch
                :name="workspaceName"
                :accounts="context?.accounts"
                :current-id="currentAccount?.id"
                :personal="currentAccount?.accountType === 'personal'"
                @select="navigateTo($event)"
              />
            </div>
            <ThemeToggle />
            <DropdownMenuRoot
              ><DropdownMenuTrigger
                class="portal-avatar"
                :aria-label="`Profile for ${context?.user.name}`"
                >{{ initials }}</DropdownMenuTrigger
              ><DropdownMenuPortal
                ><DropdownMenuContent
                  class="portal-menu workspace-menu"
                  :class="{ 'customer-menu': !isInternal }"
                  :side-offset="8"
                  align="end"
                  ><div class="px-3 py-2">
                    <p class="font-semibold wrap-anywhere">{{ context?.user.name }}</p>
                    <p class="break-words text-xs text-casepacket-muted">
                      {{ context?.user.email }}
                    </p>
                  </div>
                  <DropdownMenuSeparator class="my-1 h-px bg-casepacket-rule" />
                  <DropdownMenuItem
                    v-if="context"
                    class="portal-menu-item"
                    @select="navigateTo('/portal/security')"
                  >
                    <LockKeyhole :size="16" aria-hidden="true" />Change password
                  </DropdownMenuItem>
                  <DropdownMenuItem class="portal-menu-item" @select="signOut"
                    ><LogOut :size="16" />Sign out</DropdownMenuItem
                  ></DropdownMenuContent
                ></DropdownMenuPortal
              ></DropdownMenuRoot
            >
          </div>
        </header>
        <p v-if="signOutError" role="alert" class="portal-error mx-5 mt-4">{{ signOutError }}</p>
        <main
          id="main-content"
          tabindex="-1"
          aria-labelledby="portal-page-heading"
          class="portal-shell-content"
        >
          <PortalAsyncContent
            :loading="loading || (!context && !error)"
            :pending="pending"
            :customer="!isInternal"
          >
            <slot />
          </PortalAsyncContent>
        </main>
        <footer v-if="!isInternal" class="customer-footer caption-5">
          <span>CasePacket</span>
          <nav aria-label="Legal">
            <NuxtLink to="/privacy">Privacy</NuxtLink><NuxtLink to="/terms">Terms</NuxtLink>
          </nav>
        </footer>
      </div>
    </div>
  </div>
</template>
