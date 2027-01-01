<script setup lang="ts">
defineProps<{ dark?: boolean }>()
</script>

<template>
  <span class="brand-logo-wrap" :class="{ 'brand-logo-force-dark': dark }">
    <picture class="brand-logo-light">
      <source
        srcset="/brand/casepacket-wordmark-light.svg"
        type="image/svg+xml"
        width="2400"
        height="480"
      />
      <img
        class="brand-logo wordmark"
        src="/brand/casepacket-wordmark-light.png"
        alt="CasePacket"
        width="2400"
        height="480"
      />
    </picture>
    <picture class="brand-logo-dark">
      <source
        srcset="/brand/casepacket-wordmark-dark.svg"
        type="image/svg+xml"
        width="2400"
        height="480"
      />
      <img
        class="brand-logo wordmark"
        src="/brand/casepacket-wordmark-dark.png"
        alt="CasePacket"
        width="2400"
        height="480"
      />
    </picture>
  </span>
</template>
