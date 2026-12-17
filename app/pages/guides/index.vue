<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import features from '~~/content/features.json'
import { guidePath, type GuideList } from '~~/shared/guides'
import '~/assets/css/guides.css'

definePageMeta({ key: (route) => route.fullPath.split('#')[0] || '/guides/' })
const route = useRoute()
const tag = typeof route.query.tag === 'string' ? route.query.tag : undefined
const cursor = typeof route.query.cursor === 'string' ? route.query.cursor : undefined
const feature = features.find(({ path }) => path === '/' + tag + '/')
const title = feature ? feature.breadcrumbName + ' guides' : 'CasePacket guides'
const description =
  'Practical guides for organising case files, preparing court bundles, and working with legal PDFs.'
const { data, error } = await useFetch<GuideList>('/api/guides', { query: { tag, cursor } })
if (error.value) {
  const status = error.value.statusCode === 400 ? 400 : 503
  throw createError({
    statusCode: status,
    statusMessage: status === 400 ? 'Invalid guide request' : 'Guides are temporarily unavailable',
    fatal: true,
  })
}
useGuidePage(Boolean(data.value?.guides.length), data.value?.guides[0]?.image)
useSiteSeo(
  {
    title,
    description,
    path: '/guides/',
    breadcrumbName: 'Guides',
    indexable: Boolean(data.value?.guides.length && !cursor && !tag),
  },
  { marketing: true },
)
</script>

<template>
  <div class="casepacket-landing">
    <LandingHeader feature />
    <main id="main" class="frame guides">
      <nav class="guides-breadcrumb" aria-label="Breadcrumb">
        <NuxtLink to="/">Home</NuxtLink>
        <span aria-hidden="true">/</span>
        <NuxtLink v-if="tag" to="/guides/">Guides</NuxtLink>
        <span v-else aria-current="page">Guides</span>
        <template v-if="tag">
          <span aria-hidden="true">/</span>
          <span aria-current="page">{{ feature?.breadcrumbName || tag }}</span>
        </template>
      </nav>
      <header class="guides-intro">
        <h1>{{ title }}</h1>
        <p>{{ description }}</p>
      </header>
      <ul v-if="data?.guides.length" class="guide-list">
        <li v-for="(guide, index) in data.guides" :key="guide.slug" class="guide-card">
          <NuxtLink
            class="guide-card-link"
            :to="guidePath(guide.slug)"
            :aria-labelledby="`guide-action-${guide.slug} guide-title-${guide.slug}`"
          >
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
              <p v-if="guide.category" class="guide-topic">{{ guide.category }}</p>
              <h2 :id="`guide-title-${guide.slug}`">{{ guide.title }}</h2>
              <p v-if="guide.excerpt">{{ guide.excerpt }}</p>
              <div class="guide-card-footer">
                <span :id="`guide-action-${guide.slug}`"
                  >Read guide <ArrowRight :size="18" aria-hidden="true"
                /></span>
                <time v-if="guide.publishedAt" :datetime="guide.publishedAt">{{
                  formatGuideDate(guide.publishedAt)
                }}</time>
              </div>
            </div>
          </NuxtLink>
        </li>
      </ul>
      <p v-else class="guide-meta">
        {{
          tag
            ? 'No guides have been published for this topic yet.'
            : 'No guides have been published yet.'
        }}
      </p>
      <nav
        v-if="cursor || data?.nextCursor || tag"
        aria-label="Guide pages"
        class="guides-pagination"
      >
        <NuxtLink v-if="tag" to="/guides/" class="ui-button">All guides</NuxtLink>
        <NuxtLink v-if="cursor" :to="{ path: '/guides/', query: { tag } }" class="ui-button"
          >First page</NuxtLink
        >
        <NuxtLink
          v-if="data?.nextCursor"
          :to="{ path: '/guides/', query: { tag, cursor: data.nextCursor } }"
          rel="next"
          class="ui-button"
          >Next page</NuxtLink
        >
      </nav>
    </main>
    <LandingFooter />
  </div>
</template>
