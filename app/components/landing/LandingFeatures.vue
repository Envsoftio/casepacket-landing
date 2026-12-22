<script setup lang="ts">
import { useFeatureTour } from '~/composables/useFeatureTour'
import LandingSampleIndex from './LandingSampleIndex.vue'

type Feature = {
  id: string
  label: string
  icon: string
  title: string
  anchor?: string
  description: string
  checks: { id?: string; text: string }[]
  tip?: string
  path: string
  link: string
}

const features: Feature[] = [
  {
    id: 'bundles',
    label: 'Court bundles',
    icon: 'index',
    title: 'Keep every page reference in sync',
    anchor: 'matter-workspace',
    description:
      'Choose the order of your documents. CasePacket numbers the pages and builds an index that links to each one.',
    checks: [
      { id: 'collation', text: 'Group documents into parts' },
      { text: 'Update the index when a file changes' },
      { id: 'volumes', text: 'Export one PDF or separate volumes' },
    ],
    tip: 'Try adding two pages to the sample affidavit.',
    path: '/court-bundle-software/',
    link: 'Explore court bundles',
  },
  {
    id: 'pdf-tools',
    label: 'PDF editing',
    icon: 'edit',
    title: 'Edit a copy. Keep the original.',
    anchor: 'pdf-engine',
    description:
      'Prepare the papers you need for your bundle. Keep the imported file intact so you can check it at any point.',
    checks: [
      { text: 'Merge, split and reorder PDF pages' },
      { text: 'Highlight a clause or leave a note' },
      { id: 'production-tools', text: 'Mark sensitive details for redaction' },
    ],
    path: '/legal-document-management/',
    link: 'Explore document management',
  },
  {
    id: 'ocr',
    label: 'OCR & search',
    icon: 'scan',
    title: 'Find a phrase in a scanned page',
    description:
      'Optical character recognition adds searchable text to a working copy. Check the results against the scan before including it in a bundle.',
    checks: [
      { text: 'Search contracts and scanned annexures' },
      { text: 'Jump to a matching passage' },
      { text: 'Keep the original scan for comparison' },
    ],
    path: '/legal-document-ocr/',
    link: 'Explore document OCR',
  },
  {
    id: 'local-ai',
    label: 'Local AI',
    icon: 'spark',
    title: 'Trace a finding to its source',
    anchor: 'ai-review',
    description:
      'Install a compatible model on a supported computer to review documents locally. Open the cited pages before accepting a suggested event.',
    checks: [
      { text: 'Search across the PDFs in a matter' },
      { text: 'Review a document summary' },
      { text: 'Build a chronology from verified dates' },
    ],
    path: '/local-ai-legal-document-review/',
    link: 'Explore local AI review',
  },
  {
    id: 'security',
    label: 'Security',
    icon: 'shield',
    title: 'Your files stay on your computer',
    anchor: 'local-processing',
    description:
      'CasePacket edits PDFs, runs OCR and builds bundles on your device. Your case papers and extracted text stay off our servers.',
    checks: [
      { text: 'Encrypted local workspace' },
      { text: 'Encrypted .casepacket backups' },
      { text: 'Optional password protection for PDF exports' },
    ],
    tip: 'Account services and support use a network connection.',
    path: '/privacy/',
    link: 'Read our privacy policy',
  },
]

const { live, current, direction, seek, onTabKey, revealControl } = useFeatureTour(features.length)
const tool = computed(() => features[current.value]?.id)
const sample = useTemplateRef('sample')
watch(current, () => sample.value?.showIndex())

// Map legacy anchors to the panel or document containing them, even while hidden.
function navigate(hash: string, focus: boolean) {
  const target = document.getElementById(hash.slice(1))
  if (!target?.closest('.feature-track')) return false
  const preview = target.closest<HTMLElement>('[data-preview]')?.dataset.preview
  const id =
    preview?.split(' ')[0] ??
    target.closest('[role="tabpanel"]')?.getAttribute('aria-labelledby') ??
    target.id
  const index = features.findIndex((feature) => feature.id === id)
  if (index < 0) return false
  if (id === 'bundles') sample.value?.showIndex()
  seek(index, focus, !!preview)
  return true
}
defineExpose({ navigate })
</script>

<template>
  <section id="product" class="wrap explorer" aria-labelledby="product-title">
    <h2 id="product-title">One workspace for your case files</h2>
    <div
      ref="track"
      class="feature-track"
      :class="{ 'is-live': live }"
      :style="{ '--count': features.length }"
    >
      <div
        ref="frame"
        class="feature-frame"
        :class="{ stepping: direction !== 0 }"
        :style="{ '--direction': direction }"
      >
        <a class="skip-tour" href="#workflow">Skip feature tour</a>
        <div ref="bar" class="tabs feature-tabs" role="tablist" aria-label="CasePacket features">
          <button
            v-for="(feature, i) in features"
            :id="feature.id"
            :key="feature.id"
            type="button"
            role="tab"
            :disabled="!live"
            :aria-controls="feature.id + '-panel'"
            :aria-selected="current === i"
            :tabindex="current === i ? 0 : -1"
            @click="seek(i)"
            @keydown="onTabKey($event, i)"
          >
            <svg aria-hidden="true"><use :href="'#' + feature.icon" /></svg>
            {{ feature.label }}
          </button>
          <span ref="meter" class="tab-meter" aria-hidden="true"></span>
        </div>
        <div ref="tour" class="tour" @focusin="revealControl">
          <div
            v-for="(feature, i) in features"
            :id="feature.id + '-panel'"
            :key="feature.id"
            class="feature-copy"
            role="tabpanel"
            :aria-labelledby="feature.id"
            :hidden="current !== i"
          >
            <h3 :id="feature.anchor">{{ feature.title }}</h3>
            <p>{{ feature.description }}</p>
            <ul class="checks">
              <li v-for="item in feature.checks" :id="item.id" :key="item.text">
                <svg aria-hidden="true"><use href="#check" /></svg>
                {{ item.text }}
              </li>
            </ul>
            <p v-if="feature.tip" class="tip">{{ feature.tip }}</p>
            <NuxtLink class="text-link ui-data-link" :to="feature.path" no-prefetch>
              {{ feature.link }}
              <svg aria-hidden="true"><use href="#arrow" /></svg>
            </NuxtLink>
          </div>
          <LandingSampleIndex ref="sample" :interactive="live" :hidden="tool !== 'bundles'" />
          <!-- Without scripting the agreement follows the PDF editing example. -->
          <div
            class="paper-stage"
            data-preview="pdf-tools ocr local-ai"
            :data-tool="live ? tool : 'pdf-tools'"
            :hidden="tool === 'bundles' || tool === 'security'"
          >
            <div id="document-generation" class="sample-paper">
              <div class="paper-header">
                <svg aria-hidden="true"><use href="#file" /></svg>
                Agreement.pdf <span>Working copy</span>
              </div>
              <article>
                <h3>Supply agreement</h3>
                <p>
                  On <mark class="ai-mark">14 March 2026</mark>, Aster Works agreed to supply 240
                  steel brackets to Banyan Projects.
                </p>
                <h4>3.2 &nbsp; Delivery and records</h4>
                <p>
                  Each party will keep the signed agreement and a
                  <mark class="edit-mark"><span>delivery receipt</span> for each shipment</mark>.
                </p>
              </article>
            </div>
            <div class="annotation">
              <div data-for="pdf-tools" :hidden="tool !== 'pdf-tools'">
                <h4>
                  <svg aria-hidden="true"><use href="#edit" /></svg>Review note
                </h4>
                <p>Check the date on the signed receipt.</p>
              </div>
              <div data-for="ocr" :hidden="tool !== 'ocr'">
                <h4>
                  <svg aria-hidden="true"><use href="#scan" /></svg>Search results
                </h4>
                <p>“delivery receipt” &nbsp; · &nbsp; 1 match on this page</p>
              </div>
              <div data-for="local-ai" :hidden="tool !== 'local-ai'">
                <h4>
                  <svg aria-hidden="true"><use href="#spark" /></svg>Suggested event
                </h4>
                <p>14 March 2026 &nbsp; · &nbsp; Supply agreed</p>
              </div>
            </div>
          </div>
          <div class="vault-stage" data-preview="security" :hidden="tool !== 'security'">
            <svg class="vault-icon" aria-hidden="true"><use href="#shield" /></svg>
            <strong>Encrypted workspace</strong>
            <span>On this computer</span>
            <div class="vault-file">
              <svg aria-hidden="true"><use href="#folder" /></svg>
              Working copies
              <svg aria-hidden="true"><use href="#lock" /></svg>
            </div>
            <div class="vault-file">
              <svg aria-hidden="true"><use href="#file" /></svg>
              Matter backup.casepacket
              <svg aria-hidden="true"><use href="#lock" /></svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
