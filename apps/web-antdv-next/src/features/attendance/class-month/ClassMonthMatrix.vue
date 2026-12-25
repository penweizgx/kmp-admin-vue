<script setup lang="ts">
import type {
  ClassMonthDayTarget,
  ClassMonthMatrixInput,
  ClassMonthStudent,
} from './model';

import { computed } from 'vue';

import { Button, Empty, Tag } from 'antdv-next';

import { ATTENDANCE_DAY_STATUS_COLOR } from '../day-status';
import {
  buildClassMonthMatrix,
  CLASS_MONTH_ARCHIVE_STATUS,
  CLASS_MONTH_DAY_STATUS_LABELS,
  CLASS_MONTH_EVENT_LABELS,
  CLASS_MONTH_STATUS_LABELS,
} from './model';

const props = defineProps<{ matrix: ClassMonthMatrixInput }>();

const emit = defineEmits<{ openDay: [target: ClassMonthDayTarget] }>();

const slots = defineSlots<{
  'row-actions'?: (props: {
    student: Pick<ClassMonthStudent, 'archiveStatus' | 'id' | 'name'>;
  }) => unknown;
}>();

const view = computed(() => buildClassMonthMatrix(props.matrix));
</script>

<template>
  <section class="space-y-3" aria-label="班级月度考勤">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="font-medium">{{ view.month }} 班级月度考勤</h2>
      <Tag>{{ CLASS_MONTH_STATUS_LABELS[view.status] }}</Tag>
    </div>

    <Empty v-if="view.rows.length === 0" description="本月无主班学生" />

    <div
      v-else
      class="overflow-x-auto rounded-md border"
      role="region"
      aria-label="考勤矩阵，可横向滚动"
      tabindex="0"
    >
      <table class="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr class="bg-muted">
            <th
              scope="col"
              class="bg-muted sticky left-0 z-10 min-w-40 border-b border-r px-3 py-2 text-left"
            >
              学生
            </th>
            <th
              scope="col"
              class="min-w-28 border-b border-r px-3 py-2 text-left"
            >
              归档状态
            </th>
            <th
              v-for="column in view.columns"
              :key="column.date"
              scope="col"
              class="min-w-32 border-b border-r px-3 py-2"
            >
              <div class="font-medium">
                <time :datetime="column.date">{{ column.day }}日</time>
              </div>
              <div class="text-muted-foreground text-xs">
                {{ column.weekday }}
              </div>
            </th>
            <th
              v-if="slots['row-actions']"
              scope="col"
              class="min-w-32 border-b px-3 py-2"
            >
              操作
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in view.rows" :key="row.id" class="align-top">
            <th
              scope="row"
              class="bg-background sticky left-0 z-10 min-w-40 border-b border-r px-3 py-2 text-left font-medium"
            >
              <div>{{ row.name }}</div>
              <ul
                v-if="row.otherEvents.length"
                class="text-muted-foreground mt-1 space-y-1 text-xs"
              >
                <li v-for="(event, index) in row.otherEvents" :key="index">
                  {{ CLASS_MONTH_EVENT_LABELS[event.kind] }}
                  <time :datetime="event.date">{{ event.date }}</time>
                </li>
              </ul>
            </th>
            <td class="border-b border-r px-3 py-2">
              <Tag :color="CLASS_MONTH_ARCHIVE_STATUS[row.archiveStatus].color">
                {{ CLASS_MONTH_ARCHIVE_STATUS[row.archiveStatus].label }}
              </Tag>
            </td>
            <td
              v-for="cell in row.cells"
              :key="cell.date"
              class="border-b border-r px-2 py-2 text-center"
            >
              <Button
                v-if="cell.day?.canViewDetails"
                :aria-label="`${row.name} ${cell.date} ${CLASS_MONTH_DAY_STATUS_LABELS[cell.day.status]}，查看详情`"
                class="!h-auto !p-0"
                size="small"
                type="link"
                @click="emit('openDay', { date: cell.date, studentId: row.id })"
              >
                <Tag
                  :color="ATTENDANCE_DAY_STATUS_COLOR[cell.day.status]"
                  class="!m-0"
                >
                  {{ CLASS_MONTH_DAY_STATUS_LABELS[cell.day.status] }}
                </Tag>
              </Button>
              <Tag
                v-else-if="cell.day"
                :color="ATTENDANCE_DAY_STATUS_COLOR[cell.day.status]"
                class="!m-0"
              >
                {{ CLASS_MONTH_DAY_STATUS_LABELS[cell.day.status] }}
              </Tag>
              <template v-else>
                <span class="text-muted-foreground" aria-hidden="true">—</span>
                <span class="sr-only">当日不在本班考勤范围</span>
              </template>

              <ul
                v-if="cell.events.length"
                class="text-muted-foreground mt-1 space-y-1 text-xs"
              >
                <li v-for="(event, index) in cell.events" :key="index">
                  {{ CLASS_MONTH_EVENT_LABELS[event.kind] }}
                </li>
              </ul>
            </td>
            <td
              v-if="slots['row-actions']"
              class="border-b px-3 py-2 text-center"
            >
              <slot
                name="row-actions"
                :student="{
                  archiveStatus: row.archiveStatus,
                  id: row.id,
                  name: row.name,
                }"
              ></slot>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
