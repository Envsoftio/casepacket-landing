<script setup lang="ts">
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
useResponseHeader('Cache-Control').value = 'no-store'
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
        <li v-for="guide in data.guides" :key="guide.slug" class="guide-card ui-card">
          <p v-if="guide.category" class="guide-meta">{{ guide.category }}</p>
          <h2>
            <NuxtLink :to="guidePath(guide.slug)" no-prefetch>{{ guide.title }}</NuxtLink>
          </h2>
          <p v-if="guide.excerpt">{{ guide.excerpt }}</p>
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
