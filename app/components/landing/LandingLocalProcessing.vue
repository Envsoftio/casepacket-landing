<script setup lang="ts">
import { ArrowRight, FileText, Laptop, ShieldCheck } from '@lucide/vue'
import { featureHeadings } from '~/data/feature-headings'
import SectionHeading from './SectionHeading.vue'
const protections = [
  [
    'Encrypted workspace',
    'CasePacket encrypts case files and working copies stored in your local vault.',
  ],
  [
    'Encrypted matter backups',
    'Save a .casepacket backup and restore it with the PIN or recovery key used to protect it.',
  ],
  ['Originals stay intact', 'Edit working copies while keeping the files you imported intact.'],
]
</script>
<template>
  <section id="local-processing" class="casepacket-section">
    <div class="frame two-col local-grid">
      <div>
        <SectionHeading v-bind="featureHeadings.local" layout="stack" topic="Document privacy" />
        <NuxtLink class="ui-action-link mt-3 text-sm" to="/privacy/">
          Read the Privacy Policy
          <ArrowRight :size="16" aria-hidden="true" />
        </NuxtLink>
      </div>
      <div class="privacy-example">
        <div class="privacy-diagram" aria-hidden="true" data-motion-loop>
          <svg class="privacy-boundary" width="290" height="116" viewBox="0 0 290 116" fill="none">
            <rect
              x="1"
              y="1"
              width="288"
              height="114"
              rx="24"
              stroke="currentColor"
              stroke-dasharray="5 6"
            />
          </svg>
          <FileText class="privacy-document" :size="22" />
          <Laptop :size="64" :stroke-width="1.15" />
          <ShieldCheck class="privacy-shield" :size="32" data-draw />
        </div>
        <dl class="panel privacy-panel" data-reveal>
          <div v-for="[title, description] in protections" :key="title" data-reveal-item>
            <dt>{{ title }}</dt>
            <dd>{{ description }}</dd>
          </div>
        </dl>
      </div>
    </div>
  </section>
</template>
