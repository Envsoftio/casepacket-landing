<script setup lang="ts">
import '~/assets/css/landing-footer.css'
import { ArrowUpRight } from '@lucide/vue'
import LandingFooterGroup from './LandingFooterGroup.vue'
import features from '~~/content/features.json'
import site from '~~/content/site.json'
import supportEmail from '~/data/support-contact'

const { guidesEnabled } = useAppConfig()
const publisherLink = new URL(site.publisher.url)
publisherLink.searchParams.set('utm_source', 'casepacket')
publisherLink.searchParams.set('utm_medium', 'footer')
publisherLink.searchParams.set('utm_campaign', 'brand_attribution')
</script>
<template>
  <footer class="casepacket-footer">
    <div class="frame">
      <div class="footer-columns" data-reveal>
        <div class="footer-brand">
          <NuxtLink to="/#top" prefetch-on="interaction" aria-label="CasePacket home"
            ><BrandLogo
          /></NuxtLink>
          <p>Prepare case files and indexed court bundles on your own computer.</p>
          <p class="footer-survey">
            <a
              id="advocate-survey-footer"
              class="survey-link text-action"
              :href="site.advocateSurveyUrl"
              target="_blank"
              rel="noopener noreferrer"
            >
              Advocate survey on Google Forms
              <ArrowUpRight :size="14" aria-hidden="true" />
            </a>
          </p>
          <span class="footer-privacy-note">On-device processing</span>
        </div>
        <LandingFooterGroup title="Product" aria-label="Product links">
          <NuxtLink to="/#pdf-engine">PDF tools</NuxtLink>
          <NuxtLink to="/#ocr">Scanned pages &amp; OCR</NuxtLink>
          <NuxtLink to="/#automation">Bundle indexing</NuxtLink>
          <NuxtLink to="/#workflow">Bundle workflow</NuxtLink>
          <NuxtLink to="/#faq">Frequently asked questions</NuxtLink>
        </LandingFooterGroup>
        <LandingFooterGroup title="Features" aria-label="Feature links">
          <NuxtLink v-for="feature in features" :key="feature.path" :to="feature.path" no-prefetch>
            {{ feature.breadcrumbName }}
          </NuxtLink>
        </LandingFooterGroup>
        <LandingFooterGroup title="Help and policies" aria-label="Legal and account links">
          <NuxtLink v-if="guidesEnabled" to="/guides/" no-prefetch>Guides</NuxtLink>
          <NuxtLink to="/privacy/">Privacy</NuxtLink>
          <NuxtLink to="/terms/">Terms</NuxtLink>
          <NuxtLink to="/refund-policy/">Refund policy</NuxtLink>
          <a href="/portal" rel="noreferrer">Account portal</a>
          <a :href="`mailto:${supportEmail}`">Contact support</a>
        </LandingFooterGroup>
      </div>
      <div class="footer-baseline">
        <span>© {{ site.name }}</span>
        <div class="footer-attribution">
          <strong>Built with ❤️ in <span lang="hi">भारत</span>. Made for the world.</strong>
          <span class="footer-dot" aria-hidden="true"></span>
          <span>
            An
            <a :href="publisherLink.href" rel="noopener noreferrer" target="_blank">{{
              site.publisher.name
            }}</a>
            venture
          </span>
        </div>
      </div>
    </div>
  </footer>
</template>
