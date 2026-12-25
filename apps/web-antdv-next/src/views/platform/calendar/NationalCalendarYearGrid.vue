<script lang="ts" setup>
import type { NationalDayCell } from './national-calendar';

import type { NationalCalendarDay } from '#/api/calendar-types';

import { computed, nextTick, ref, watch } from 'vue';

import { Drawer, Tag } from 'antdv-next';

import { $t } from '#/locales';

import {
  NATIONAL_DAY_TYPES,
  nationalCalendarMonths,
  WEEKDAYS,
} from './national-calendar';

const props = defineProps<{
  days: NationalCalendarDay[];
  loading: boolean;
  year: number;
}>();

const months = computed(() => nationalCalendarMonths(props.year, props.days));
const adjustments = computed(() =>
  props.days.toSorted((left, right) => left.date.localeCompare(right.date)),
);
const counts = computed(() => ({
  holiday: props.days.filter((day) => day.type === 'NATIONAL_HOLIDAY').length,
  workday: props.days.filter((day) => day.type === 'NATIONAL_MAKEUP_WORKDAY')
    .length,
}));
const detail = ref<NationalDayCell>();
const detailOpen = ref(false);
const adjustmentsOpen = ref(false);
const monthGrid = ref<HTMLElement>();
let detailTrigger: HTMLButtonElement | undefined;

function focusDate(date: string) {
  const cell = monthGrid.value?.querySelector<HTMLButtonElement>(
    `[data-calendar-date="${CSS.escape(date)}"]`,
  );
  cell?.scrollIntoView({ block: 'center', inline: 'nearest' });
  cell?.focus({ preventScroll: true });
}

function showDetail(day: NationalDayCell, event: MouseEvent) {
  detailTrigger = event.currentTarget as HTMLButtonElement;
  detail.value = day;
  detailOpen.value = true;
}

function onDetailChange(open: boolean) {
  if (open || detailOpen.value) return;
  const trigger = detailTrigger;
  detailTrigger = undefined;
  detail.value = undefined;
  void nextTick(() => trigger?.focus({ preventScroll: true }));
}

watch(
  () => [props.year, props.loading],
  () => {
    detailOpen.value = false;
    adjustmentsOpen.value = false;
  },
);
</script>

<template>
  <div class="national-calendar-container" :aria-busy="loading">
    <div
      v-if="!loading"
      class="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground"
    >
      <span v-if="adjustments.length > 0" class="font-medium text-foreground">
        {{ $t('page.platform.calendar.yearGrid.summary', counts) }}
      </span>
      <button
        v-if="adjustments.length > 0"
        type="button"
        class="rounded-sm px-1 py-1 text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        :aria-expanded="adjustmentsOpen"
        :aria-controls="`national-calendar-adjustments-${year}`"
        @click="adjustmentsOpen = !adjustmentsOpen"
      >
        {{
          $t(
            adjustmentsOpen
              ? 'page.platform.calendar.yearGrid.hideAdjustments'
              : 'page.platform.calendar.yearGrid.showAdjustments',
          )
        }}
        <span aria-hidden="true" class="ml-1">{{
          adjustmentsOpen ? '▴' : '▾'
        }}</span>
      </button>
      <span
        v-for="type in (adjustments.length > 0 ? NATIONAL_DAY_TYPES : [])"
        :key="type"
        class="inline-flex items-center gap-1"
      >
        <Tag
          :color="type === 'NATIONAL_HOLIDAY' ? 'red' : 'green'"
          variant="filled"
          class="m-0"
        >
          {{ $t(`page.platform.calendar.yearGrid.markers.${type}`) }}
        </Tag>
        {{ $t(`page.platform.calendar.types.${type}`) }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          class="size-3 rounded-sm border border-border"
        ></span>
        {{ $t('page.platform.calendar.types.WEEKDAY') }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span aria-hidden="true" class="size-3 rounded-sm bg-muted"></span>
        {{ $t('page.platform.calendar.types.WEEKEND') }}
      </span>
    </div>
    <div v-else class="mb-4 h-6 w-40 animate-pulse rounded bg-muted"></div>

    <ul
      v-if="!loading && adjustments.length > 0"
      v-show="adjustmentsOpen"
      :id="`national-calendar-adjustments-${year}`"
      :aria-label="$t('page.platform.calendar.yearGrid.adjustments')"
      class="national-calendar-adjustments mb-5 grid list-none gap-x-4 gap-y-1 rounded-lg bg-muted/30 p-2"
    >
      <li v-for="day in adjustments" :key="day.date" class="min-w-0">
        <button
          type="button"
          class="flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          @click="focusDate(day.date)"
        >
          <time :datetime="day.date" class="shrink-0 tabular-nums">{{
            day.date
          }}</time>
          <Tag
            :color="day.type === 'NATIONAL_HOLIDAY' ? 'red' : 'green'"
            variant="filled"
            class="m-0"
          >
            <span>
              <span aria-hidden="true" class="mr-1">{{
                $t(`page.platform.calendar.yearGrid.markers.${day.type}`)
              }}</span>
              {{ $t(`page.platform.calendar.types.${day.type}`) }}
            </span>
          </Tag>
          <span class="min-w-0 break-words font-medium">{{
            day.holidayName
          }}</span>
        </button>
      </li>
    </ul>

    <div
      ref="monthGrid"
      class="national-calendar-months grid gap-3"
      :aria-hidden="loading"
    >
      <section
        v-for="{ cells, month, offset } in months"
        :key="month"
        class="min-w-0 rounded-lg bg-muted/30 p-3"
      >
        <h2 class="mb-2 text-sm font-semibold">
          {{ $t('page.platform.calendar.yearGrid.month', { month }) }}
        </h2>
        <div class="grid grid-cols-7 gap-0.5 text-center text-xs">
          <span
            v-for="weekday in WEEKDAYS"
            :key="weekday"
            class="pb-1 font-medium text-muted-foreground"
          >
            {{ $t(`page.platform.calendar.weekdays.${weekday}`) }}
          </span>
          <span v-for="blank in offset" :key="blank" aria-hidden="true"></span>
          <template v-for="day in cells" :key="day.date">
            <span
              v-if="loading"
              class="h-7 animate-pulse rounded bg-muted"
            ></span>
            <time
              v-else-if="day.type === 'WEEKDAY' || day.type === 'WEEKEND'"
              :datetime="day.date"
              class="flex h-7 items-center justify-center rounded text-muted-foreground tabular-nums"
              :class="{ 'bg-muted': day.type === 'WEEKEND' }"
            >
              <span aria-hidden="true">{{ day.label }}</span>
              <span class="sr-only">{{ day.date }}
                {{ $t(`page.platform.calendar.types.${day.type}`) }}</span>
            </time>
            <button
              v-else
              type="button"
              class="flex h-7 min-w-0 items-center justify-center rounded-sm tabular-nums hover:bg-accent focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-primary"
              :data-calendar-date="day.date"
              :aria-label="`${day.date} ${$t(`page.platform.calendar.types.${day.type}`)} ${day.holidayName ?? ''}`"
              @click="showDetail(day, $event)"
            >
              <Tag
                :color="day.type === 'NATIONAL_HOLIDAY' ? 'red' : 'green'"
                variant="filled"
                class="inline-flex w-full items-center justify-center font-semibold"
                :style="{ marginInlineEnd: 0, paddingInline: 0 }"
              >
                <span class="inline-flex items-center gap-px">
                  {{ day.label }}<span class="text-[0.625rem]">{{
                    $t(`page.platform.calendar.yearGrid.markers.${day.type}`)
                  }}</span>
                </span>
              </Tag>
            </button>
          </template>
        </div>
      </section>
    </div>
  </div>

  <Drawer
    :open="detailOpen"
    size="min(100vw, 360px)"
    :title="$t('page.platform.calendar.yearGrid.details')"
    :after-open-change="onDetailChange"
    :focusable="{ focusTriggerAfterClose: false }"
    @close="detailOpen = false"
  >
    <dl v-if="detail" class="grid gap-3">
      <div>
        <dt class="text-sm text-muted-foreground">
          {{ $t('page.platform.calendar.columns.date') }}
        </dt>
        <dd class="m-0 text-base font-semibold">
          <time :datetime="detail.date">{{ detail.date }}</time>
        </dd>
      </div>
      <div>
        <dt class="text-sm text-muted-foreground">
          {{ $t('page.platform.calendar.columns.type') }}
        </dt>
        <dd class="m-0">
          {{ $t(`page.platform.calendar.types.${detail.type}`) }}
        </dd>
      </div>
      <div>
        <dt class="text-sm text-muted-foreground">
          {{ $t('page.platform.calendar.columns.holidayName') }}
        </dt>
        <dd class="m-0 break-words">{{ detail.holidayName }}</dd>
      </div>
    </dl>
  </Drawer>
</template>

<style scoped>
.national-calendar-container {
  container-type: inline-size;
}

.national-calendar-months {
  grid-template-columns: minmax(0, 1fr);
}

@container (min-width: 440px) {
  .national-calendar-months {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (min-width: 680px) {
  .national-calendar-adjustments {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .national-calendar-months {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container (min-width: 900px) {
  .national-calendar-months {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
