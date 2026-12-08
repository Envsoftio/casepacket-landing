<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import LandingFooter from '~/components/landing/LandingFooter.vue'
import site from '~~/content/site.json'

const props = defineProps<{ title: string; description: string; slug: string; html: string }>()

const legalDoc = site.legalDocuments.find(({ slug }) => slug === props.slug)!

useSiteSeo({
  title: `${props.title} | ${site.name}`,
  description: props.description,
  path: legalDoc.path,
  markdownPath: legalDoc.markdownPath,
  breadcrumbName: props.title,
})
</script>

<template>
  <div class="policy-page min-h-screen bg-white text-ink flex flex-col">
    <a class="skip-link" href="#policy-content">Skip to policy</a>
    <header class="policy-header border-b border-slate-200 bg-white">
      <div class="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-5">
        <NuxtLink
          to="/"
          :prefetch="false"
          class="flex items-center gap-3 text-ink"
          aria-label="CasePacket home"
        >
          <BrandLogo class="policy-logo" />
        </NuxtLink>
        <div class="flex items-center gap-4">
          <NuxtLink
            to="/"
            :prefetch="false"
            class="ui-action-link text-sm"
            aria-label="Back to the workspace"
          >
            <ArrowLeft :size="16" aria-hidden="true" />
            <span class="policy-back-full">Back to the workspace</span
            ><span class="policy-back-short">Back</span></NuxtLink
          >
          <ThemeToggle />
        </div>
      </div>
    </header>
    <main id="policy-content" class="mx-auto max-w-4xl px-6 py-14 sm:py-20 flex-1 w-full">
      <p class="mb-4 text-xs font-semibold tracking-[0.18em] text-brand uppercase">CasePacket</p>
      <h1 class="max-w-3xl text-4xl leading-tight font-medium tracking-tight text-ink sm:text-5xl">
        {{ title }}
      </h1>
      <!-- Trusted, repository-owned Markdown is converted to HTML at build time. -->
      <article class="policy-prose mt-10" v-html="html" />
    </main>
    <LandingFooter policy />
  </div>
</template>

<style>
.policy-prose {
  color: var(--text-muted);
  font-size: 15px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}
.policy-prose h2 {
  margin: 2.5rem 0 1rem;
  color: var(--text);
  font-size: 1.55rem;
  line-height: 1.35;
  letter-spacing: -0.025em;
  font-weight: 600;
}
.policy-prose h3 {
  margin: 1.75rem 0 0.75rem;
  color: var(--text);
  font-size: 1.15rem;
  line-height: 1.4;
  font-weight: 600;
}
.policy-prose p {
  margin: 1rem 0;
}
.policy-prose ul,
.policy-prose ol {
  margin: 1rem 0;
  padding-left: 1.4rem;
}
.policy-prose ul {
  list-style: disc;
}
.policy-prose ol {
  list-style: decimal;
}
.policy-prose li {
  margin: 0.5rem 0;
}
.policy-prose strong {
  color: var(--text);
  font-weight: 600;
}
.policy-prose table {
  width: 100%;
  margin: 1.5rem 0;
  border-collapse: collapse;
  font-size: 0.875rem;
}
.policy-prose th,
.policy-prose td {
  border: 1px solid var(--border);
  padding: 0.75rem;
  text-align: left;
  vertical-align: top;
}
.policy-prose th {
  color: var(--text);
  background: var(--bg-subtle);
  font-weight: 600;
}
.policy-prose blockquote {
  margin: 1rem 0;
  border-left: 3px solid var(--border-strong);
  padding-left: 1rem;
}
.policy-prose code {
  font-size: 0.9em;
  background: var(--bg-subtle);
  border-radius: 4px;
  padding: 0.1em 0.3em;
}
@media (max-width: 600px) {
  .policy-prose table {
    font-size: 0.75rem;
  }
  .policy-prose th,
  .policy-prose td {
    padding: 0.5rem;
  }
}
</style>
