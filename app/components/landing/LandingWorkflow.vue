<script setup lang="ts">
const emit = defineEmits<{ watch: [trigger: HTMLElement] }>()

const steps = [
  {
    title: 'Organise the matter',
    description:
      'Import PDFs and scans. Choose the documents for your bundle and group them into parts.',
    icon: 'folder',
    href: '#matter-workspace',
  },
  {
    title: 'Prepare the pages',
    description: 'Run OCR on scans, reorder pages and mark sensitive details for redaction.',
    icon: 'scan',
    href: '#ocr',
  },
  {
    title: 'Paginate and index',
    description:
      'Choose the starting page number. Generate a linked index and bookmarks for the bundle.',
    icon: 'index',
    href: '#automation',
  },
  {
    id: 'validation',
    title: 'Check the bundle in Preflight',
    description:
      'Review pages flagged as blank or hard to read. Check the numbering and test the index links.',
    icon: 'verify',
    href: '#bookmarks',
  },
  {
    title: 'Export the PDF',
    description:
      'Save one PDF or separate volumes. Check the final files against the court’s filing requirements.',
    icon: 'download',
    href: '#export',
  },
]
</script>

<template>
  <section id="workflow" class="workflow" aria-labelledby="workflow-title">
    <div class="wrap">
      <div class="walkthrough">
        <h2 id="workflow-title">How to prepare a court bundle</h2>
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
