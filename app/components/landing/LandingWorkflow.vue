<script setup lang="ts">
const shortcuts = [
  ['Import', '#matter-workspace', 'Bring case papers into the matter.'],
  ['OCR', '#ocr', 'Make scanned pages searchable.'],
  ['Organise', '#matter-workspace', 'Choose which papers go in the bundle.'],
  ['Collate', '#collation', 'Set the order of documents and parts.'],
  ['Paginate', '#automation', 'Number the collected pages.'],
  ['Index', '#automation', 'Link the index entries to their pages.'],
  ['Validate', '#validation', 'Review flagged dates, categories and numbering.'],
  ['Export', '#export', 'Save the combined PDF or separate volumes.'],
] as const
const active = ref(-1)
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (!('IntersectionObserver' in window)) return
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const index = shortcuts.findLastIndex(([, href]) => href.slice(1) === entry.target.id)
        if (index >= 0) active.value = index
      }
    },
    { rootMargin: '-10% 0px -50% 0px' },
  )
  for (const [, href] of shortcuts) {
    const target = document.getElementById(href.slice(1))
    if (target) observer.observe(target)
  }
})
onBeforeUnmount(() => observer?.disconnect())
const steps = [
  {
    title: 'Prepare the case papers',
    description: 'Bring PDFs and scans into a matter and prepare copies for the bundle.',
    link: 'See the matter workspace',
    href: '#matter-workspace',
    stages: [
      'Create or open a matter',
      'Import documents',
      'Edit working copies and run OCR',
      'Select and order the papers for the bundle',
    ],
  },
  {
    title: 'Build the bundle',
    description:
      'CasePacket calculates the page numbers, index links and bookmarks from the papers you put in order.',
    link: 'Try changing the sample bundle',
    href: '#automation',
    stages: [
      'Review any draft documents',
      'Arrange the parts and choose volume limits',
      'Paginate the bundle',
      'Generate the index and bookmarks',
    ],
  },
  {
    title: 'Check and export the bundle',
    description:
      'Check the generated PDF and its page references before sharing or filing the bundle.',
    link: 'See what the export includes',
    href: '#export',
    stages: [
      'Review the flagged issues',
      'Check the volume boundaries',
      'Review the generated PDF',
      'Export the bundle',
    ],
  },
]
</script>
<template>
  <section id="workflow" class="casepacket-section alt" aria-labelledby="workflow-title">
    <div class="frame">
      <header class="section-heading stack">
        <h2 id="workflow-title">How you build a court bundle</h2>
        <p class="section-description">
          Follow the same steps with the fictional matter shown on this page.
        </p>
      </header>
      <nav class="bundle-shortcuts" aria-labelledby="bundle-shortcuts-title">
        <strong id="bundle-shortcuts-title">Explore the bundle workflow</strong>
        <ol
          role="list"
          :style="{ '--workflow-progress': Math.max(0, active) / (shortcuts.length - 1) }"
        >
          <li v-for="([label, href, hint], index) in shortcuts" :key="label">
            <a
              :href="href"
              :aria-current="index === active ? 'step' : undefined"
              @click="active = index"
            >
              <span class="shortcut-number" aria-hidden="true">
                <span v-if="index < active">✓</span><span v-else>{{ index + 1 }}</span>
              </span>
              {{ label }}
              <span class="shortcut-hint" aria-hidden="true">{{ hint }}</span>
            </a>
          </li>
        </ol>
      </nav>
      <ol class="workflow-grid" role="list">
        <li v-for="({ title, description, link, href, stages }, index) in steps" :key="href">
          <span class="workflow-step" aria-hidden="true">{{ index + 1 }}.</span>
          <h3>{{ title }}</h3>
          <p>{{ description }}</p>
          <ol class="workflow-stages" :start="index * 4 + 1">
            <li v-for="stage in stages" :key="stage">{{ stage }}</li>
          </ol>
          <a :href="href" class="text-action">{{ link }}</a>
        </li>
      </ol>
    </div>
  </section>
</template>
