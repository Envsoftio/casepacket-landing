<script setup lang="ts">
import { documents, matterName, numberedDocuments, numberDocuments } from '~/data/example-matter'
import { sampleTracker } from '~/utils/public-events'

defineProps<{ interactive: boolean }>()

const inspected = sampleTracker('matter-workspace')
const addedPages = sampleTracker('automation')

const extended = ref(false)
const rows = computed(() =>
  extended.value
    ? numberDocuments(
        documents.map((file) =>
          file.name === 'Affidavit' ? { ...file, pages: file.pages + 2 } : file,
        ),
      )
    : numberedDocuments,
)
const total = computed(() => rows.value.at(-1)?.end)
const status = ref('')
const excerpt = ref<(typeof numberedDocuments)[number]>()
const back = useTemplateRef('back')
let lastEntry: HTMLButtonElement | undefined

function togglePages() {
  extended.value = !extended.value
  if (extended.value) addedPages()
  const start = rows.value.find((file) => file.name === 'Agreement')?.start
  status.value = [
    extended.value ? 'Two pages added.' : 'Index reset.',
    `The agreement starts on page ${start}. The bundle has ${total.value} pages.`,
  ].join(' ')
}

async function openEntry(file: (typeof numberedDocuments)[number], event: MouseEvent) {
  lastEntry = event.currentTarget as HTMLButtonElement
  excerpt.value = file
  inspected()
  await nextTick()
  back.value?.focus({ preventScroll: true })
}

async function showIndex(restoreFocus = false) {
  excerpt.value = undefined
  if (restoreFocus) {
    await nextTick()
    lastEntry?.focus({ preventScroll: true })
  }
}

defineExpose({ showIndex })
</script>

<template>
  <div id="pagination" class="bundle-stage" data-preview="bundles">
    <div id="bookmarks" class="bundle" :class="{ extended }">
      <div class="file-title">
        <img src="/brand/mark-24.svg" width="24" height="24" loading="lazy" alt="" />
        Fictional matter
        <span id="count">{{ total }} pages</span>
      </div>
      <div class="file-body">
        <h3 id="workspace-preview">{{ matterName }}</h3>
        <div id="document-index" :hidden="!!excerpt">
          <table id="automation" aria-labelledby="workspace-preview">
            <thead>
              <tr>
                <th scope="col">Linked index</th>
                <th scope="col">Pages</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="file in rows" :key="file.name">
                <td>
                  <button
                    type="button"
                    class="ui-data-link"
                    :disabled="!interactive"
                    @click="openEntry(file, $event)"
                  >
                    <svg aria-hidden="true"><use href="#file" /></svg>
                    {{ file.name }}
                  </button>
                </td>
                <td>{{ file.start }}–{{ file.end }}</td>
              </tr>
            </tbody>
          </table>
          <button
            id="add-pages"
            class="small-action"
            type="button"
            :disabled="!interactive"
            @click="togglePages"
          >
            <svg aria-hidden="true"><use href="#plus" /></svg>
            <span>{{ extended ? 'Reset sample index' : 'Add 2 pages to the affidavit' }}</span>
          </button>
          <div id="bundle-status" class="visually-hidden" role="status">{{ status }}</div>
        </div>
        <div v-if="excerpt" id="sample-page">
          <button
            ref="back"
            type="button"
            class="text-link ui-data-link back"
            @click="showIndex(true)"
          >
            <svg aria-hidden="true"><use href="#arrow" /></svg>
            Back to index
          </button>
          <article>
            <h4>{{ excerpt.name }}</h4>
            <p>{{ excerpt.excerpt }}</p>
          </article>
          <div class="page-foot">
            Sample excerpt <span>Page {{ excerpt.start }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
