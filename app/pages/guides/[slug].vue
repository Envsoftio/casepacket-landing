<script setup lang="ts">
import features from '~~/content/features.json'
import site from '~~/content/site.json'
import { guideMarkdownPath, guidePath, isGuideSlug, type GuideResult } from '~~/shared/guides'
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
useResponseHeader('Cache-Control').value = 'no-store'
const guide = 'guide' in data.value ? data.value.guide : undefined
const canonicalPath = 'redirect' in data.value ? data.value.redirect : guidePath(slug)
if (canonicalPath !== route.path) {
  await navigateTo(
    { path: canonicalPath, query: route.query, hash: route.hash },
    { redirectCode: 301, replace: true },
  )
}
const relatedFeatures = features.filter(({ path }) => guide?.tags.includes(path.slice(1, -1)))
const { siteUrl } = useAppConfig().publicSeo
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
const formatDate = (value: string) =>
  Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : value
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
        <header class="guides-intro">
          <p v-if="guide.category" class="guide-meta">{{ guide.category }}</p>
          <h1>{{ guide.title }}</h1>
          <p
            v-if="
              guide.excerpt &&
              guide.excerpt !== guide.shortAnswer &&
              (!guide.shortAnswer || guide.excerpt !== guide.seo.description)
            "
          >
            {{ guide.excerpt }}
          </p>
          <div class="guide-byline">
            <p v-for="author in authors" :key="author.name">
              By {{ author.name
              }}<span v-if="author.credentials.length"> · {{ author.credentials.join(', ') }}</span>
            </p>
            <p v-for="reviewer in reviewers" :key="reviewer.name">
              Reviewed by {{ reviewer.name
              }}<span v-if="reviewer.credentials.length">
                · {{ reviewer.credentials.join(', ') }}</span
              >
            </p>
            <p v-if="guide.publishedAt" class="guide-meta">
              Published
              <time :datetime="guide.publishedAt">{{ formatDate(guide.publishedAt) }}</time>
            </p>
            <p v-if="guide.modifiedAt && guide.modifiedAt !== guide.publishedAt" class="guide-meta">
              Updated <time :datetime="guide.modifiedAt">{{ formatDate(guide.modifiedAt) }}</time>
            </p>
          </div>
        </header>
        <figure v-if="guide.image" class="guide-hero">
          <img
            :src="guide.image.url"
            :alt="guide.image.altText || ''"
            :width="guide.image.width"
            :height="guide.image.height"
          />
          <figcaption v-if="guide.image.caption">{{ guide.image.caption }}</figcaption>
        </figure>
        <aside v-if="guide.shortAnswer" class="guide-answer">
          <p>{{ guide.shortAnswer }}</p>
        </aside>
        <nav v-if="guide.tableOfContents.length" class="guide-contents" aria-label="On this page">
          <strong>On this page</strong>
          <ul>
            <li
              v-for="heading in guide.tableOfContents"
              :key="heading.id"
              :data-level="heading.level"
            >
              <a :href="'#' + heading.id">{{ heading.text }}</a>
            </li>
          </ul>
        </nav>
        <p v-if="guide.download" class="guide-download">
          <a
            :href="'data:text/plain;charset=utf-8,' + encodeURIComponent(guide.download.text)"
            :download="guide.slug + '-' + guide.download.kind + '.txt'"
          >
            Download
            {{ guide.download.kind === 'checklist' ? 'the checklist' : 'the reference table' }}
            (TXT)
          </a>
        </p>
        <!-- SEOblog sanitizes the published article HTML before returning it. -->
        <div class="guide-prose" v-html="guide.html" />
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
