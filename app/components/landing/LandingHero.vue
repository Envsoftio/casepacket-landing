<script setup lang="ts">
const emit = defineEmits<{ watch: [trigger: HTMLElement] }>()
const photo = '/home/court-bundle.webp'
useHead({
  link: [
    {
      rel: 'preload',
      as: 'image',
      href: photo,
      type: 'image/webp',
      fetchpriority: 'high',
      // Discover the hero before the entry stylesheet is inlined during prerender.
      tagPriority: 40,
    },
  ],
})
</script>

<template>
  <section id="landing-hero" class="hero navy" aria-labelledby="intro">
    <img
      class="hero-photo"
      :src="photo"
      width="1983"
      height="793"
      alt="A laptop showing the linked index in CasePacket beside a bound court bundle"
      fetchpriority="high"
    />
    <div class="wrap">
      <div class="hero-text">
        <h1 id="intro">
          <span id="hero-title">Court Bundle Preparation Software </span>
          <em>for Advocates &amp; Law Firms</em>
        </h1>
        <p>
          CasePacket turns your PDFs and scans into a court bundle with numbered pages, a linked
          index and bookmarks. On supported devices, use
          <a class="ui-prose-link" href="/local-ai-legal-document-review/">local AI</a> to find key
          facts and check suggested chronology events against the original pages.
        </p>
        <div class="actions">
          <LandingTrialLink placement="hero" class="button solid"
            >Start free 7-day trial <svg aria-hidden="true"><use href="#arrow" /></svg
          ></LandingTrialLink>
          <button
            type="button"
            class="button outline watch"
            aria-haspopup="dialog"
            aria-controls="demo"
            @click="emit('watch', $event.currentTarget as HTMLElement)"
          >
            <svg aria-hidden="true"><use href="#play" /></svg>Watch Demo
          </button>
        </div>
        <div class="availability">
          <svg aria-hidden="true"><use href="#windows" /></svg>
          <svg aria-hidden="true"><use href="#apple" /></svg>
          <svg aria-hidden="true"><use href="#linux" /></svg>
          Windows, macOS &amp; Linux
        </div>
      </div>
    </div>
  </section>
</template>
