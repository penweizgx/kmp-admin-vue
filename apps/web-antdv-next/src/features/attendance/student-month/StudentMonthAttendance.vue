<script lang="ts" setup>
import type {
  StudentAttendanceDayAction,
  StudentAttendanceMonthState,
} from './model';

import { computed } from 'vue';

import { preferences } from '@vben/preferences';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Select,
  Spin,
  Tag,
} from 'antdv-next';
import dayjs from 'dayjs';

import { $t } from '#/locales';

import { parseAttendanceMonth } from '../context/attendance-context';
import { ATTENDANCE_DAY_STATUS_COLOR } from '../day-status';
import {
  buildStudentAttendanceWeeks,
  formatStudentAttendanceRate,
} from './model';

const props = defineProps<{
  archiveVersion?: string;
  campusName?: string;
  month: string;
  selectedDate?: string;
  state: StudentAttendanceMonthState;
  studentIdentifier?: string;
  studentName: string;
}>();

const emit = defineEmits<{
  dayAction: [action: StudentAttendanceDayAction, date: string];
  retry: [];
  selectDate: [date: string];
  selectMonth: [month: string];
  selectVersion: [version?: string];
}>();

const versionOptions = computed(() => {
  const base = [
    { label: $t('attendance.studentMonth.liveView'), value: 'LIVE' },
  ];
  if (props.state.kind !== 'ready' || !props.state.archiveVersions?.length) {
    return base;
  }
  return [
    ...base,
    ...props.state.archiveVersions.map((v) => ({
      label: v.active
        ? $t('attendance.studentMonth.versionActive', { v: v.archiveVersion })
        : $t('attendance.studentMonth.versionHistory', { v: v.archiveVersion }),
      value: v.archiveVersion,
    })),
  ];
});

const activeVersionMeta = computed(() => {
  const s = props.state;
  if (s.kind !== 'ready' || !s.archiveVersion) return undefined;
  return s.archiveVersions?.find((v) => v.archiveVersion === s.archiveVersion);
});

const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const monthValue = computed(() => dayjs(`${props.month}-01`));
const weeks = computed(() =>
  props.state.kind === 'ready'
    ? buildStudentAttendanceWeeks(props.month, props.state.days)
    : [],
);
const selectedDay = computed(
  () =>
    weeks.value.flat().find((cell) => cell?.date === props.selectedDate)
      ?.detail,
);
const summary = computed(() =>
  props.state.kind === 'ready' ? props.state.summary : undefined,
);
const summaryItems = computed(() => {
  const data = summary.value;
  return data
    ? [
        { key: 'expectedDays', value: data.expectedDays },
        { key: 'presentDays', value: data.presentDays },
        { key: 'leaveDays', value: data.leaveDays },
        { key: 'pendingDays', value: data.pendingDays },
        { key: 'unprocessedAbsenceDays', value: data.unprocessedAbsenceDays },
        {
          key: 'attendanceRate',
          value: formatStudentAttendanceRate(
            data.attendanceRatePercent,
            preferences.app.locale,
            $t('attendance.studentMonth.unavailable'),
          ),
        },
      ]
    : [];
});

function changeMonth(_value: unknown, formattedMonth: string | string[]) {
  const month = parseAttendanceMonth(formattedMonth);
  if (month && month !== props.month) emit('selectMonth', month);
}
</script>

<template>
  <section :aria-label="$t('attendance.studentMonth.title')" class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-base font-semibold">
          {{ $t('attendance.studentMonth.title') }}
        </h2>
        <div class="flex flex-wrap items-center gap-x-2 text-sm">
          <span class="font-medium">{{ studentName }}</span>
          <span v-if="studentIdentifier" class="text-muted-foreground">
            {{ studentIdentifier }}
          </span>
          <span v-if="campusName" class="text-muted-foreground">{{
            campusName
          }}</span>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Select
          v-if="versionOptions.length > 1"
          :options="versionOptions"
          :value="archiveVersion || 'LIVE'"
          class="min-w-[140px]"
          @change="
            (val: unknown) => emit('selectVersion', String(val || 'LIVE'))
          "
        />
        <DatePicker
          :allow-clear="false"
          :aria-label="$t('attendance.studentMonth.pickMonth')"
          :value="monthValue"
          format="YYYY-MM"
          picker="month"
          @change="changeMonth"
        />
      </div>
    </div>

    <div
      v-if="state.kind === 'loading'"
      class="grid min-h-32 place-items-center"
      role="status"
    >
      <Spin />
      <span class="sr-only">{{ $t('attendance.studentMonth.loading') }}</span>
    </div>
    <Alert
      v-else-if="state.kind === 'forbidden'"
      :title="$t('attendance.studentMonth.forbidden')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="state.kind === 'error'"
      :description="state.message"
      :title="$t('attendance.studentMonth.loadError')"
      show-icon
      type="error"
    >
      <template #action>
        <Button size="small" @click="emit('retry')">
          {{ $t('attendance.studentMonth.retry') }}
        </Button>
      </template>
    </Alert>
    <Empty
      v-else-if="state.kind === 'empty'"
      :description="$t('attendance.studentMonth.empty')"
    />
    <template v-else>
      <Alert
        v-if="state.mode === 'ARCHIVE_SNAPSHOT' && state.archiveVersion"
        :description="
          activeVersionMeta
            ? $t('attendance.studentMonth.snapshotMeta', {
                by: activeVersionMeta.archivedByName || '-',
                at: activeVersionMeta.archivedAt.slice(0, 16).replace('T', ' '),
                digest: activeVersionMeta.calendarDigest.slice(0, 10),
              })
            : undefined
        "
        :title="
          $t('attendance.studentMonth.snapshotBanner', {
            v: state.archiveVersion,
          })
        "
        show-icon
        type="info"
      />
      <div v-if="summary" class="space-y-1.5">
        <dl
          class="grid grid-cols-2 gap-px overflow-hidden rounded-md bg-border sm:grid-cols-3 lg:grid-cols-6"
        >
          <div
            v-for="item in summaryItems"
            :key="item.key"
            class="flex flex-col gap-1 bg-muted px-3 py-2.5"
          >
            <dt class="text-xs text-muted-foreground">
              {{ $t(`attendance.studentMonth.summary.${item.key}`) }}
            </dt>
            <dd class="text-base font-semibold tabular-nums">
              {{ item.value }}
            </dd>
          </div>
        </dl>
        <p v-if="summary.scopeLabel" class="text-xs text-muted-foreground">
          {{ summary.scopeLabel }}
        </p>
      </div>

      <div class="overflow-x-auto rounded-md border">
        <table class="w-full min-w-[30rem] table-fixed border-collapse text-sm">
          <caption class="sr-only">
            {{
              $t('attendance.studentMonth.calendar')
            }}
          </caption>
          <thead class="bg-muted text-muted-foreground">
            <tr>
              <th
                v-for="weekday in weekdays"
                :key="weekday"
                class="px-2 py-1.5 text-left text-xs font-medium"
                scope="col"
              >
                {{ $t(`attendance.studentMonth.weekday.${weekday}`) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(week, row) in weeks" :key="row">
              <td
                v-for="(cell, column) in week"
                :key="column"
                class="h-[4.5rem] border-t align-top [&:not(:first-child)]:border-s"
              >
                <button
                  v-if="cell?.detail"
                  :aria-label="`${cell.date} ${$t(`attendance.dayStatus.${cell.detail.status}`)}`"
                  :aria-pressed="cell.date === selectedDate"
                  class="flex h-full min-h-[4.5rem] w-full flex-col items-start gap-1 px-2 py-1.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-pressed:bg-muted"
                  type="button"
                  @click="emit('selectDate', cell.date)"
                >
                  <time :datetime="cell.date" class="font-medium tabular-nums">
                    {{ cell.day }}
                  </time>
                  <Tag
                    :color="ATTENDANCE_DAY_STATUS_COLOR[cell.detail.status]"
                    class="!me-0 max-w-full !whitespace-normal"
                  >
                    {{ $t(`attendance.dayStatus.${cell.detail.status}`) }}
                  </Tag>
                </button>
                <time
                  v-else-if="cell"
                  :datetime="cell.date"
                  class="block px-2 py-1.5 tabular-nums text-muted-foreground"
                >
                  {{ cell.day }}
                </time>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="selectedDay" class="space-y-2 rounded-md border px-3 py-2.5">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <time :datetime="selectedDay.date" class="font-semibold tabular-nums">
            {{ selectedDay.date }}
          </time>
          <Tag :color="ATTENDANCE_DAY_STATUS_COLOR[selectedDay.status]">
            {{ $t(`attendance.dayStatus.${selectedDay.status}`) }}
          </Tag>
          <Tag v-if="selectedDay.historicalStatus">
            {{
              $t('attendance.historicalStatus', {
                status: $t(
                  `attendance.dayStatus.${selectedDay.historicalStatus}`,
                ),
              })
            }}
          </Tag>
          <span
            v-if="selectedDay.calendarLabel"
            class="text-sm text-muted-foreground"
          >
            {{ selectedDay.calendarLabel }}
          </span>
          <span
            v-if="selectedDay.clazzName"
            class="text-sm text-muted-foreground"
          >
            {{ selectedDay.clazzName }}
          </span>
        </div>
        <dl class="space-y-1 text-sm">
          <div v-if="selectedDay.note" class="flex gap-2">
            <dt class="shrink-0 text-muted-foreground">
              {{ $t('attendance.studentMonth.note') }}
            </dt>
            <dd class="whitespace-pre-wrap break-words">
              {{ selectedDay.note }}
            </dd>
          </div>
          <div
            v-if="selectedDay.recognizedBy || selectedDay.recognizedAt"
            class="flex flex-wrap gap-x-2"
          >
            <dt class="text-muted-foreground">
              {{ $t('attendance.studentMonth.recognition') }}
            </dt>
            <dd class="flex flex-wrap gap-x-2">
              <span v-if="selectedDay.recognizedBy">{{
                selectedDay.recognizedBy
              }}</span>
              <span v-if="selectedDay.recognizedAt">{{
                selectedDay.recognizedAt
              }}</span>
            </dd>
          </div>
        </dl>
        <div v-if="selectedDay.actions?.length" class="flex flex-wrap gap-2">
          <Button
            v-for="action in selectedDay.actions"
            :key="action"
            size="small"
            @click="emit('dayAction', action, selectedDay.date)"
          >
            {{ $t(`attendance.studentMonth.action.${action}`) }}
          </Button>
        </div>
      </div>
    </template>
  </section>
</template>
