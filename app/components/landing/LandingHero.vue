<script setup lang="ts">
const emit = defineEmits<{ watch: [trigger: HTMLElement] }>()
const photo = '/home/court-team.webp'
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
      alt="Three advocates carrying case files through a sunlit courthouse"
      fetchpriority="high"
    />
    <div class="wrap">
      <div class="hero-text">
        <h1 id="intro"><span id="hero-title">From case files to</span> <em>court bundles.</em></h1>
        <p>
          CasePacket helps advocates and law firms turn PDFs and scans into a searchable court
          bundle with numbered pages, a linked index and bookmarks.
        </p>
        <div class="actions">
          <LandingTrialLink class="button solid"
            >Start free 7-day trial <svg aria-hidden="true"><use href="#arrow" /></svg
          ></LandingTrialLink>
          <button
            type="button"
            class="button watch"
            aria-haspopup="dialog"
            aria-controls="demo"
            @click="emit('watch', $event.currentTarget as HTMLElement)"
          >
            <svg aria-hidden="true"><use href="#play" /></svg>Watch demo
            <span class="runtime">1:42</span>
          </button>
        </div>
        <div class="availability">
          <span
            ><svg aria-hidden="true"><use href="#windows" /></svg
            ><svg aria-hidden="true"><use href="#apple" /></svg> Windows &amp; macOS</span
          >
          <span>No card required</span>
        </div>
      </div>
    </div>
  </section>
</template>
