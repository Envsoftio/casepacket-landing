<script setup lang="ts">
import { ArrowRight, ChevronRight, FileText, FolderOpen, ListChecks } from '@lucide/vue'
import '~/assets/css/feature-page.css'
import featureCopy from '~~/content/feature-copy.json'
import features from '~~/content/features.json'

const route = useRoute()
const { guidesEnabled } = useAppConfig()
const page = features.find(({ path }) => path === route.path.replace(/\/?$/, '/'))
if (!page) throw createError({ statusCode: 404, statusMessage: 'Page not found' })

const copy = featureCopy[page.path as keyof typeof featureCopy]
const workedExample = 'workedExample' in copy ? copy.workedExample : undefined
const related = features.filter(({ path }) => copy.related.includes(path))
const sectionIcons = [FolderOpen, FileText, ListChecks]
const transitionName = (path: string) => 'feature-' + path.split('/')[1]
useSiteSeo(page, { marketing: true })
</script>

<template>
  <div class="casepacket-landing feature-page">
    <LandingHeader feature />
    <main id="main">
      <nav class="frame feature-breadcrumb" aria-label="Breadcrumb">
        <ol>
          <li><NuxtLink to="/" class="ui-nav-link">Home</NuxtLink></li>
          <li aria-hidden="true"><ChevronRight :size="14" /></li>
          <li aria-current="page">{{ page.breadcrumbName }}</li>
        </ol>
      </nav>
      <article>
        <header
          class="feature-page-hero feature-transition"
          :style="{ '--feature-name': transitionName(page.path) }"
        >
          <div class="frame feature-hero-grid">
            <div class="feature-hero-copy">
              <p class="feature-eyebrow">{{ page.breadcrumbName }}</p>
              <h1>{{ copy.heading }}</h1>
              <p class="feature-intro">{{ copy.intro }}</p>
              <LandingTrialLink class="action primary">Start free 7-day trial</LandingTrialLink>
            </div>
            <figure class="feature-preview">
              <figcaption>
                <span class="icon-tile"><ListChecks :size="22" aria-hidden="true" /></span>
                At a glance
              </figcaption>
              <ul class="feature-preview-facts">
                <li v-for="[heading] in copy.sections" :key="heading">{{ heading }}</li>
              </ul>
              <NuxtLink
                :to="workedExample ? '#worked-example' : '/#' + copy.exampleAnchor"
                class="feature-example-link ui-action-link"
              >
                {{ workedExample ? 'See the worked example' : copy.exampleLabel }}
                <ArrowRight :size="16" aria-hidden="true" />
              </NuxtLink>
            </figure>
          </div>
        </header>

        <section aria-labelledby="feature-workflow" class="feature-band">
          <div class="frame">
            <h2 id="feature-workflow">How it works</h2>
            <div class="feature-card-grid" data-reveal="scale">
              <section
                v-for="([heading, body], index) in copy.sections"
                :key="heading"
                class="ui-card feature-step"
                data-reveal-item
                data-spotlight
              >
                <span class="icon-tile"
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
          <div class="frame feature-example-grid">
            <div>
              <h2 id="worked-example-heading">{{ workedExample.heading }}</h2>
              <p>{{ workedExample.intro }}</p>
              <ol class="feature-example-steps">
                <li v-for="step in workedExample.steps" :key="step">{{ step }}</li>
              </ol>
              <NuxtLink :to="'/#' + copy.exampleAnchor" class="ui-action-link feature-action">
                {{ copy.exampleLabel }}
                <ArrowRight :size="16" aria-hidden="true" />
              </NuxtLink>
            </div>
            <div class="feature-example-paper ui-card" data-reveal>
              <table class="ui-table">
                <caption>
                  Sample bundle page ranges
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Entry</th>
                    <th scope="col">Pages</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="[document, pages] in workedExample.index"
                    :key="document"
                    data-reveal-item
                  >
                    <th scope="row">{{ document }}</th>
                    <td>{{ pages }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section aria-labelledby="feature-faq" class="feature-band">
          <div class="frame feature-faq-grid">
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
          <div class="frame">
            <h2 id="related-features">Related features</h2>
            <ul class="feature-card-grid">
              <li v-for="feature in related" :key="feature.path">
                <NuxtLink
                  :to="feature.path"
                  no-prefetch
                  class="ui-card ui-action-link feature-related-card feature-transition"
                  :style="{ '--feature-name': transitionName(feature.path) }"
                >
                  {{ feature.breadcrumbName }}
                  <ArrowRight :size="16" aria-hidden="true" />
                </NuxtLink>
              </li>
            </ul>
            <NuxtLink
              v-if="guidesEnabled"
              :to="{ path: '/guides/', query: { tag: page.path.slice(1, -1) } }"
              class="feature-action ui-action-link"
              no-prefetch
            >
              Browse guides about {{ page.breadcrumbName }}
              <ArrowRight :size="16" aria-hidden="true" />
            </NuxtLink>
          </div>
        </nav>
        <div class="frame feature-close-frame">
          <section class="feature-close" aria-labelledby="feature-close-title">
            <h2 id="feature-close-title">Prepare your next court bundle with CasePacket</h2>
            <p>Try CasePacket on your computer. Your trial starts when you open the desktop app.</p>
            <LandingTrialLink class="action primary">
              Start free 7-day trial <ArrowRight :size="16" aria-hidden="true" />
            </LandingTrialLink>
          </section>
        </div>
      </article>
    </main>
    <LandingFooter />
  </div>
</template>
