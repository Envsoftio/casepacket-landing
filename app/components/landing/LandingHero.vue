<script setup lang="ts">
import {
  ToggleGroupRoot,
  ToggleGroupItem,
  DialogRoot,
  DialogTrigger,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from 'reka-ui'
import {
  ArrowDown,
  Check,
  Crop,
  Download,
  Eraser,
  FileText,
  FolderOpen,
  GripVertical,
  ListChecks,
  Monitor,
  PencilLine,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  X,
  Zap,
} from '@lucide/vue'
import { matterName, matterReference, numberedDocuments } from '~/data/example-matter'
import { vAnimateChange } from '~/utils/landing/animate-change'
import site from '~~/content/site.json'
const selected = ref('Agreement')
const previewStopped = ref(false)
const allowPreview = ref(false)
const pageMotionPaused = useState('home-motion-paused', () => false)
let previewMedia: MediaQueryList | undefined
function syncPreviewMotion() {
  allowPreview.value = Boolean(previewMedia?.matches)
}
function stopPreview() {
  previewStopped.value = true
}
const compact = ref(false)
const workspace = useTemplateRef('workspace')
let mobileQuery: MediaQueryList | undefined
function updateLayout() {
  compact.value = Boolean(mobileQuery?.matches)
}
onMounted(() => {
  previewMedia = matchMedia('(prefers-reduced-motion: no-preference)')
  syncPreviewMotion()
  previewMedia.addEventListener('change', syncPreviewMotion)
  mobileQuery = window.matchMedia('(max-width: 640px)')
  updateLayout()
  mobileQuery.addEventListener('change', updateLayout)
})
onBeforeUnmount(() => {
  mobileQuery?.removeEventListener('change', updateLayout)
  previewMedia?.removeEventListener('change', syncPreviewMotion)
  pageMotionPaused.value = false
})
watch(
  [compact, selected],
  () => {
    if (!compact.value) return
    const list = workspace.value?.querySelector<HTMLElement>('.document-list')
    const active = list?.querySelector<HTMLElement>('[data-state="on"]')
    if (!list || !active) return
    const offset = active.getBoundingClientRect().left - list.getBoundingClientRect().left
    if (offset < 0 || offset + active.offsetWidth > list.clientWidth) list.scrollLeft += offset - 4
  },
  { flush: 'post' },
)
const file = computed(() => numberedDocuments.find((doc) => doc.name === selected.value)!)
let gesture: { x: number; y: number } | undefined
function startGesture(event: PointerEvent) {
  if (event.pointerType === 'touch' && event.isPrimary)
    gesture = { x: event.clientX, y: event.clientY }
}
function finishGesture(event: PointerEvent) {
  if (!gesture || !event.isPrimary) return
  const dx = event.clientX - gesture.x
  const dy = event.clientY - gesture.y
  gesture = undefined
  if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return
  const index = numberedDocuments.findIndex((doc) => doc.name === selected.value)
  const next = numberedDocuments[index + (dx < 0 ? 1 : -1)]
  if (next) selected.value = next.name
}
</script>

<template>
  <section class="casepacket-hero" id="landing-hero" aria-labelledby="hero-title" data-motion-loop>
    <div class="hero-atmosphere" aria-hidden="true" />
    <div class="frame hero-intro">
      <p class="hero-eyebrow">Desktop document preparation for advocates and chambers</p>
      <h1 id="hero-title">Court Bundle Preparation Software for Advocates &amp; Law Firms</h1>
      <p class="hero-description">
        CasePacket turns your PDFs and scans into a court bundle with numbered pages, a linked index
        and bookmarks. On supported devices, use
        <NuxtLink to="/local-ai-legal-document-review/" no-prefetch class="ui-prose-link"
          >local AI</NuxtLink
        >
        to find key facts and check suggested chronology events against the original pages.
      </p>
      <div class="hero-actions">
        <NuxtLink to="/sign-up" class="action primary" no-prefetch data-magnetic>
          <Zap aria-hidden="true" />
          Start free 7-day trial
        </NuxtLink>
        <a href="#workflow" class="action secondary">
          Explore the workflow
          <ArrowDown aria-hidden="true" />
        </a>
      </div>
      <div class="hero-checks">
        <p class="hero-offer">
          <Check :size="16" aria-hidden="true" data-draw />
          <span>No payment details needed.</span>
        </p>
        <p class="hero-privacy">
          <a href="#local-processing">
            <ShieldCheck :size="16" aria-hidden="true" data-draw />
            <span
              >Case files stay on your computer. Your workspace and matter backups are
              encrypted.</span
            >
          </a>
        </p>
      </div>
      <p class="landing-utility">Desktop app for {{ site.platforms.join(' and ') }}</p>
    </div>
    <div class="workspace-stage">
      <span class="workspace-fact" data-parallax="0.1" aria-hidden="true"
        ><ListChecks :size="15" />Linked index</span
      >
      <span class="workspace-fact" data-parallax="0.2" aria-hidden="true"
        ><ScanSearch :size="15" />Searchable text</span
      >
      <figure
        id="workspace-preview"
        ref="workspace"
        class="workspace-window"
        aria-label="Fictional matter workspace preview"
        :data-preview-stopped="previewStopped || undefined"
        :data-motion-paused="pageMotionPaused || undefined"
        data-motion-loop
      >
        <figcaption class="window-bar">
          <span class="traffic-lights" aria-hidden="true"><i /><i /><i /></span>
          <span class="window-caption">
            <Monitor :size="14" />
            <span class="window-product">CasePacket ·</span>
            <b>{{ matterName }}</b>
            <span class="window-reference">({{ matterReference }})</span>
          </span>
          <span class="local-state">Fictional matter</span>
        </figcaption>
        <div
          class="workspace-columns"
          @pointerdown.capture="stopPreview"
          @focusin="stopPreview"
          @keydown.capture="stopPreview"
        >
          <aside class="workspace-side">
            <div class="workspace-label">
              Matter documents ({{ numberedDocuments.length }})
              <span class="code-tag"><span data-countup>196</span> pages</span>
            </div>
            <ToggleGroupRoot
              type="single"
              :model-value="selected"
              :orientation="compact ? 'horizontal' : 'vertical'"
              class="document-list"
              aria-label="Select a sample document"
              @update:model-value="
                (value) => {
                  if (value) selected = String(value)
                }
              "
            >
              <ToggleGroupItem
                v-for="doc in numberedDocuments"
                :key="doc.name"
                :value="doc.name"
                class="document-item"
              >
                <GripVertical :size="13" />
                <FileText :size="16" />
                <strong>{{ doc.name }}.pdf</strong>
                <small>{{ doc.pages }} pp</small>
              </ToggleGroupItem>
            </ToggleGroupRoot>
            <a class="preflight" href="#validation">
              <span>
                <ListChecks :size="15" />
                Bundle checks
                <b>3 items to review</b>
              </span>
              <i />
            </a>
          </aside>
          <div
            class="document-desk"
            @pointerdown="startGesture"
            @pointerup="finishGesture"
            @pointercancel="gesture = undefined"
          >
            <div class="reading-tools">
              <span v-animate-change="file.pages">Page 1 of {{ file.pages }}</span>
              <i />
              <span>Zoom 100%</span>
              <i />
              <span class="positive">
                <ScanSearch :size="12" />
                Searchable text
              </span>
              <span class="reading-icons" aria-hidden="true">
                <RefreshCw />
                <Crop />
                <PencilLine />
                <Eraser />
              </span>
            </div>
            <article class="sample-paper" aria-live="polite" :key="file.name">
              <header>
                <div>
                  <small>
                    {{ file.name === 'Agreement' ? 'ANNEXURE A' : file.name.toUpperCase() }} /
                    BUNDLE PAGES {{ file.start }}–{{ file.end }}
                  </small>
                  <h2>{{ file.name }} (Working Copy)</h2>
                </div>
                <div class="paper-ref">
                  REF: {{ matterReference }}
                  <b>Original Preserved</b>
                </div>
              </header>
              <h3>{{ file.heading }}</h3>
              <p>{{ file.excerpt }}</p>
              <blockquote>
                <strong>
                  <PencilLine :size="13" />
                  Review note
                </strong>
                {{ file.reviewNote }}
              </blockquote>
              <p class="paper-note">{{ file.recordNote }}</p>
              <footer>
                <span>{{ matterName }}</span>
                <span class="code-tag">BATES NO. CP-{{ String(file.start).padStart(4, '0') }}</span>
              </footer>
            </article>
          </div>
          <aside class="workspace-side references">
            <div>
              <div class="workspace-label">
                Bundle index
                <small>Page references</small>
              </div>
              <div class="index-list">
                <button
                  v-for="(doc, i) in numberedDocuments"
                  :key="doc.name"
                  :class="{ chosen: doc.name === selected }"
                  :aria-pressed="doc.name === selected"
                  @click="selected = doc.name"
                >
                  <span>{{ i + 1 }}. {{ doc.name }}</span>
                  <span
                    >p. <span data-countup>{{ doc.start }}</span></span
                  >
                </button>
              </div>
            </div>
            <div>
              <div class="workspace-label">
                Bookmarks
                <small>Parts and documents</small>
              </div>
              <div
                v-for="(part, i) in ['Core documents', 'Supporting documents']"
                :key="part"
                class="bookmark-group"
              >
                <strong>
                  <FolderOpen :size="13" />
                  {{ i + 1 }}. {{ part }}
                </strong>
                <button
                  v-for="(doc, j) in numberedDocuments.filter((doc) => doc.part === i)"
                  :key="doc.name"
                  :class="{ chosen: doc.name === selected }"
                  @click="selected = doc.name"
                >
                  <span>{{ i + 1 }}{{ j === 0 ? 'a' : 'b' }}. {{ doc.name }}</span>
                  p. {{ doc.start }}
                </button>
              </div>
            </div>
            <DialogRoot>
              <DialogTrigger class="export-example">
                <Download :size="15" />
                Preview bundle export
              </DialogTrigger>
              <DialogPortal>
                <DialogOverlay class="casepacket-overlay" />
                <DialogContent class="casepacket-dialog">
                  <DialogTitle>Bundle export preview</DialogTitle>
                  <DialogDescription>
                    This fictional matter contains six documents across four parts and 196 numbered
                    pages. The preview shows what a bundle includes.
                  </DialogDescription>
                  <ul class="export-checks">
                    <li
                      v-for="item in [
                        'Index and page ranges generated',
                        'Document bookmarks included',
                        'Three pre-flight findings to review',
                      ]"
                      :key="item"
                    >
                      <Check :size="16" />
                      {{ item }}
                    </li>
                  </ul>
                  <DialogClose class="action secondary">
                    Close preview
                    <X :size="14" />
                  </DialogClose>
                </DialogContent>
              </DialogPortal>
            </DialogRoot>
          </aside>
        </div>
      </figure>
      <button
        v-if="allowPreview"
        type="button"
        class="home-motion-control"
        :aria-pressed="pageMotionPaused"
        @click="pageMotionPaused = !pageMotionPaused"
      >
        Pause animations
      </button>
    </div>
  </section>
</template>
