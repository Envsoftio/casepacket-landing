<script setup lang="ts">
import { Building2, ChevronDown } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'

defineProps<{
  name: string
  currentId?: string
  personal?: boolean
  accounts?: readonly { id: string; name: string; accountType: string }[]
}>()
const emit = defineEmits<{ select: [destination: string] }>()
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="workspace-switch ui-button ui-button--secondary"
      :aria-label="`Switch workspace, current: ${name}`"
      :title="name"
    >
      <Building2 :size="16" class="workspace-switch-icon" aria-hidden="true" />
      <span v-if="personal" class="workspace-short-name">Personal</span>
      <span class="truncate" :class="{ 'workspace-full-name': personal }">{{ name }}</span>
      <ChevronDown :size="15" class="workspace-switch-chevron" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="portal-menu workspace-menu customer-menu"
        :side-offset="8"
        align="start"
      >
        <DropdownMenuItem
          v-for="account in accounts"
          :key="account.id"
          class="portal-menu-item workspace-menu-item"
          @select="emit('select', `/a/${account.id}/overview`)"
        >
          <span class="min-w-0 flex-1 break-words">
            {{ account.accountType === 'personal' ? 'Personal workspace' : account.name }}
          </span>
          <span v-if="account.id === currentId" class="text-xs text-casepacket-muted">Current</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator v-if="accounts?.length" class="my-1 h-px bg-casepacket-rule" />
        <DropdownMenuItem class="portal-menu-item" @select="emit('select', '/portal/accounts')">
          Manage workspaces
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
