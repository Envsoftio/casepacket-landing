<template>
  <PortalAccountEntry complementary-brand>
    <template #brand-eyebrow>CasePacket account</template>
    <template #brand-heading>Your account, in one place.</template>
    <template #brand-description>
      Manage your account and the chambers or firms you belong to.
    </template>
    <slot />
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </PortalAccountEntry>
</template>
