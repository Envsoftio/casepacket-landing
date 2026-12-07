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
import site from '~~/content/site.json'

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
let navigationObserver: IntersectionObserver | undefined
let heroObserver: IntersectionObserver | undefined

onMounted(() => {
  if (!('IntersectionObserver' in window)) return

  navigationObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) if (entry.isIntersecting) current.value = '#' + entry.target.id
    },
    { rootMargin: '-8% 0px -48% 0px' },
  )
  for (const [, href] of links) {
    const element = document.querySelector(href)
    if (element) navigationObserver.observe(element)
  }

  const hero = document.getElementById('landing-hero')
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
})
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="casepacket-header">
    <div class="frame header-inner">
      <a href="#top" aria-label="CasePacket home"><BrandLogo /></a>
      <nav aria-label="Main navigation" class="casepacket-nav">
        <a
          v-for="[name, href] in links"
          :key="href"
          :href="href"
          :class="{ current: current === href }"
          :aria-current="current === href ? 'location' : undefined"
          @click="current = href"
        >
          {{ name }}
        </a>
      </nav>
      <div class="header-actions">
        <NuxtLink
          class="action primary header-access"
          :class="{ 'header-access-hidden': !heroPassed }"
          to="/sign-up"
        >
          <Zap aria-hidden="true" />
          Start free 7-day trial
        </NuxtLink>
        <ThemeToggle />
        <NuxtLink to="/sign-in" class="header-portal-link">Sign in</NuxtLink>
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
                  :href="href"
                  :aria-current="current === href ? 'location' : undefined"
                  @click="current = href"
                >
                  {{ name }}
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator class="menu-divider" />
              <DropdownMenuItem as-child>
                <NuxtLink to="/sign-in" class="casepacket-option">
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
  <div class="frame landing-utility">
    <span>Desktop app for {{ site.platforms.join(' and ') }}</span>
  </div>
</template>
