<script setup lang="ts">
import { Plus, CreditCard } from '@lucide/vue'
import CatalogueFormDialog from '~/components/portal/CatalogueFormDialog.vue'
import CouponOfferEditor from '~/components/portal/CouponOfferEditor.vue'
import LicencePlanForm from '~/components/portal/LicencePlanForm.vue'
import PrepaidDiscountEditor from '~/components/portal/PrepaidDiscountEditor.vue'
import { parseApiError } from '~/utils/api-error'
import { licencePrice } from '~/utils/licence-price'

definePageMeta({ layout: false, pageTransition: false })
usePrivatePageSeo('Licence plans', 'Manage the CasePacket licence catalogue.')

const { data, error, refresh, pending } = useDashboardFetch('/api/internal/plans')
type Plan = NonNullable<typeof data.value>['plans'][number]

const editor = ref<{
  id?: string
  revision?: number
  status?: Plan['status']
  name: string
  description: string
  accountType: string
  cloudPass: string
  price: string
  minimumDevices: number
}>()
const busy = ref(false)
const editingError = ref('')
const notice = ref('')
const pendingRemoval = ref<{ plan: Plan; action: 'archive' | 'delete' }>()
const editorTrigger = shallowRef<HTMLElement>()

function openEditor(event: MouseEvent, plan?: Plan) {
  editorTrigger.value = event.currentTarget as HTMLElement
  pendingRemoval.value = undefined
  editingError.value = ''
  notice.value = ''
  editor.value = plan
    ? {
        id: plan.id,
        revision: plan.revision,
        status: plan.status,
        name: plan.name,
        description: plan.description,
        accountType: plan.accountType,
        cloudPass: plan.cloudPass ?? 'none',
        price: String(plan.monthlyPrice / 100),
        minimumDevices: plan.minimumDevices,
      }
    : {
        name: '',
        description: '',
        accountType: 'personal',
        cloudPass: 'none',
        price: '',
        minimumDevices: 1,
      }
}

function closeEditor() {
  if (busy.value) return
  editor.value = undefined
  editingError.value = ''
}

async function update(body: Record<string, unknown>, message: string) {
  busy.value = true
  notice.value = ''
  editingError.value = ''
  try {
    await $fetch('/api/internal/plans', { method: 'POST', body })
    pendingRemoval.value = undefined
    notice.value = message
    await refresh()
  } catch (problem) {
    editingError.value = parseApiError(problem).text
    return
  } finally {
    busy.value = false
  }
  closeEditor()
}

function save() {
  const plan = editor.value
  if (!plan || busy.value) return
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(plan.price.trim()) || Number(plan.price) < 1) {
    editingError.value = 'Enter a monthly price of at least ₹1, with up to two decimal places.'
    return
  }
  return update(
    {
      action: plan.id ? 'edit' : 'create',
      id: plan.id,
      revision: plan.revision,
      name: plan.name,
      description: plan.description,
      accountType: plan.accountType,
      cloudPass: plan.cloudPass === 'none' ? null : plan.cloudPass,
      monthlyPrice: Math.round(Number(plan.price) * 100),
      minimumDevices: plan.minimumDevices,
    },
    plan.status === 'published' ? 'Plan updated.' : 'Draft saved.',
  )
}
</script>

<template>
  <NuxtLayout
    :loading="!data && !error"
    :pending="pending"
    name="portal"
    title="Licence plans"
    description="Manage licence pricing, prepaid discounts and coupon offers."
  >
    <div class="portal-content staff-page plans-page">
      <div v-if="error" role="alert" class="portal-error mt-6">
        {{ parseApiError(error).text }}
        <button type="button" class="ui-action-link ml-2" @click="refresh()">Try again</button>
      </div>

      <template v-else-if="data">
        <section aria-labelledby="plan-catalogue-heading">
          <header class="staff-section-header">
            <h2 id="plan-catalogue-heading" class="text-xl font-semibold">
              <CreditCard :size="20" aria-hidden="true" /> Plan catalogue
            </h2>
            <button
              class="ui-button ui-button--primary"
              type="button"
              aria-haspopup="dialog"
              :disabled="busy"
              @click="openEditor($event)"
            >
              <Plus :size="16" aria-hidden="true" />
              New plan
            </button>
          </header>
          <p v-if="notice" class="portal-notice mt-6" role="status">{{ notice }}</p>
          <p v-if="editingError && !editor" class="portal-error mt-6" role="alert">
            {{ editingError }}
          </p>

          <div v-if="data.plans.length" class="plan-list min-w-0">
            <ul class="plan-grid grid gap-4">
              <li v-for="plan in data.plans" :key="plan.id" class="ui-card flex min-w-0 flex-col">
                <div class="pb-4">
                  <header class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <div class="min-w-0">
                      <h3 class="text-xl font-semibold wrap-anywhere">{{ plan.name }}</h3>
                      <p class="text-sm capitalize text-casepacket-muted">
                        {{ plan.accountType }}
                      </p>
                    </div>
                    <span
                      class="ui-badge capitalize"
                      :class="{
                        'ui-status--success': plan.status === 'published',
                        'ui-status--info': plan.status === 'draft',
                      }"
                    >
                      {{ plan.status }}
                    </span>
                  </header>
                  <div class="mt-4 border-t border-casepacket-rule pt-3">
                    <p class="flex flex-wrap items-baseline gap-x-2">
                      <span class="text-2xl font-semibold wrap-anywhere tabular-nums">{{
                        licencePrice(plan.monthlyPrice)
                      }}</span>
                      <span class="text-sm text-casepacket-muted">
                        {{ plan.accountType === 'personal' ? 'per month' : 'per device per month' }}
                      </span>
                    </p>
                    <p v-if="plan.monthlyCloudCredits" class="text-xs mt-1 text-casepacket-muted">
                      {{ plan.monthlyCloudCredits.toLocaleString('en-IN') }} Cloud AI credits
                      {{
                        plan.accountType === 'organisation'
                          ? 'per paid seat each month'
                          : 'per month'
                      }}
                    </p>
                    <p class="text-xs mt-1 text-casepacket-muted">
                      <template v-if="plan.accountType === 'personal'">
                        {{ plan.minimumDevices }}
                        {{ plan.minimumDevices === 1 ? 'device' : 'devices' }} included ·
                      </template>
                      <template v-else-if="plan.minimumDevices > 1">
                        {{ plan.minimumDevices }} device minimum ·
                      </template>
                      Includes GST
                    </p>
                  </div>
                  <p class="text-sm mt-4 wrap-anywhere whitespace-pre-line text-casepacket-muted">
                    {{ plan.description }}
                  </p>
                </div>
                <footer
                  v-if="plan.status !== 'archived' || plan.canDelete"
                  class="mt-auto flex flex-wrap items-center gap-2 border-t border-casepacket-rule pt-4"
                >
                  <button
                    v-if="plan.status !== 'archived'"
                    type="button"
                    class="ui-button ui-button--secondary"
                    :disabled="busy"
                    aria-haspopup="dialog"
                    :aria-label="`Edit ${plan.name}`"
                    @click="openEditor($event, plan)"
                  >
                    Edit
                  </button>
                  <button
                    v-if="plan.status === 'draft'"
                    type="button"
                    class="ui-button ui-button--primary"
                    :disabled="busy || Boolean(editor)"
                    :aria-label="`Publish ${plan.name}`"
                    @click="
                      update(
                        { action: 'publish', id: plan.id, revision: plan.revision },
                        'Plan published.',
                      )
                    "
                  >
                    Publish
                  </button>
                  <button
                    v-if="plan.status === 'published'"
                    type="button"
                    class="ui-button ui-button--secondary"
                    :disabled="busy || Boolean(editor)"
                    :aria-label="`Archive ${plan.name}`"
                    @click="pendingRemoval = { plan, action: 'archive' }"
                  >
                    Archive
                  </button>
                  <button
                    v-if="plan.canDelete"
                    type="button"
                    class="ui-button ui-button--danger"
                    :disabled="busy || Boolean(editor)"
                    :aria-label="`Delete ${plan.name}`"
                    @click="pendingRemoval = { plan, action: 'delete' }"
                  >
                    Delete
                  </button>
                </footer>
                <section
                  v-if="pendingRemoval?.plan.id === plan.id"
                  class="ui-callout ui-status--warning mt-4"
                >
                  <p class="text-sm">
                    {{
                      pendingRemoval.action === 'delete'
                        ? 'Permanently delete this plan?'
                        : 'Archive this plan to remove it from the available plans.'
                    }}
                  </p>
                  <div class="mt-3 flex flex-wrap gap-3">
                    <button
                      type="button"
                      class="ui-button ui-button--danger"
                      :disabled="busy"
                      @click="
                        update(
                          { action: pendingRemoval.action, id: plan.id, revision: plan.revision },
                          pendingRemoval.action === 'delete' ? 'Plan deleted.' : 'Plan archived.',
                        )
                      "
                    >
                      {{
                        pendingRemoval.action === 'delete' ? 'Confirm delete' : 'Confirm archive'
                      }}
                    </button>
                    <button
                      type="button"
                      class="ui-button ui-button--secondary"
                      :disabled="busy"
                      @click="pendingRemoval = undefined"
                    >
                      Cancel
                    </button>
                  </div>
                </section>
              </li>
            </ul>
          </div>
          <p v-else class="ui-card text-sm text-casepacket-muted">
            No licence plans yet. Create a draft to get started.
          </p>
        </section>

        <CatalogueFormDialog
          :open="Boolean(editor)"
          :opener="editorTrigger"
          :title="editor?.id ? 'Edit licence plan' : 'New licence plan'"
          :description="
            editor?.id ? undefined : 'Save a draft, then publish it from the catalogue.'
          "
          @dismiss="closeEditor"
        >
          <LicencePlanForm
            v-if="editor"
            v-model="editor"
            :busy="busy"
            :error="editingError"
            :submit-label="editor.status === 'published' ? 'Save changes' : 'Save draft'"
            @save="save"
            @cancel="closeEditor"
          />
        </CatalogueFormDialog>

        <PrepaidDiscountEditor :discounts="data.discounts" :refresh-discounts="() => refresh()" />
        <CouponOfferEditor
          :offers="data.offers"
          :plans="data.plans"
          :refresh-offers="() => refresh()"
        />
      </template>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.plans-page {
  padding-block-start: 24px;
}

.plan-list {
  container-type: inline-size;
}

@container (min-width: 38rem) {
  .plan-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
