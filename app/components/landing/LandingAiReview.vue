<script setup lang="ts">
import SectionHeading from './SectionHeading.vue'
</script>

<template>
  <section id="ai-review" class="casepacket-section" aria-label="Local AI document review">
    <div class="frame two-col local-grid">
      <SectionHeading
        title="Review case papers with local AI"
        description="Find the passage behind a fact, a summary or a date in your chronology. On a supported device, download a compatible model during setup. Your case papers stay on your computer."
        layout="stack"
        topic="Local AI"
        link="/local-ai-legal-document-review/"
        link-label="Local AI document review"
      />
      <dl class="panel privacy-panel" data-reveal="fade-left">
        <div data-reveal-item>
          <dt>Search the matter</dt>
          <dd>
            Find relevant passages across the PDFs in your matter and open the matching pages.
          </dd>
        </div>
        <div data-reveal-item>
          <dt>Review a document</dt>
          <dd>
            Read a summary or extract details such as parties and case references. Check the cited
            pages before accepting a finding.
          </dd>
        </div>
        <div data-reveal-item>
          <dt>Build a chronology</dt>
          <dd>
            Choose which PDFs to check for events. Open the source page to verify what happened and
            when, then decide which events to add.
            <NuxtLink class="ui-action-link" to="/legal-chronology-software/" no-prefetch
              >Prepare a List of Dates</NuxtLink
            >
          </dd>
        </div>
      </dl>
    </div>
  </section>
</template>
