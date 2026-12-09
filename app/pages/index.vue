<script setup lang="ts">
import '~/assets/css/home.css'
import LandingHeader from '~/components/landing/LandingHeader.vue'
import LandingHero from '~/components/landing/LandingHero.vue'
import LandingFeatures from '~/components/landing/LandingFeatures.vue'
import LandingFooter from '~/components/landing/LandingFooter.vue'
import site from '~~/content/site.json'

const { homepage, name, language } = site
useSiteSeo(homepage, { marketing: true })

const origin = useAppConfig().publicSeo.siteUrl
const canonical = new URL(homepage.path, origin).href
const websiteId = `${canonical}#website`
const softwareId = `${canonical}#software`
const publisherId = `${canonical}#publisher`
const imageId = `${canonical}#social-image`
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
      mainEntity: { '@id': softwareId },
      inLanguage: language,
      primaryImageOfPage: {
        '@type': 'ImageObject',
        '@id': imageId,
        contentUrl: new URL(site.socialImage.path, origin).href,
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
  <div id="top" class="casepacket-landing home-page">
    <LandingHeader />
    <main id="main">
      <LandingHero />
      <LandingFeatures />
    </main>
    <LandingFooter home />
  </div>
</template>
