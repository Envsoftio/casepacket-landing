<script setup lang="ts">
import { ChartNoAxesCombined } from '@lucide/vue'
import { formatUtcDay } from '~/utils/format-date'
import { computed, ref, useId, watch } from 'vue'

const props = defineProps<{
  india?: boolean
  compact?: boolean
  title: string
  description: string
  compare?: boolean
  days: { date: number }[]
  series: { label: string; values: (number | null)[]; failure?: boolean; percentage?: boolean }[]
}>()

const titleId = useId()
const selection = ref(0)
const selectedDay = ref<number>()
watch(
  () => props.days[0]?.date,
  () => {
    selectedDay.value = undefined
  },
)
const dayIndex = computed(() =>
  Math.min(selectedDay.value ?? props.days.length - 1, props.days.length - 1),
)
const activeDay = computed(() => props.days[dayIndex.value])
const plots = computed(() => {
  const visible = props.compare
    ? props.series
    : props.series.slice(selection.value, selection.value + 1)
  return visible.map((series) => {
    const max = series.values.reduce<number>((peak, value) => Math.max(peak, value ?? 0), 0)
    const minimumStep = series.percentage ? 0.0025 : 1
    const magnitude = 10 ** Math.floor(Math.log10(Math.max(max / 4, minimumStep)))
    const step = Math.max(minimumStep, Math.ceil(max / (4 * magnitude)) * magnitude)
    const scale = series.percentage ? Math.min(1, 4 * step) : 4 * step
    return {
      ...series,
      hasValues: series.values.some((value) => value !== null),
      max,
      scale,
      ticks: [scale, scale / 2, 0],
    }
  })
})
const countFormat = new Intl.NumberFormat('en')
const compactFormat = new Intl.NumberFormat('en', { notation: 'compact' })
const percentFormat = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 2 })
function displayValue(value: number | null, percentage?: boolean) {
  if (value === null) return 'No outcomes'
  if (!percentage) return countFormat.format(value)
  return value > 0 && value < 0.0001 ? '<0.01%' : percentFormat.format(value)
}
const readouts = computed(() =>
  plots.value.map((plot) => {
    const value = plot.values[dayIndex.value] ?? null
    return {
      label: plot.label,
      failure: plot.failure && value !== null && value > 0,
      unavailable: value === null,
      value: displayValue(value, plot.percentage),
    }
  }),
)
const selectedCounts = computed(() =>
  readouts.value.map((item) => item.label + ': ' + item.value).join(', '),
)
const dayLabel = computed(() =>
  activeDay.value ? formatUtcDay(activeDay.value.date) + (props.india ? ' IST' : ' UTC') : '',
)
</script>

<template>
  <section
    class="min-w-0"
    :class="!compact && !india && 'rounded-lg border border-casepacket-rule p-4 sm:p-5'"
    :aria-labelledby="titleId"
  >
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div :class="compact && 'flex-[1_1_24rem]'">
        <h3 :id="titleId" class="text-lg font-semibold">
          <ChartNoAxesCombined :size="20" aria-hidden="true" /> {{ title }}
        </h3>
        <p class="mt-1 max-w-prose text-sm text-casepacket-muted">{{ description }}</p>
      </div>
      <slot name="controls">
        <label v-if="!compare" class="flex min-w-0 max-w-full items-center gap-2 text-sm">
          Metric
          <select
            v-model="selection"
            :aria-label="title + ' metric'"
            class="portal-input min-w-0 w-auto! flex-1 normal-case!"
          >
            <option v-for="(item, index) in series" :key="item.label" :value="index">
              {{ item.label }}
            </option>
          </select>
        </label>
      </slot>
    </div>

    <template v-if="plots.length && activeDay">
      <div
        class="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums"
        :class="{
          'border-y border-casepacket-rule py-2': compact,
          'daily-readout': compact && compare,
        }"
      >
        <span class="font-medium"
          >{{ dayLabel }}{{ dayIndex === days.length - 1 ? ' · Partial day' : '' }}</span
        >
        <span
          v-for="item in readouts"
          :key="item.label"
          class="flex flex-wrap items-baseline gap-x-1.5"
        >
          <span v-if="item.unavailable" class="text-casepacket-muted"
            >{{ item.label }} unavailable</span
          >
          <template v-else>
            <strong
              :class="[
                compact ? 'text-base' : 'text-xl',
                item.failure ? 'text-casepacket-danger' : 'text-casepacket-accent',
              ]"
            >
              {{ item.value }}
            </strong>
            {{ item.label.toLowerCase() }}
          </template>
        </span>
      </div>
      <div
        :class="{ 'compact-plot': compact }"
        class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs tabular-nums"
        data-chart-enter
        aria-hidden="true"
      >
        <template v-for="plot in plots" :key="compare ? plot.label : 0">
          <div v-if="compare" class="col-start-2 mt-4 mb-2 flex items-center gap-2 font-semibold">
            <span
              class="size-2 rounded-sm"
              :class="
                plot.failure && plot.max > 0 ? 'bg-casepacket-danger' : 'bg-casepacket-accent'
              "
            />
            {{ plot.label }}
          </div>
          <p v-if="compact && !plot.max" class="col-start-2 py-2 text-casepacket-muted">
            {{
              plot.percentage
                ? plot.hasValues
                  ? '0% on days with finished jobs'
                  : 'No finished jobs'
                : 'No ' + plot.label.toLowerCase() + ' reported'
            }}
          </p>
          <template v-else>
            <div class="col-start-1 flex flex-col justify-between text-right text-casepacket-muted">
              <span v-for="tick in plot.ticks" :key="tick">{{
                plot.percentage ? percentFormat.format(tick) : compactFormat.format(tick)
              }}</span>
            </div>
            <div
              class="relative col-start-2 border-y border-casepacket-rule"
              :class="
                compact && compare ? 'h-16 sm:h-20' : compare ? 'h-24 sm:h-28' : 'h-36 sm:h-44'
              "
            >
              <div
                class="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-casepacket-rule"
              />
              <div class="flex h-full" data-chart-plot>
                <div
                  v-for="(value, index) in plot.values"
                  :key="index"
                  class="relative flex h-full min-w-0 flex-1 items-end overflow-hidden"
                  :title="
                    compact
                      ? formatUtcDay(days[index]!.date) +
                        ' · ' +
                        plot.label +
                        ': ' +
                        displayValue(value, plot.percentage)
                      : undefined
                  "
                  :class="[
                    compact && days.length > 60 ? 'px-0 sm:px-[0.5px]' : 'px-[0.5px] sm:px-px',
                    {
                      'bg-casepacket-tint': dayIndex === index,
                      'outline-1 -outline-offset-1 outline-casepacket-accent':
                        compact && dayIndex === index,
                    },
                  ]"
                  @pointermove="selectedDay = index"
                  @pointerdown="selectedDay = index"
                >
                  <div
                    v-if="value !== null && (value > 0 || (!compact && plot.percentage))"
                    class="h-full w-full rounded-t-sm"
                    data-chart-bar
                    :class="
                      plot.failure && value > 0 ? 'bg-casepacket-danger' : 'bg-casepacket-accent'
                    "
                    :style="{
                      minHeight: compact && value > 0 ? '1px' : undefined,
                      maxWidth: compact ? '42px' : undefined,
                      marginInline: compact ? 'auto' : undefined,
                      '--bar-height': (100 * value) / plot.scale + '%',
                    }"
                  />
                  <span
                    v-else-if="compact && plot.percentage && value === 0"
                    class="mx-auto w-full max-w-2 border-b border-casepacket-muted"
                  />
                </div>
              </div>
            </div>
          </template>
        </template>
        <div
          v-if="!compact || plots.some((plot) => plot.max)"
          class="axis-dates col-start-2 mt-2 flex justify-between text-casepacket-muted"
        >
          <span>{{ formatUtcDay(days[0]!.date) }}</span>
          <span v-if="days.length > 2">{{
            formatUtcDay(days[Math.floor(days.length / 2)]!.date)
          }}</span>
          <span v-if="days.length > 1">{{ formatUtcDay(days[days.length - 1]!.date) }}</span>
        </div>
      </div>

      <label
        v-if="days.length > 1"
        class="mt-4 flex items-center gap-3 text-xs text-casepacket-muted"
      >
        Inspect day
        <input
          class="min-w-0 h-9 flex-1 cursor-pointer accent-casepacket-accent"
          type="range"
          min="0"
          :max="days.length - 1"
          :value="dayIndex"
          :aria-label="title + ', inspect day'"
          :aria-valuetext="
            dayLabel + (dayIndex === days.length - 1 ? ', partial day' : '') + ', ' + selectedCounts
          "
          @input="selectedDay = Number(($event.target as HTMLInputElement).value)"
        />
      </label>
      <template v-for="plot in plots" :key="plot.label">
        <p
          v-if="!plot.percentage && !plot.max"
          :class="compact ? 'sr-only' : 'mt-3 text-sm text-casepacket-muted'"
        >
          No {{ plot.label.toLowerCase() }} were reported in this range.
        </p>
      </template>
    </template>
    <p v-else-if="compact" class="mt-3 text-sm text-casepacket-muted">
      No daily reports available for this period.
    </p>
  </section>
</template>

<style scoped>
.compact-plot {
  container-type: inline-size;
}
.compact-plot [data-chart-bar] {
  translate: 0 calc(100% - max(1px, var(--bar-height)));
}
@container (max-width: 360px) {
  .axis-dates span:nth-child(2):not(:last-child) {
    display: none;
  }
}
@container (max-width: 720px) {
  .daily-readout {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .daily-readout > span:first-child {
    grid-column: 1 / -1;
  }
  .daily-readout strong {
    width: 100%;
  }
}
</style>
