<script setup lang="ts">
const demoInteractions: (keyof HTMLElementEventMap)[] = [
  'pointerenter',
  'pointerdown',
  'click',
  'focus',
  'keydown',
]
</script>

<template>
  <LandingWorkflow />
  <LandingOverview />
  <LazyLandingMatterWorkspace :hydrate-on-interaction="demoInteractions" />
  <LazyLandingPdfTools :hydrate-on-interaction="demoInteractions" />
  <LazyLandingOcr :hydrate-on-interaction="demoInteractions" />
  <LandingAiReview />
  <LazyLandingAdvancedTools :hydrate-on-interaction="demoInteractions" />
  <LazyLandingDocumentGeneration :hydrate-on-interaction="demoInteractions" />
  <LazyLandingCollation :hydrate-on-interaction="demoInteractions" />
  <LandingBundleNote />
  <LazyLandingVolumes :hydrate-on-interaction="demoInteractions" />
  <LazyLandingValidation :hydrate-on-interaction="demoInteractions" />
  <LandingExport />
  <LandingLocalProcessing />
  <LandingFaq />
  <LandingClosing />
</template>
