<script setup lang="ts">
useMotion()
</script>

<template>
  <NuxtLoadingIndicator color="var(--brand)" :height="2" :throttle="200" />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
