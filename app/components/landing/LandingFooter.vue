<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue'
import features from '~~/content/features.json'
import site from '~~/content/site.json'
import supportEmail from '~/data/support-contact'

defineProps<{ policy?: boolean; home?: boolean }>()
const { guidesEnabled } = useAppConfig()
</script>
<template>
  <footer class="casepacket-footer">
    <div class="frame">
      <div
        class="footer-columns"
        :class="{ 'home-footer-columns': home }"
        :data-reveal="home ? '' : undefined"
      >
        <div>
          <NuxtLink :to="policy ? '/' : '/#top'" aria-label="CasePacket home"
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
        <nav aria-label="Product links" :data-reveal-item="home ? '' : undefined">
          <strong>Product</strong>
          <NuxtLink to="/#pdf-engine">PDF tools</NuxtLink>
          <NuxtLink to="/#ocr">Scanned pages &amp; OCR</NuxtLink>
          <NuxtLink to="/#automation">Bundle indexing</NuxtLink>
          <NuxtLink to="/#workflow">Bundle workflow</NuxtLink>
          <NuxtLink to="/#faq">Frequently asked questions</NuxtLink>
          <template v-if="!home">
            <NuxtLink
              v-for="feature in features"
              :key="feature.path"
              :to="feature.path"
              no-prefetch
            >
              {{ feature.breadcrumbName }}
            </NuxtLink>
          </template>
        </nav>
        <nav v-if="home" aria-label="Feature links" data-reveal-item>
          <strong>Features</strong>
          <NuxtLink v-for="feature in features" :key="feature.path" :to="feature.path" no-prefetch>
            {{ feature.breadcrumbName }}
          </NuxtLink>
        </nav>
        <nav aria-label="Legal and account links" :data-reveal-item="home ? '' : undefined">
          <strong>Help and policies</strong>
          <NuxtLink v-if="guidesEnabled" to="/guides/" no-prefetch>Guides</NuxtLink>
          <NuxtLink to="/privacy/">Privacy</NuxtLink>
          <NuxtLink to="/terms/">Terms</NuxtLink>
          <NuxtLink to="/refund-policy/">Refund policy</NuxtLink>
          <a href="/portal" rel="noreferrer">Account portal</a>
          <a :href="`mailto:${supportEmail}`">Contact support</a>
        </nav>
      </div>
      <div class="footer-baseline">
        <span
          ><template v-if="home">© {{ site.name }} · </template>Built in India for legal teams</span
        >
        <span>
          CasePacket{{ ' ' }}
          <span aria-hidden="true" class="mx-2 align-middle text-2xl leading-none font-bold"
            >·</span
          >
          {{ ' ' }}An{{ ' ' }}
          <a :href="site.publisher.url" class="mx-1" rel="noopener noreferrer" target="_blank">
            {{ site.publisher.name }} </a>{{ ' ' }}
          venture
        </span>
      </div>
    </div>
  </footer>
</template>
