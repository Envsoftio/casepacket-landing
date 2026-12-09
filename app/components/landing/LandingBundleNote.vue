<script setup lang="ts">
const lines = ['Change the document order.', 'The index and bookmarks follow.']
</script>

<template>
  <section class="casepacket-section bundle-note" aria-labelledby="bundle-note-title">
    <div class="frame">
      <h2 id="bundle-note-title" data-reveal :aria-label="lines.join(' ')">
        <span v-for="line in lines" :key="line" class="bundle-note-line" aria-hidden="true">
          <template v-for="(word, index) in line.split(' ')" :key="index">
            <span class="bundle-note-word" data-reveal-item>{{ word }}</span>{{ ' ' }}
          </template>
        </span>
      </h2>
    </div>
  </section>
</template>
