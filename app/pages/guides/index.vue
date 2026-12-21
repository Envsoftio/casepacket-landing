<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import features from '~~/content/features.json'
import { guidePath, type GuideList } from '~~/shared/guides'
import '~/assets/css/guides.css'

definePageMeta({ key: (route) => route.fullPath.split('#')[0] || '/guides/' })
const route = useRoute()
const tag = typeof route.query.tag === 'string' ? route.query.tag : undefined
const category = typeof route.query.category === 'string' ? route.query.category : undefined
const cursor = typeof route.query.cursor === 'string' ? route.query.cursor : undefined
const feature = features.find(({ path }) => path === '/' + tag + '/')
const description =
  'Prepare a paper book, check scanned annexures or compare court bundle software. Follow worked examples and checklists for Indian legal practice.'
const { data, error } = await useFetch<GuideList>('/api/guides', {
  query: { tag, category, cursor },
})
if (error.value) {
  const status = error.value.statusCode === 400 ? 400 : 503
  throw createError({
    statusCode: status,
    statusMessage: status === 400 ? 'Invalid guide request' : 'Guides are temporarily unavailable',
    fatal: true,
  })
}
const guides = data.value?.guides ?? []
const categoryName =
  category &&
  (guides.find((g) => g.categorySlug === category)?.category || category.replaceAll('-', ' '))
const tagName =
  tag &&
  (guides.flatMap((g) => g.tagTerms ?? []).find((t) => t.slug === tag)?.name ||
    feature?.breadcrumbName ||
    tag.replaceAll('-', ' '))
const filterName = [categoryName, tagName].filter(Boolean).join(' · ')
const title = filterName ? 'Guides · ' + filterName : 'Practical guides for advocates'
useGuidePage(Boolean(data.value?.guides.length), data.value?.guides[0]?.image)
useSiteSeo(
  {
    title: filterName ? title : 'Court Bundle and Legal PDF Guides for Advocates | CasePacket',
    description,
    path: '/guides/',
    breadcrumbName: 'Guides',
    indexable: Boolean(data.value?.guides.length && !cursor && !filterName),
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
        <NuxtLink v-if="filterName" to="/guides/" aria-current-value="false">Guides</NuxtLink>
        <span v-else aria-current="page">Guides</span>
        <template v-if="filterName">
          <span aria-hidden="true">/</span>
          <span aria-current="page">{{ filterName }}</span>
        </template>
      </nav>
      <header class="guides-intro">
        <h1>{{ title }}</h1>
        <p>{{ description }}</p>
      </header>
      <ul v-if="data?.guides.length" class="guide-list">
        <li v-for="(guide, index) in data.guides" :key="guide.slug" class="guide-card">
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
      <p v-else class="guide-meta">
        {{
          filterName
            ? 'No guides have been published for this topic yet.'
            : 'No guides have been published yet.'
        }}
      </p>
      <nav
        v-if="cursor || data?.nextCursor || filterName"
        aria-label="Guide pages"
        class="guides-pagination"
      >
        <NuxtLink v-if="filterName" to="/guides/" class="ui-button">All guides</NuxtLink>
        <NuxtLink
          v-if="cursor"
          :to="{ path: '/guides/', query: { category, tag } }"
          class="ui-button"
          >First page</NuxtLink
        >
        <NuxtLink
          v-if="data?.nextCursor"
          :to="{ path: '/guides/', query: { category, tag, cursor: data.nextCursor } }"
          rel="next"
          class="ui-button"
          >Next page</NuxtLink
        >
      </nav>
    </main>
    <LandingFooter />
  </div>
</template>
