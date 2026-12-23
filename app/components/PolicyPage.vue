<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { playMotion } from '~/composables/useMotion'
import '~/assets/css/policy-page.css'
import site from '~~/content/site.json'

const props = defineProps<{
  title: string
  description: string
  slug: string
  contents: { id: string; label: string }[]
  html: string
}>()
const legalDoc = site.legalDocuments.find(({ slug }) => slug === props.slug)!
useSiteSeo({
  title: `${props.title} | ${site.name}`,
  description: props.description,
  path: legalDoc.path,
  markdownPath: legalDoc.markdownPath,
  breadcrumbName: props.title,
})

const contentsNav = useTemplateRef('contentsNav')
const active = ref(props.contents[0]?.id)
let observer: IntersectionObserver | undefined
let marker: Animation | undefined

async function activate(id: string) {
  if (active.value === id) return
  const current = () => contentsNav.value?.querySelector('[aria-current="location"]')
  const before = current()?.getBoundingClientRect()
  active.value = id
  await nextTick()
  const link = current()
  if (!link || !before) return
  const after = link.getBoundingClientRect()
  marker?.cancel()
  marker = playMotion(
    link,
    [{ translate: '0 ' + (before.top - after.top) + 'px' }, { translate: 'none' }],
    200,
    '::before',
  )
}

onMounted(() => {
  if (!('IntersectionObserver' in window)) return
  const headings = props.contents
    .map(({ id }) => document.getElementById(id))
    .filter((heading): heading is HTMLElement => Boolean(heading))
  if (!headings.length) return
  // The article occupies each section's full height. Observe headings both as
  // they enter the reading band and as they leave it on reverse scrolling.
  observer = new IntersectionObserver(
    () => {
      const line = Math.max(100, innerHeight * 0.28)
      const section = headings.findLast((heading) => heading.getBoundingClientRect().top <= line)
      void activate(section?.id || headings[0]!.id)
    },
    { rootMargin: '-15% 0px -72% 0px' },
  )
  headings.forEach((heading) => observer?.observe(heading))
})

onBeforeUnmount(() => {
  observer?.disconnect()
  marker?.cancel()
})
</script>

<template>
  <LandingInterior policy>
    <main id="policy-content" class="policy-reading" tabindex="-1">
      <div class="policy-progress" aria-hidden="true" />
      <header class="policy-title navy">
        <div class="wrap">
          <NuxtLink to="/" no-prefetch class="inner-crumb policy-back">
            <ArrowLeft :size="16" aria-hidden="true" />
            Back to CasePacket
          </NuxtLink>
          <h1>{{ title }}</h1>
        </div>
      </header>
      <div class="wrap policy-reading-grid">
        <nav ref="contentsNav" class="policy-toc" aria-label="On this page">
          <p>On this page</p>
          <ol>
            <li v-for="{ id, label } in contents" :key="id">
              <a
                :href="'#' + id"
                :aria-current="active === id ? 'location' : undefined"
                @click="activate(id)"
                >{{ label }}</a
              >
            </li>
          </ol>
        </nav>
        <!-- Trusted, repository-owned Markdown is converted to HTML at build time. -->
        <article class="policy-prose" v-html="html" />
      </div>
    </main>
  </LandingInterior>
</template>
