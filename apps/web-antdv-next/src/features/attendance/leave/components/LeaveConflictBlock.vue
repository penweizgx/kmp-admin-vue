<script setup lang="ts">
import type {
  AttendanceDayTarget,
  AttendanceMonthTarget,
} from '../../context/attendance-context';
import type { LeaveConflictDay } from '../../leave-conflicts/model';

import type { LeaveConflict } from '#/api/attendance-leave-types';

import { computed } from 'vue';

import { Alert } from 'antdv-next';

import { conflictReasonKey } from '#/api/attendance-leave-types';
import { $t } from '#/locales';

import AttendanceLeaveConflicts from '../../leave-conflicts/AttendanceLeaveConflicts.vue';
import { toLeaveConflictDays } from '../model';

defineOptions({ name: 'LeaveConflictBlock' });

const props = defineProps<{
  campusId: string;
  conflict?: LeaveConflict;
  names?: Readonly<Record<string, string>>;
}>();
const emit = defineEmits<{
  openArchive: [target: AttendanceMonthTarget];
  openDay: [target: AttendanceDayTarget];
}>();

const days = computed<LeaveConflictDay[]>(() =>
  props.conflict
    ? toLeaveConflictDays(props.conflict, props.names ?? {}, (code) =>
        $t(`attendance.leave.conflict.reason.${conflictReasonKey(code)}`),
      )
    : [],
);
</script>

<template>
  <section v-if="days.length" class="space-y-2" aria-live="polite">
    <Alert
      :title="$t('attendance.leave.conflict.intro')"
      show-icon
      type="warning"
    />
    <AttendanceLeaveConflicts
      :campus-id="campusId"
      :days="days"
      @open-archive="(target) => emit('openArchive', target)"
      @open-day="(target) => emit('openDay', target)"
    />
  </section>
</template>
