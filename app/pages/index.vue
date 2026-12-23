<script setup lang="ts">
import '~/assets/css/landing-shell.css'
import '~/assets/css/home.css'
import LandingFeatures from '~/components/landing/LandingFeatures.vue'
import LandingPractice from '~/components/landing/LandingPractice.vue'
import LandingDemo from '~/components/landing/LandingDemo.vue'
import site from '~~/content/site.json'

// Hash destinations need the mounted tour's scroll intervals.
definePageMeta({ scrollToTop: (to) => !to.hash })

const page = useTemplateRef('page')
const features = useTemplateRef('features')
const practice = useTemplateRef('practice')
const demo = useTemplateRef('demo')
const followLink = useHomeNavigation(features, practice)
const paused = useHomeMotion(page)

const { homepage, name, language } = site
useSiteSeo(homepage, { marketing: true })

const origin = useAppConfig().publicSeo.siteUrl
const canonical = new URL(homepage.path, origin).href
const websiteId = `${canonical}#website`
const softwareId = `${canonical}#software`
const publisherId = `${canonical}#publisher`
const imageId = `${canonical}#social-image`
const imageUrl = new URL(site.socialImage.path, origin).href
const schema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': websiteId,
      url: canonical,
      name,
      inLanguage: language,
      publisher: { '@id': publisherId },
    },
    {
      '@type': 'WebPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: homepage.title,
      description: homepage.description,
      isPartOf: { '@id': websiteId },
      publisher: { '@id': publisherId },
      mainEntity: { '@id': softwareId },
      inLanguage: language,
      primaryImageOfPage: {
        '@type': 'ImageObject',
        '@id': imageId,
        url: imageUrl,
        contentUrl: imageUrl,
        encodingFormat: site.socialImage.type,
        name: site.socialImage.alt,
        width: site.socialImage.width,
        height: site.socialImage.height,
      },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': softwareId,
      name,
      url: canonical,
      description: site.summary,
      creativeWorkStatus: site.status,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Court bundle software',
      audience: {
        '@type': 'Audience',
        audienceType: 'Advocates, chambers and law firms',
      },
      operatingSystem: site.platforms.join(', '),
      featureList: site.capabilities
        .filter(({ exampleOnly }) => !exampleOnly)
        .map(({ title }) => title),
      image: { '@id': imageId },
      publisher: { '@id': publisherId },
    },
    {
      '@type': 'Organization',
      '@id': publisherId,
      name: site.publisher.name,
      url: site.publisher.url,
    },
  ],
}
useHead({
  link: [
    {
      rel: 'preload',
      as: 'font',
      href: '/fonts/source-serif-italic.woff2',
      type: 'font/woff2',
      crossorigin: '',
    },
  ],
  script: [
    {
      key: 'casepacket-structured-data',
      type: 'application/ld+json',
      textContent: JSON.stringify(schema).replace(/</g, '\\u003c'),
    },
  ],
})
</script>

<template>
  <div
    id="top"
    ref="page"
    class="home-page"
    :data-motion-paused="paused || undefined"
    @click="followLink"
  >
    <a href="#main" class="skip">Skip to content</a>
    <LandingSymbols />
    <LandingHomeHeader />
    <main id="main" tabindex="-1">
      <LandingHero @watch="demo?.open($event)" />
      <LandingFeatures ref="features" />
      <LandingWorkflow @watch="demo?.open($event)" />
      <LandingPractice ref="practice" />
      <LandingResources />
      <div class="wrap">
        <LandingFaq />
        <LandingClosing />
      </div>
    </main>
    <LandingHomeFooter />
    <LandingDemo ref="demo" />
  </div>
</template>
