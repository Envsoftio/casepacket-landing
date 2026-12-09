<script setup lang="ts">
definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Computers', 'Manage computers with desktop access to your CasePacket workspace.')
const accountId = computed(() => String(useRoute().params.accountId))
</script>

<template>
  <NuxtLayout
    name="portal"
    title="Computers"
    description="Review computers registered for desktop access."
  >
    <div class="portal-content customer-content customer-page">
      <ComputersPanel class="ui-card customer-computers" :account-id="accountId" />
    </div>
  </NuxtLayout>
</template>
