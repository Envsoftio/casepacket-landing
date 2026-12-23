<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import { guideListingPath, guideListingSeo, parseGuideQuery } from '~~/shared/guide-listings'
import { guidePath, type GuideList } from '~~/shared/guides'

definePageMeta({ layout: 'guides', key: (route) => route.fullPath.split('#')[0] || '/guides/' })
const route = useRoute()
const query = parseGuideQuery(route.query)
if (!query)
  throw createError({ statusCode: 404, statusMessage: 'Guide listing not found', fatal: true })
const { category, tag, cursor } = query
const baseURL = useGuideOrigin()
const { data, error } = await useFetch<GuideList>('/api/guides', { baseURL, query: { ...query } })
if (error.value || !data.value) {
  const status = error.value?.statusCode === 400 ? 404 : 503
  throw createError({
    statusCode: status,
    statusMessage:
      status === 404 ? 'Guide listing not found' : 'Guides are temporarily unavailable',
    fatal: true,
  })
}
const guides = data.value.guides.map((guide) => resolveGuideImage(guide, baseURL))
if ((category || tag || cursor) && !guides.length)
  throw createError({ statusCode: 404, statusMessage: 'Guide listing not found', fatal: true })

const { filterName, ...seo } = guideListingSeo(query, data.value)
useGuidePage(Boolean(guides.length), guides[0]?.image)
useSiteSeo(seo, { marketing: true })

// Nuxt preserves the scroll position when only the query changes. A shorter
// collection can otherwise open at the footer after following a topic link.
if (import.meta.client && !useNuxtApp().isHydrating && !route.hash) {
  onMounted(() => window.scrollTo({ top: 0, behavior: 'instant' }))
}
</script>

<template>
  <main id="main" class="guides" tabindex="-1">
    <header class="guide-banner navy">
      <div class="wrap">
        <nav class="guides-breadcrumb" aria-label="Breadcrumb">
          <NuxtLink to="/" prefetch-on="interaction">Home</NuxtLink>
          <span aria-hidden="true">/</span>
          <NuxtLink v-if="filterName" to="/guides/">Guides</NuxtLink>
          <span v-else aria-current="page">Guides</span>
          <template v-if="filterName">
            <span aria-hidden="true">/</span>
            <span aria-current="page">{{ filterName }}</span>
          </template>
        </nav>
        <div class="guides-intro">
          <h1 v-if="filterName">
            Guides <em>{{ filterName }}</em>
          </h1>
          <h1 v-else>Practical guides <em>for advocates</em></h1>
          <p>{{ seo.description }}</p>
        </div>
      </div>
    </header>
    <div class="wrap guide-collection">
      <ul v-if="guides.length" class="guide-list">
        <li v-for="(guide, index) in guides" :key="guide.slug" class="guide-card">
          <img
            v-if="guide.image"
            :src="guide.image.url"
            :alt="guide.image.altText || ''"
            :width="guide.image.width"
            :height="guide.image.height"
            :loading="index ? 'lazy' : 'eager'"
            :fetchpriority="index ? 'auto' : 'high'"
          />
          <div class="guide-card-copy">
            <GuideCategory :guide="guide" />
            <h2 :id="`guide-title-${guide.slug}`">{{ guide.title }}</h2>
            <p v-if="guide.excerpt">{{ guide.excerpt }}</p>
            <GuideTags :tags="guide.tagTerms" />
            <div class="guide-card-footer">
              <NuxtLink
                class="guide-card-link"
                :to="guidePath(guide.slug)"
                :external="!!baseURL"
                :aria-labelledby="`guide-action-${guide.slug} guide-title-${guide.slug}`"
                :id="`guide-action-${guide.slug}`"
                >Read guide <ArrowRight :size="18" aria-hidden="true"
              /></NuxtLink>
              <time v-if="guide.publishedAt" :datetime="guide.publishedAt">{{
                formatGuideDate(guide.publishedAt)
              }}</time>
            </div>
          </div>
        </li>
      </ul>
      <p v-else class="guide-meta">No guides have been published yet.</p>
      <nav
        v-if="cursor || data?.nextCursor || filterName"
        aria-label="Guide pages"
        class="guides-pagination"
      >
        <NuxtLink v-if="filterName" to="/guides/" class="button outline">All guides</NuxtLink>
        <NuxtLink v-if="cursor" :to="guideListingPath({ category, tag })" class="button outline"
          >First page</NuxtLink
        >
        <NuxtLink
          v-if="data?.nextCursor"
          :to="guideListingPath({ category, tag, cursor: data.nextCursor })"
          rel="next"
          class="button outline"
          >Next page</NuxtLink
        >
      </nav>
    </div>
  </main>
</template>
