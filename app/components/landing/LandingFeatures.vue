<script setup lang="ts">
import { useFeatureTour } from '~/composables/useFeatureTour'
import site from '~~/content/site.json'
import LandingPracticeSamples from './LandingPracticeSamples.vue'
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
  path?: string
  link?: string
}

function practiceCopy(anchor: string) {
  const { title, description } = site.capabilities.find((item) => item.anchor === anchor)!
  return { title, description }
}
const extraTools = site.capabilities.filter((item) => item.tab)
const billing = practiceCopy('client-billing')
const showingFees = ref(false)
const features: Feature[] = [
  {
    id: 'bundles',
    label: 'Court bundles',
    icon: 'index',
    title: 'Number and index your court bundle',
    anchor: 'matter-workspace',
    description:
      'Arrange your case papers in order. CasePacket numbers the pages automatically and creates a linked index and bookmarks.',
    checks: [
      { id: 'collation', text: 'Group documents into parts' },
      { text: 'Rebuild the index after a late annexure' },
      { id: 'volumes', text: 'Export one PDF or indexed volumes' },
    ],
    tip: 'Try adding two pages to the sample affidavit.',
    path: '/court-bundle-software/',
    link: 'Explore court bundles',
  },
  {
    id: 'pdf-tools',
    label: 'PDF editing',
    icon: 'edit',
    title: 'Edit PDFs and keep the originals',
    anchor: 'pdf-engine',
    description:
      'Edit a working copy of a petition or affidavit. The original stays in the matter so you can compare the two.',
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
    title: 'Make scanned PDFs searchable',
    description:
      'Run optical character recognition (OCR) on a working copy. Search for a name or date, then check it against the original scan.',
    checks: [
      { text: 'Search contracts and scanned annexures' },
      { text: 'Jump to a matching passage' },
      { text: 'Recognise English, Hindi or both' },
    ],
    path: '/legal-document-ocr/',
    link: 'Explore legal document OCR',
  },
  {
    id: 'legal-drafts',
    label: 'Legal drafting',
    icon: 'draft-icon',
    ...practiceCopy('legal-drafts'),
    checks: [
      { text: 'Reuse wording from your draft library' },
      { text: 'Compare details with the source document' },
      { text: 'Preview the PDF before printing' },
    ],
    path: '/legal-document-management/',
    link: 'Explore document management',
  },
  {
    id: 'local-ai',
    label: 'Local AI',
    icon: 'spark',
    title: 'Review case papers with local AI',
    anchor: 'ai-review',
    description:
      'On a supported computer, install a compatible model to review documents locally. Check each finding against the cited PDF page.',
    checks: [
      { text: 'Search across the PDFs in a matter' },
      { text: 'Review a document summary' },
      { text: 'Build a chronology from verified dates' },
    ],
    path: '/local-ai-legal-document-review/',
    link: 'Explore local AI review',
  },
  {
    id: 'statutory-research',
    label: 'Research',
    icon: 'research-icon',
    ...practiceCopy('statutory-research'),
    checks: [
      { text: 'Find a section by number or topic' },
      { text: 'Read the surrounding provisions' },
      { text: 'Compare related sections side by side' },
    ],
    tip: 'Try searching the fictional example by topic.',
  },
  {
    id: 'daily-practice',
    label: 'Daily practice',
    icon: 'diary-icon',
    anchor: 'hearing-diary',
    ...practiceCopy('hearing-diary'),
    checks: [
      { text: 'Review the day’s hearings' },
      { text: 'Keep track of upcoming tasks' },
      { text: billing.title, id: 'client-billing' },
    ],
    tip: billing.description,
  },
  {
    id: 'security',
    label: 'Security',
    icon: 'shield',
    title: 'Protect your case papers',
    anchor: 'local-processing',
    description:
      'CasePacket edits PDFs, runs OCR and builds bundles on your device. Schedule workspace backups and review their contents before restoring.',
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

const { live, current, direction, seek, onTabKey, revealControl, revealElement } = useFeatureTour(
  features.length,
)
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
  if (target instanceof HTMLDetailsElement) {
    target.open = true
    nextTick(() => requestAnimationFrame(() => revealElement(target)))
  }
  if (id === 'bundles') sample.value?.showIndex()
  if (id === 'daily-practice')
    showingFees.value = hash === '#client-billing' || hash === '#retainers'
  seek(index, focus, !!preview || hash === '#client-billing')
  return true
}
function onToggle(event: Event) {
  const detail = event.currentTarget
  if (!(detail instanceof HTMLDetailsElement) || !detail.open) return
  if (detail.id === 'retainers') showingFees.value = true
  requestAnimationFrame(() => revealElement(detail))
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
        <div class="feature-nav">
          <button
            type="button"
            class="step-tab"
            aria-label="Previous feature"
            :disabled="!live || current === 0"
            @click="seek(current - 1)"
          >
            <svg aria-hidden="true"><use href="#down" /></svg>
          </button>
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
          <button
            type="button"
            class="step-tab"
            aria-label="Next feature"
            :disabled="!live || current === features.length - 1"
            @click="seek(current + 1)"
          >
            <svg aria-hidden="true"><use href="#down" /></svg>
          </button>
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
            <NuxtLink
              v-if="feature.path"
              class="text-link ui-data-link"
              :to="feature.path"
              no-prefetch
            >
              {{ feature.link }}
              <svg aria-hidden="true"><use href="#arrow" /></svg>
            </NuxtLink>
            <details
              v-for="item in extraTools.filter((item) => item.tab === feature.id)"
              :id="item.anchor"
              :key="item.anchor"
              :name="feature.id + '-tools'"
              class="tool-details"
              @toggle="onToggle"
            >
              <summary>
                {{ item.title }}
                <svg aria-hidden="true"><use href="#down" /></svg>
              </summary>
              <p>{{ item.description }}</p>
            </details>
          </div>
          <LandingSampleIndex ref="sample" :interactive="live" :hidden="tool !== 'bundles'" />
          <!-- Without scripting the agreement follows the PDF editing example. -->
          <div
            class="paper-stage"
            data-preview="pdf-tools ocr local-ai"
            :data-tool="live ? tool : 'pdf-tools'"
            :hidden="tool !== 'pdf-tools' && tool !== 'ocr' && tool !== 'local-ai'"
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
          <LandingPracticeSamples :tool="tool" v-model:fees="showingFees" />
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
            <details class="backup-example">
              <summary>Preview a sample workspace backup</summary>
              <p>2 matters · 6 legal drafts · 4 diary entries</p>
            </details>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
