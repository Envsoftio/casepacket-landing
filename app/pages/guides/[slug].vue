<script setup lang="ts">
import { ChevronDown, Download, List } from '@lucide/vue'
import features from '~~/content/features.json'
import site from '~~/content/site.json'
import {
  guideMatchesFeature,
  guideMarkdownPath,
  guidePath,
  isGuideSlug,
  type GuideResult,
} from '~~/shared/guides'
import '~/assets/css/guides.css'

definePageMeta({ key: (route) => route.path })
const route = useRoute()
const slug = route.params.slug
if (!isGuideSlug(slug))
  throw createError({ statusCode: 404, statusMessage: 'Guide not found', fatal: true })

const { data, error } = await useFetch<GuideResult>('/api/guides/' + slug)
if (error.value || !data.value) {
  const status = error.value?.statusCode === 404 ? 404 : 503
  throw createError({
    statusCode: status,
    statusMessage: status === 404 ? 'Guide not found' : 'Guides are temporarily unavailable',
    fatal: true,
  })
}
const guide = 'guide' in data.value ? data.value.guide : undefined
const canonicalPath = 'redirect' in data.value ? data.value.redirect : guidePath(slug)
if (canonicalPath !== route.path) {
  await navigateTo(
    { path: canonicalPath, query: route.query, hash: route.hash },
    { redirectCode: 301, replace: true },
  )
}
const relatedFeatures = features.filter(
  ({ path }) => guide && guideMatchesFeature(guide.tags, path),
)
const { siteUrl } = useAppConfig().publicSeo
useGuidePage(Boolean(guide && canonicalPath === route.path), guide?.image)
const sections = guide?.tableOfContents.filter(({ level }) => level === 2) ?? []
const contents = sections.length ? sections : (guide?.tableOfContents ?? [])
const minutes = Math.max(
  1,
  Math.ceil((guide?.html.replace(/<[^>]+>/g, ' ').match(/\S+/g)?.length ?? 0) / 220),
)
const expanded = ref(false)
const active = ref('')
let stopTracking: (() => void) | undefined
onMounted(() => {
  const headings = contents.map(({ id }) => document.getElementById(id)).filter((el) => !!el)
  if (!headings.length) return
  function track() {
    active.value = headings.findLast((el) => el.getBoundingClientRect().top <= 140)?.id ?? ''
  }
  track()
  window.addEventListener('scroll', track, { passive: true })
  stopTracking = () => window.removeEventListener('scroll', track)
})
onUnmounted(() => stopTracking?.())

const authors = guide?.authors.filter(({ reviewer }) => !reviewer) ?? []
const reviewers = guide?.authors.filter(({ reviewer }) => reviewer) ?? []

if (guide) {
  const path = guidePath(guide.slug)
  useSiteSeo(
    {
      title: guide.seo.title,
      description: guide.seo.description || 'Read this guide from CasePacket.',
      path,
      canonical: guide.seo.canonical,
      indexable: guide.seo.indexable,
      robots: guide.seo.robots,
      markdownPath:
        guide.seo.canonical === new URL(path, siteUrl).href
          ? guideMarkdownPath(guide.slug)
          : undefined,
      breadcrumbName: guide.title,
      parentBreadcrumb: { name: 'Guides', path: '/guides/' },
      article: {
        image: guide.seo.image,
        imageAlt: guide.seo.imageAlt,
        publishedAt: guide.publishedAt,
        modifiedAt: guide.modifiedAt,
        openGraphTitle: guide.seo.openGraphTitle,
        openGraphDescription: guide.seo.openGraphDescription,
      },
    },
    { marketing: true },
  )

  useHead({
    script: [
      {
        key: 'guide-article-schema',
        type: 'application/ld+json',
        textContent: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Article',
          mainEntityOfPage: reviewers.length
            ? {
                '@type': 'WebPage',
                '@id': guide.seo.canonical,
                reviewedBy: reviewers.map(({ name }) => ({ '@type': 'Person', name })),
              }
            : guide.seo.canonical,
          headline: guide.title,
          articleSection: guide.category,
          keywords: guide.tagTerms?.length ? guide.tagTerms.map(({ name }) => name) : undefined,
          description: guide.seo.description,
          datePublished: guide.publishedAt,
          dateModified: guide.modifiedAt || guide.publishedAt,
          author: authors.length
            ? authors.map(({ name }) => ({ '@type': 'Person', name }))
            : undefined,
          image: guide.seo.image ? new URL(guide.seo.image, siteUrl).href : undefined,
          publisher: { '@type': 'Organization', name: site.name, url: siteUrl },
        }).replace(/</g, '\\u003c'),
      },
    ],
  })
}
</script>

<template>
  <div v-if="guide" class="casepacket-landing">
    <LandingHeader feature />
    <main id="main" class="frame guides">
      <nav class="guides-breadcrumb" aria-label="Breadcrumb">
        <NuxtLink to="/">Home</NuxtLink>
        <span aria-hidden="true">/</span>
        <NuxtLink to="/guides/">Guides</NuxtLink>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{{ guide.title }}</span>
      </nav>
      <article class="guide-article">
        <header class="guide-lead">
          <div class="guides-intro">
            <GuideCategory :guide="guide" />
            <h1>{{ guide.title }}</h1>
            <p v-if="guide.shortAnswer || guide.excerpt" class="guide-answer">
              {{ guide.shortAnswer || guide.excerpt }}
            </p>
            <div class="guide-byline">
              <p v-for="author in authors" :key="author.name" class="guide-author">
                <img
                  v-if="author.name.trim().toLowerCase() === 'riya'"
                  src="/brand/riya-avatar.svg"
                  alt=""
                  width="36"
                  height="36"
                />
                {{ author.name }}
              </p>
              <p v-for="reviewer in reviewers" :key="reviewer.name">
                Reviewed by {{ reviewer.name
                }}<span v-if="reviewer.credentials.length">
                  · {{ reviewer.credentials.join(', ') }}</span
                >
              </p>
              <p v-if="guide.publishedAt" class="guide-meta">
                Published
                <time :datetime="guide.publishedAt">{{ formatGuideDate(guide.publishedAt) }}</time>
              </p>
              <p
                v-if="
                  guide.modifiedAt &&
                  formatGuideDate(guide.modifiedAt) !== formatGuideDate(guide.publishedAt || '')
                "
                class="guide-meta"
              >
                Updated
                <time :datetime="guide.modifiedAt">{{ formatGuideDate(guide.modifiedAt) }}</time>
              </p>
              <p>{{ minutes }} min read</p>
            </div>
            <GuideTags :tags="guide.tagTerms" />
          </div>
          <figure v-if="guide.image" class="guide-hero">
            <img
              :src="guide.image.url"
              fetchpriority="high"
              :alt="guide.image.altText || ''"
              :width="guide.image.width"
              :height="guide.image.height"
            />
            <figcaption v-if="guide.image.caption">{{ guide.image.caption }}</figcaption>
          </figure>
        </header>
        <div class="guide-reading">
          <aside v-if="contents.length || guide.download" class="guide-tools">
            <nav v-if="contents.length" class="guide-contents" aria-label="On this page">
              <strong>On this page</strong>
              <button
                type="button"
                aria-controls="guide-sections"
                :aria-expanded="expanded"
                @click="expanded = !expanded"
              >
                <List :size="18" aria-hidden="true" /> On this page
                <ChevronDown :size="18" aria-hidden="true" />
              </button>
              <ul id="guide-sections" :class="{ expanded }">
                <li v-for="heading in contents" :key="heading.id">
                  <a
                    :href="'#' + heading.id"
                    :aria-current="active === heading.id ? 'location' : undefined"
                    >{{ heading.text }}</a
                  >
                </li>
              </ul>
            </nav>
            <p v-if="guide.download" class="guide-download">
              <a
                :href="'data:text/plain;charset=utf-8,' + encodeURIComponent(guide.download.text)"
                :download="guide.slug + '-' + guide.download.kind + '.txt'"
              >
                <Download :size="16" aria-hidden="true" /> Download
                {{ guide.download.kind === 'checklist' ? 'the checklist' : 'the reference table' }}
                (TXT)
              </a>
            </p>
          </aside>
          <!-- SEOblog sanitizes the published article HTML before returning it. -->
          <div v-if="guide.banner" class="guide-copy">
            <div class="guide-prose" v-html="guide.html.slice(0, guide.banner.position)" />
            <GuideTrial :item="guide.banner" />
            <div class="guide-prose" v-html="guide.html.slice(guide.banner.position)" />
          </div>
          <div v-else class="guide-prose" v-html="guide.html" />
        </div>
      </article>
      <section v-if="guide.related.length" class="guide-related" aria-labelledby="related-guides">
        <h2 id="related-guides">Related guides</h2>
        <ul>
          <li v-for="related in guide.related" :key="related.slug">
            <NuxtLink :to="guidePath(related.slug)" no-prefetch>{{ related.title }}</NuxtLink>
          </li>
        </ul>
      </section>
      <section v-if="relatedFeatures.length" class="guide-related" aria-labelledby="related-tools">
        <h2 id="related-tools">Related CasePacket tools</h2>
        <ul>
          <li v-for="feature in relatedFeatures" :key="feature.path">
            <NuxtLink :to="feature.path">{{ feature.breadcrumbName }}</NuxtLink>
          </li>
        </ul>
      </section>
    </main>
    <LandingFooter />
  </div>
</template>
