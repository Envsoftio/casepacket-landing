<script setup lang="ts">
const shortcuts = [
  ['Import', '#matter-workspace', 'Bring case papers into the matter.'],
  ['OCR', '#ocr', 'Make scanned pages searchable.'],
  ['Organise', '#matter-workspace', 'Choose which papers go in the bundle.'],
  ['Collate', '#collation', 'Set the order of documents and parts.'],
  ['Paginate', '#automation', 'Number the collected pages.'],
  ['Index', '#automation', 'Link the index entries to their pages.'],
  ['Validate', '#validation', 'Check the papers, page numbers and links.'],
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
    title: 'Organise the matter',
    description:
      'Import PDFs and scans. Choose the documents for your bundle and group them into parts.',
    icon: 'folder',
    href: '/legal-document-management/',
  },
  {
    title: 'Prepare the pages',
    description: 'Run OCR on scans, reorder pages and mark any details you need to redact.',
    icon: 'scan',
    href: '#ocr',
  },
  {
    title: 'Build the bundle',
    description:
      'Set the page numbering, then generate a linked index and bookmarks for the documents.',
    icon: 'index',
    href: '#bundles',
  },
  {
    id: 'validation',
    title: 'Check the references',
    description: 'Review flagged issues and open the index links to check where they lead.',
    icon: 'verify',
    href: '#bookmarks',
  },
  {
    title: 'Export the PDF',
    description:
      'Save one document or split it into volumes. Review the finished files before filing separately.',
    icon: 'download',
    href: '#resources',
  },
]
</script>

<template>
  <section id="workflow" class="workflow" aria-labelledby="workflow-title">
    <div class="wrap">
      <div class="walkthrough">
        <h2 id="workflow-title">How a court bundle comes together</h2>
        <button
          type="button"
          class="demo-preview"
          aria-haspopup="dialog"
          aria-controls="demo"
          @click="emit('watch', $event.currentTarget as HTMLElement)"
        >
          <img src="/home/CasePacket-poster.webp" alt="" width="1440" height="810" loading="lazy" />
          <svg aria-hidden="true"><use href="#play" /></svg>
          <span>Watch Demo</span>
        </button>
      </div>
      <ol class="timeline" role="list">
        <li v-for="step in steps" :id="step.id" :key="step.href">
          <a :href="step.href">
            <svg class="node" aria-hidden="true"><use :href="'#' + step.icon" /></svg>
            <h3>
              {{ step.title }}
              <svg aria-hidden="true"><use href="#diagonal" /></svg>
            </h3>
            <p>{{ step.description }}</p>
          </a>
        </li>
      </ol>
    </div>
  </section>
</template>
