<script setup lang="ts">
import {
  DropdownMenuRoot,
  DropdownMenuTrigger,
  DropdownMenuPortal,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from 'reka-ui'
import { ArrowUpRight, Menu, X, Zap } from '@lucide/vue'
import { playMotion } from '~/composables/useMotion'
import '~/assets/css/landing-header.css'

const props = defineProps<{ feature?: boolean }>()
const links = [
  ['Product', '#product'],
  ['PDF Tools', '#pdf-engine'],
  ['Workflow', '#workflow'],
  ['Automation', '#automation'],
  ['Document Privacy', '#local-processing'],
  ['FAQ', '#faq'],
] as const
const current = ref('')
const heroPassed = ref(false)
const scrolled = ref(false)
const nav = useTemplateRef('nav')
const top = useTemplateRef('top')
const destination = (anchor: string) => (props.feature ? '/' + anchor : anchor)
let topObserver: IntersectionObserver | undefined
let indicator: Animation | undefined
async function selectAnchor(href: string) {
  if (props.feature || current.value === href) return
  const old = nav.value?.querySelector('.current')?.getBoundingClientRect()
  current.value = href
  await nextTick()
  const link = nav.value?.querySelector<HTMLElement>('.current')
  const next = link?.getBoundingClientRect()
  if (!old || !next?.width || !link) return
  indicator?.cancel()
  indicator = playMotion(
    link,
    [
      { translate: old.left - next.left + 'px 0', scale: old.width / next.width + ' 1' },
      { translate: 'none', scale: 'none' },
    ],
    200,
    '::before',
  )
}
let navigationObserver: IntersectionObserver | undefined
let heroObserver: IntersectionObserver | undefined

onMounted(() => {
  if (!('IntersectionObserver' in window)) return

  if (!props.feature) {
    navigationObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) void selectAnchor('#' + entry.target.id)
      },
      { rootMargin: '-8% 0px -48% 0px' },
    )
    for (const [, href] of links) {
      const element = document.querySelector(href)
      if (element) navigationObserver.observe(element)
    }
  }

  if (top.value) {
    topObserver = new IntersectionObserver(([entry]) => {
      scrolled.value = !entry?.isIntersecting
    })
    topObserver.observe(top.value)
  }

  const hero = document.querySelector(
    props.feature ? '.feature-hero-copy .primary' : '.hero-actions .primary',
  )
  if (hero) {
    heroObserver = new IntersectionObserver(([entry]) => {
      if (entry) heroPassed.value = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0
    })
    heroObserver.observe(hero)
  }
})

onBeforeUnmount(() => {
  navigationObserver?.disconnect()
  heroObserver?.disconnect()
  topObserver?.disconnect()
  indicator?.cancel()
})
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <span ref="top" class="landing-top" aria-hidden="true" />
  <header class="casepacket-header" :data-scrolled="scrolled">
    <div class="frame header-inner">
      <a :href="feature ? '/' : '#top'" aria-label="CasePacket home"><BrandLogo /></a>
      <nav aria-label="Main navigation" class="casepacket-nav" ref="nav">
        <a
          v-for="[name, href] in links"
          :key="href"
          :href="destination(href)"
          :class="{ current: current === href }"
          :aria-current="current === href ? 'location' : undefined"
          @click="selectAnchor(href)"
        >
          {{ name }}
        </a>
      </nav>
      <div class="header-actions">
        <ThemeToggle />
        <NuxtLink to="/sign-in" class="header-portal-link" no-prefetch>Sign in</NuxtLink>
        <NuxtLink
          class="action primary header-access"
          :class="{ 'header-access-quiet': !heroPassed }"
          to="/sign-up"
          no-prefetch
        >
          <Zap aria-hidden="true" />
          Start free 7-day trial
        </NuxtLink>
        <DropdownMenuRoot>
          <DropdownMenuTrigger class="mobile-links-trigger" aria-label="Navigation">
            <Menu :size="20" aria-hidden="true" />
            <X :size="20" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              align="end"
              :side-offset="8"
              :collision-padding="16"
              class="casepacket-options landing-mobile-nav"
            >
              <DropdownMenuItem
                v-for="([name, href], index) in links"
                :key="href"
                :style="{ '--nav-delay': `${index * 60}ms` }"
                as-child
              >
                <a
                  class="casepacket-option"
                  :href="destination(href)"
                  :aria-current="current === href ? 'location' : undefined"
                  @click="selectAnchor(href)"
                >
                  {{ name }}
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator class="menu-divider" />
              <DropdownMenuItem as-child>
                <NuxtLink to="/sign-in" class="casepacket-option" no-prefetch>
                  Sign in
                  <ArrowUpRight :size="14" />
                </NuxtLink>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </div>
    </div>
  </header>
</template>
