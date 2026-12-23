<script setup lang="ts">
import site from '~~/content/site.json'
import supportEmail from '~/data/support-contact'

const { innerPage } = defineProps<{ innerPage?: boolean }>()
const home = computed(() => (innerPage ? '/' : ''))
const { guidesEnabled } = useAppConfig()
const pageMotionPaused = useState('home-motion-paused', () => false)
const publisherLink = new URL(site.publisher.url)
publisherLink.searchParams.set('utm_source', 'casepacket')
publisherLink.searchParams.set('utm_medium', 'footer')
publisherLink.searchParams.set('utm_campaign', 'brand_attribution')
</script>

<template>
  <footer class="navy">
    <div class="wrap">
      <div class="footer-cols">
        <div class="footer-intro">
          <a class="brand" href="/#top" aria-label="CasePacket home">
            <img
              src="/brand/casepacket-wordmark-dark.svg"
              width="1426"
              height="307"
              alt="CasePacket"
              loading="lazy"
            />
          </a>
          <p>Desktop court bundle software for advocates and legal teams.</p>
          <a class="ui-data-link" :href="`mailto:${supportEmail}`">{{ supportEmail }}</a>
          <a
            id="advocate-survey-footer"
            class="button outline survey-link"
            :href="site.advocateSurveyUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            Advocate survey on Google Forms
            <svg aria-hidden="true"><use href="#diagonal" /></svg>
          </a>
        </div>
        <div role="navigation" aria-labelledby="footer-product">
          <h3 id="footer-product">Product</h3>
          <NuxtLink class="ui-data-link" to="/court-bundle-software/" no-prefetch
            >Court bundle software</NuxtLink
          >
          <NuxtLink class="ui-data-link" to="/legal-document-management/" no-prefetch
            >Matter management</NuxtLink
          >
          <template v-if="innerPage">
            <a class="ui-data-link" href="/#pdf-engine">PDF tools</a>
            <a class="ui-data-link" href="/#ocr">Scanned pages &amp; OCR</a>
            <a class="ui-data-link" href="/#automation">Bundle indexing</a>
          </template>
          <a class="ui-data-link" href="/#workflow">How it works</a>
          <a class="ui-data-link" :href="home + '#teams'">Who it’s for</a>
          <a class="ui-data-link" :href="home + '#local-processing'">Document security</a>
        </div>
        <div role="navigation" aria-labelledby="footer-features">
          <h3 id="footer-features">Features</h3>
          <NuxtLink class="ui-data-link" to="/pdf-pagination-software/" no-prefetch
            >PDF pagination</NuxtLink
          >
          <NuxtLink class="ui-data-link" to="/legal-document-ocr/" no-prefetch
            >Legal document OCR</NuxtLink
          >
          <NuxtLink class="ui-data-link" to="/pdf-indexing-bookmarks/" no-prefetch
            >Indexing and bookmarks</NuxtLink
          >
          <NuxtLink class="ui-data-link" to="/local-ai-legal-document-review/" no-prefetch
            >Local AI review</NuxtLink
          >
          <NuxtLink class="ui-data-link" to="/legal-chronology-software/" no-prefetch
            >Legal chronology</NuxtLink
          >
          <NuxtLink class="ui-data-link" to="/pdf-compression/" no-prefetch
            >PDF compression</NuxtLink
          >
        </div>
        <div role="navigation" aria-labelledby="footer-resources">
          <h3 id="footer-resources">Resources</h3>
          <a class="ui-data-link" :href="home + '#resources'">Guides and examples</a>
          <NuxtLink class="ui-data-link" v-if="guidesEnabled" to="/guides/" no-prefetch
            >Guides</NuxtLink
          >
          <a class="ui-data-link" href="/#faq">FAQ</a>
          <a
            class="ui-data-link"
            href="/home/CasePacket-sample-bundle.pdf"
            download="CasePacket-sample-bundle.pdf"
          >
            Sample PDF bundle
          </a>
          <a class="ui-data-link" href="/portal" rel="noreferrer">Account portal</a>
          <a class="ui-data-link" :href="`mailto:${supportEmail}`">Contact support</a>
          <button
            v-if="!innerPage"
            class="home-motion-control"
            type="button"
            @click="pageMotionPaused = !pageMotionPaused"
          >
            {{ pageMotionPaused ? 'Resume animations' : 'Pause animations' }}
          </button>
        </div>
      </div>
      <div class="legal">
        <div class="credits">
          <span>© {{ site.name }}</span>
          <strong>Built with ❤️ in <span lang="hi">भारत</span>. Made for the world.</strong>
          <span class="credit-dot" aria-hidden="true"></span>
          <span>
            An
            <a
              class="ui-prose-link"
              :href="publisherLink.href"
              rel="noopener noreferrer"
              target="_blank"
              >{{ site.publisher.name }}</a
            >
            venture
          </span>
        </div>
        <NuxtLink class="ui-data-link" to="/privacy/" no-prefetch>Privacy</NuxtLink>
        <NuxtLink class="ui-data-link" to="/terms/" no-prefetch>Terms</NuxtLink>
        <NuxtLink class="ui-data-link" to="/refund-policy/" no-prefetch>Refund policy</NuxtLink>
      </div>
    </div>
  </footer>
</template>
