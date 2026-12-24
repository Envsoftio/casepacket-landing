<script setup lang="ts">
import { ArrowRight, FileText, FolderOpen, ListChecks } from '@lucide/vue'
import '~/assets/css/feature-page.css'
import { guidePath } from '~~/shared/guides'
import site from '~~/content/site.json'
import featureCopy from '~~/content/feature-copy.json'
import features from '~~/content/features.json'

const route = useRoute()
const { guidesEnabled } = useAppConfig()
const page = features.find(({ path }) => path === route.path.replace(/\/?$/, '/'))
if (!page) throw createError({ statusCode: 404, statusMessage: 'Page not found' })

const copy = featureCopy[page.path as keyof typeof featureCopy]
const workedExample = 'workedExample' in copy ? copy.workedExample : undefined
const guide = 'guide' in copy ? copy.guide : undefined
const related = features.filter(({ path }) => copy.related.includes(path))
// Only split off a complete closing phrase. New headings render intact by default.
type HeroPhoto = { width: number; height: number; alt: string; srcset?: string; sizes?: string }
const artwork: Record<string, [photo: string, emphasis: string, attributes?: HeroPhoto]> = {
  '/court-bundle-software/': ['court-team', 'for legal teams'],
  '/pdf-pagination-software/': [
    'casepacket-affidavit-pagination-hero',
    'for court bundles',
    {
      width: 1536,
      height: 1024,
      alt: 'Indian advocate reviewing consecutively numbered court documents with an inserted affidavit and updated index.',
      srcset: [
        '/home/casepacket-affidavit-pagination-hero-600.webp 600w',
        '/home/casepacket-affidavit-pagination-hero-960.webp 960w',
        '/home/casepacket-affidavit-pagination-hero.webp 1536w',
      ].join(', '),
      sizes: '(max-width: 760px) 100vw, 53vw',
    },
  ],
  '/legal-document-ocr/': [
    'casepacket-legal-document-ocr-hero',
    'legal documents',
    {
      width: 1536,
      height: 1024,
      alt: 'Legal document OCR highlighting invoice reference INV 1048 in a scanned court annexure.',
    },
  ],
  '/pdf-indexing-bookmarks/': [
    'casepacket-pdf-indexing-bookmarks-hero',
    'for court bundles',
    {
      width: 1536,
      height: 1024,
      alt: 'The selected PDF bookmark “3.2 Delivery and records” matches the agreement clause on screen. The printed index lists Agreement on pages 43–81.',
      srcset: [
        '/home/casepacket-pdf-indexing-bookmarks-hero-600.webp 600w',
        '/home/casepacket-pdf-indexing-bookmarks-hero-960.webp 960w',
        '/home/casepacket-pdf-indexing-bookmarks-hero.webp 1536w',
      ].join(', '),
      sizes: '(max-width: 760px) 100vw, min(54vw, 990px)',
    },
  ],
  '/legal-document-management/': ['firm', 'for case files'],
  '/local-ai-legal-document-review/': [
    'casepacket-local-ai-review-hero',
    'legal document review',
    {
      width: 1536,
      height: 1024,
      alt: 'Indian advocate verifying an AI-generated document finding against an original receipt using CasePacket’s local AI review.',
      srcset: [
        '/home/casepacket-local-ai-review-hero-600.webp 600w',
        '/home/casepacket-local-ai-review-hero-960.webp 960w',
        '/home/casepacket-local-ai-review-hero.webp 1536w',
      ].join(', '),
      sizes: '(max-width: 760px) 100vw, min(54vw, 960px)',
    },
  ],
  '/legal-chronology-software/': [
    'casepacket-list-of-dates-hero',
    'from case papers',
    {
      width: 1536,
      height: 1024,
      alt: 'Indian advocate reviewing a legal chronology and verifying hearing dates against court order references.',
      srcset: [
        '/home/casepacket-list-of-dates-hero-600.webp 600w',
        '/home/casepacket-list-of-dates-hero-960.webp 960w',
        '/home/casepacket-list-of-dates-hero.webp 1536w',
      ].join(', '),
      sizes: '(max-width: 760px) 100vw, min(54vw, 960px)',
    },
  ],
  '/pdf-compression/': [
    'casepacket-pdf-compression-hero',
    'and scanned annexures',
    {
      width: 1536,
      height: 1024,
      alt: 'Legal PDF compression comparison showing stamp clarity in Balanced 9 MB and Smallest 6 MB files.',
      srcset: [
        '/home/casepacket-pdf-compression-hero-600.webp 600w',
        '/home/casepacket-pdf-compression-hero-960.webp 960w',
        '/home/casepacket-pdf-compression-hero.webp 1536w',
      ].join(', '),
      sizes: '(max-width: 760px) 100vw, min(54vw, 960px)',
    },
  ],
}
const [photo, ending, photoAttributes = { alt: '' }] = artwork[page.path] ?? ['court-team', '']
const emphasis = copy.heading.endsWith(ending) ? ending : ''
const title = copy.heading.slice(0, copy.heading.length - emphasis.length)
const sectionIcons = [FolderOpen, FileText, ListChecks]
const transitionName = (path: string) => 'feature-' + path.split('/')[1]
useSiteSeo(page, { marketing: true })
</script>

<template>
  <LandingInterior>
    <main id="main" class="feature-page" tabindex="-1">
      <article>
        <header
          class="hero navy feature-transition"
          :class="{
            'pagination-hero': page.path === '/pdf-pagination-software/',
            'ocr-hero': page.path === '/legal-document-ocr/',
            'indexing-hero': page.path === '/pdf-indexing-bookmarks/',
            'review-hero': page.path === '/local-ai-legal-document-review/',
            'chronology-hero': page.path === '/legal-chronology-software/',
            'compression-hero': page.path === '/pdf-compression/',
          }"
          :style="{ '--feature-name': transitionName(page.path) }"
        >
          <img
            class="hero-photo"
            :src="'/home/' + photo + '.webp'"
            v-bind="photoAttributes"
            fetchpriority="high"
          />
          <div class="wrap">
            <div class="hero-text">
              <nav class="inner-crumb" aria-label="Breadcrumb">
                <NuxtLink to="/" prefetch-on="interaction">Home</NuxtLink>
                <span aria-hidden="true">/</span>
                <span aria-current="page">{{ page.breadcrumbName }}</span>
              </nav>
              <h1>
                <span>{{ title }}</span><em v-if="emphasis">{{ emphasis }}</em>
              </h1>
              <p>{{ copy.intro }}</p>
              <div class="actions">
                <LandingTrialLink placement="feature_hero" class="button solid">
                  Start free 7-day trial <ArrowRight aria-hidden="true" />
                </LandingTrialLink>
                <NuxtLink
                  :to="workedExample ? '#worked-example' : '/#' + copy.exampleAnchor"
                  prefetch-on="interaction"
                  class="feature-action"
                >
                  {{ workedExample ? 'See the worked example' : copy.exampleLabel }}
                  <ArrowRight aria-hidden="true" />
                </NuxtLink>
              </div>
            </div>
          </div>
        </header>

        <section aria-labelledby="feature-workflow" class="feature-band">
          <div class="wrap">
            <h2 id="feature-workflow">How it works</h2>
            <div class="feature-steps" data-reveal>
              <section
                v-for="([heading, body], index) in copy.sections"
                :key="heading"
                class="feature-step"
                data-reveal-item
              >
                <span class="step-icon"
                  ><component :is="sectionIcons[index]" aria-hidden="true"
                /></span>
                <h3>{{ heading }}</h3>
                <p>{{ body }}</p>
              </section>
            </div>
          </div>
        </section>

        <section
          v-if="workedExample"
          id="worked-example"
          aria-labelledby="worked-example-heading"
          class="feature-band feature-example"
        >
          <div class="wrap feature-example-grid">
            <div>
              <h2 id="worked-example-heading">{{ workedExample.heading }}</h2>
              <p>{{ workedExample.intro }}</p>
              <ol class="feature-example-steps">
                <li v-for="step in workedExample.steps" :key="step">{{ step }}</li>
              </ol>
              <NuxtLink
                :to="'/#' + copy.exampleAnchor"
                class="feature-action"
                prefetch-on="interaction"
              >
                {{ copy.exampleLabel }}
                <ArrowRight :size="16" aria-hidden="true" />
              </NuxtLink>
            </div>
            <div class="feature-example-paper" data-reveal>
              <table class="ui-table">
                <caption>
                  {{
                    workedExample.caption
                  }}
                </caption>
                <thead>
                  <tr>
                    <th v-for="column in workedExample.columns" :key="column" scope="col">
                      {{ column }}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="[label, value] in workedExample.index" :key="label" data-reveal-item>
                    <th scope="row">{{ label }}</th>
                    <td>{{ value }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section aria-labelledby="feature-faq" class="feature-band">
          <div class="wrap feature-faq-grid">
            <h2 id="feature-faq">Frequently asked questions</h2>
            <div>
              <div v-for="[question, answer] in copy.faq" :key="question" class="feature-answer">
                <h3>{{ question }}</h3>
                <p>{{ answer }}</p>
              </div>
            </div>
          </div>
        </section>

        <nav aria-labelledby="related-features" class="feature-band feature-related">
          <div class="wrap feature-related-grid">
            <h2 id="related-features">Related features</h2>
            <ul class="feature-links">
              <li v-for="feature in related" :key="feature.path">
                <NuxtLink
                  :to="feature.path"
                  no-prefetch
                  class="feature-related-link feature-transition"
                  :style="{ '--feature-name': transitionName(feature.path) }"
                >
                  {{ feature.breadcrumbName }}
                  <ArrowRight :size="16" aria-hidden="true" />
                </NuxtLink>
              </li>
            </ul>
            <NuxtLink
              v-if="guidesEnabled"
              :to="guide ? guidePath(guide.slug) : '/guides/'"
              class="feature-action"
              no-prefetch
            >
              {{ guide ? guide.label : 'Browse practical guides for advocates' }}
              <ArrowRight :size="16" aria-hidden="true" />
            </NuxtLink>
          </div>
        </nav>
        <div class="wrap">
          <section class="feature-close" aria-labelledby="feature-close-title">
            <h2 id="feature-close-title">
              {{
                'trialHeading' in copy
                  ? copy.trialHeading
                  : 'Prepare your next court bundle with CasePacket'
              }}
            </h2>
            <p>{{ site.trialStart }}</p>
            <LandingTrialLink placement="feature_closing" class="button solid">
              Start free 7-day trial <ArrowRight :size="16" aria-hidden="true" />
            </LandingTrialLink>
          </section>
        </div>
      </article>
    </main>
  </LandingInterior>
</template>
