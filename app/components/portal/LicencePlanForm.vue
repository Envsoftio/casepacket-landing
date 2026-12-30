<script setup lang="ts">
import { cloudPasses, isCloudPass } from '#shared/utils/prepaid-pricing'

const editor = defineModel<{
  name: string
  description: string
  accountType: string
  cloudPass: string
  price: string
  minimumDevices: number
}>({ required: true })
defineProps<{ busy: boolean; error: string; submitLabel: string }>()
const emit = defineEmits<{ save: []; cancel: [] }>()
const passes = computed(() => [
  { value: 'none', label: 'No included Cloud AI credits' },
  ...Object.entries(cloudPasses)
    .filter(([id]) => id.startsWith('chamber') === (editor.value.accountType === 'organisation'))
    .map(([value, pass]) => ({
      value,
      label:
        value
          .split('-')
          .map((word) => word[0]!.toUpperCase() + word.slice(1))
          .join(' ') +
        ' · ' +
        pass.credits.toLocaleString('en-IN') +
        ' credits/month',
    })),
])
watch(
  () => editor.value.accountType,
  () => {
    editor.value.cloudPass = 'none'
  },
)
watch(
  () => editor.value.cloudPass,
  (pass) => {
    if (!isCloudPass(pass)) return
    editor.value.price = String(cloudPasses[pass].monthly / 100)
    if (editor.value.accountType === 'organisation') editor.value.minimumDevices = 2
  },
)
</script>

<template>
  <form class="mt-4 space-y-4" @submit.prevent="emit('save')">
    <div>
      <label for="plan-name" class="portal-label">Plan name</label>
      <CasePacketField
        ><input id="plan-name" v-model="editor.name" class="portal-input" maxlength="80" required
      /></CasePacketField>
    </div>
    <div>
      <label for="plan-description" class="portal-label">Description</label>
      <CasePacketField>
        <textarea
          id="plan-description"
          v-model="editor.description"
          class="portal-input"
          rows="3"
          maxlength="700"
          required
        />
      </CasePacketField>
    </div>
    <div>
      <label for="plan-account" class="portal-label">Available to</label>
      <CasePacketSelect
        id="plan-account"
        v-model="editor.accountType"
        class="portal-input normal-case!"
        :options="[
          { value: 'personal', label: 'Personal accounts' },
          { value: 'organisation', label: 'Organisation accounts' },
        ]"
      />
    </div>
    <div>
      <label for="plan-cloud" class="portal-label">Cloud AI allowance</label>
      <CasePacketSelect
        id="plan-cloud"
        v-model="editor.cloudPass"
        class="portal-input normal-case!"
        :options="passes"
      />
      <p v-if="isCloudPass(editor.cloudPass)" class="mt-1 text-sm text-casepacket-muted">
        Annual price ₹{{ (cloudPasses[editor.cloudPass].annual / 100).toLocaleString('en-IN') }}
        {{
          editor.accountType === 'organisation'
            ? 'per seat, with credits shared by the firm.'
            : 'per advocate.'
        }}
        Changes apply to new purchases and renewals.
      </p>
    </div>
    <div>
      <label for="plan-price" class="portal-label">
        {{
          editor.accountType === 'personal'
            ? 'Monthly plan price (₹)'
            : 'Price per device per month (₹)'
        }}
      </label>
      <CasePacketField
        ><input
          id="plan-price"
          :readonly="isCloudPass(editor.cloudPass)"
          v-model="editor.price"
          class="portal-input"
          inputmode="decimal"
          aria-describedby="plan-price-help"
          maxlength="9"
          required
      /></CasePacketField>
      <p id="plan-price-help" class="mt-1 text-sm text-casepacket-muted">
        Enter the price including GST.
      </p>
    </div>
    <div>
      <label for="plan-minimum" class="portal-label">
        {{ editor.accountType === 'personal' ? 'Devices included' : 'Minimum devices' }}
      </label>
      <CasePacketField>
        <input
          id="plan-minimum"
          :readonly="editor.accountType === 'organisation' && isCloudPass(editor.cloudPass)"
          v-model.number="editor.minimumDevices"
          class="portal-input"
          type="number"
          min="1"
          max="100"
          required
        />
      </CasePacketField>
    </div>
    <p v-if="error" role="alert" class="portal-error">{{ error }}</p>
    <div class="flex flex-wrap gap-3">
      <button type="submit" class="ui-button ui-button--primary" :disabled="busy">
        {{ submitLabel }}
      </button>
      <button
        type="button"
        class="ui-button ui-button--secondary"
        :disabled="busy"
        @click="emit('cancel')"
      >
        Cancel
      </button>
    </div>
  </form>
</template>
