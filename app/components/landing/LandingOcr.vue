<script setup lang="ts">
import { sampleTracker } from '~/utils/public-events'
import { BadgeCheck, Play } from '@lucide/vue'
import { agreementRecordsClause, matterName, matterReference } from '~/data/example-matter'
import { featureHeadings } from '~/data/feature-headings'
import { vAnimateChange } from '~/utils/landing/animate-change'
import SectionHeading from './SectionHeading.vue'
const state = ref<'ready' | 'scanning' | 'done'>('ready')
let timer: ReturnType<typeof setTimeout>
function run() {
  state.value = 'scanning'
  timer = setTimeout(() => {
    state.value = 'done'
    sampleChanged()
  }, 700)
}
onBeforeUnmount(() => clearTimeout(timer))
const sampleChanged = sampleTracker('ocr')
</script>
<template>
  <section id="ocr" class="casepacket-section ocr-section-new">
    <div class="frame home-feature">
      <SectionHeading
        v-bind="featureHeadings.ocr"
        topic="Optical character recognition"
        link="/legal-document-ocr/"
        link-label="Legal document OCR"
      />
      <div class="two-col ocr-grid" data-reveal="fade-right" data-tilt>
        <article class="panel ocr-card">
          <header>
            Original scan
            <span class="code-tag">Original preserved</span>
          </header>
          <div class="scan-sheet" :class="{ scanning: state === 'scanning' }">
            <h3 class="demo-subheading">Supply agreement · Clause 3.2</h3>
            <p>{{ agreementRecordsClause }}</p>
          </div>
          <footer>
            {{ matterName }}
            <span>{{ matterReference }}</span>
          </footer>
        </article>
        <article class="panel ocr-card recognized">
          <header>
            Searchable working copy
            <span v-animate-change="state" class="status-tag">
              {{ state === 'scanning' ? 'Reading scan…' : 'Sample text' }}
            </span>
          </header>
          <div v-animate-change="state === 'done'" class="ocr-result" aria-live="polite">
            <h3 class="demo-subheading">Supply agreement · Clause 3.2</h3>
            <p>{{ agreementRecordsClause }}</p>
            <small class="positive">
              <BadgeCheck :size="13" />
              {{
                state === 'done'
                  ? 'Text recognised. Review it against the scan.'
                  : 'Text from the sample scan'
              }}
            </small>
          </div>
          <footer>
            <button class="mini-action" :disabled="state === 'scanning'" @click="run">
              <Play :size="12" />
              {{
                state === 'scanning'
                  ? 'Recognising…'
                  : state === 'done'
                    ? 'Run again'
                    : 'Run OCR example'
              }}
            </button>
            Review recognised text before use
          </footer>
        </article>
      </div>
    </div>
  </section>
</template>
