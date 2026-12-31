<script setup lang="ts">
import type { StudentAttendanceDayAction } from './model';

import { computed, ref } from 'vue';

import { Alert, Button, Card, Spin } from 'antdv-next';

import { $t } from '#/locales';

import { studentAttendanceGateway } from '../attendance-gateways';
import { attendanceScopeGateway } from '../context/attendance-scope-gateway';
import { useAttendanceScope } from '../context/useAttendanceScope';
import { useAttendanceSession } from '../context/useAttendanceSession';
import AttendanceHistoryDrawer from '../history/AttendanceHistoryDrawer.vue';
import AttendanceChangeModal from '../recognition/AttendanceChangeModal.vue';
import StudentMonthAttendance from './StudentMonthAttendance.vue';
import { useStudentMonthAttendance } from './useStudentMonthAttendance';

const props = withDefaults(
  defineProps<{
    context?: {
      campusId: string;
      clazzId?: string;
      identityKey: string;
      initialMonth?: string;
      tenantId: string;
      today: string;
    };
    standalone?: boolean;
    studentId: string;
    studentName?: string;
  }>(),
  { context: undefined, standalone: false, studentName: '' },
);
const emit = defineEmits<{ changed: [] }>();
const session = useAttendanceSession();
const scope = useAttendanceScope(
  () =>
    props.standalone && session.canReadStudent.value
      ? session.context.value
      : undefined,
  attendanceScopeGateway,
);
const context = computed(() => {
  if (!session.canReadStudent.value) return undefined;
  if (!props.standalone) return props.context;
  const current = scope.readyScope.value;
  const today = scope.today.value;
  const identityKey = session.context.value?.identityKey;
  return current && today && identityKey
    ? { ...current, identityKey, today }
    : undefined;
});
const query = computed(() =>
  context.value && props.studentId
    ? { ...context.value, studentId: props.studentId }
    : undefined,
);
const month = useStudentMonthAttendance(query, studentAttendanceGateway);
const key = computed(() =>
  query.value
    ? JSON.stringify([
        query.value.identityKey,
        query.value.tenantId,
        query.value.campusId,
        query.value.studentId,
        month.month.value,
      ])
    : undefined,
);
const change = ref<InstanceType<typeof AttendanceChangeModal>>();
const history = ref<InstanceType<typeof AttendanceHistoryDrawer>>();
const name = computed(
  () =>
    props.studentName ||
    (month.state.value.kind === 'ready' ? month.state.value.studentName : '') ||
    props.studentId,
);

function dayAction(action: StudentAttendanceDayAction, date: string) {
  if (month.state.value.kind !== 'ready' || !context.value) return;
  const day = month.state.value.days.find((item) => item.date === date);
  if (!day?.clazzId || !day.actions?.includes(action)) return;
  const target = {
    campusId: context.value.campusId,
    clazzId: day.clazzId,
    date,
    expectedVersion: day.recognitionVersion ?? null,
    name: name.value,
    studentId: props.studentId,
  };
  if (action === 'viewHistory') {
    history.value?.open(target);
    return;
  }
  const actions = {
    cancelCheckIn: 'CANCEL',
    checkIn: 'SIGN_IN',
    correct: 'CORRECT',
    makeUp: 'SUPPLEMENT',
  } as const;
  if (action in actions)
    change.value?.open(
      target,
      actions[action as keyof typeof actions],
      day.note,
    );
}
function saved() {
  void month.reload();
  emit('changed');
}
</script>

<template>
  <Card
    :title="standalone ? $t('attendance.studentMonth.title') : undefined"
    :bordered="standalone"
  >
    <Alert
      v-if="
        !session.canReadStudent.value ||
        session.denied.value ||
        (standalone && scope.status.value === 'forbidden')
      "
      :title="$t('attendance.studentMonth.forbidden')"
      show-icon
      type="warning"
    />
    <Spin v-else-if="standalone && scope.status.value === 'loading'" />
    <Alert
      v-else-if="standalone && scope.status.value === 'error'"
      :title="$t('attendance.page.scopeFailed')"
      show-icon
      type="error"
    >
      <template #action>
        <Button @click="scope.reload()">
          {{ $t('attendance.dailyRoster.retry') }}
        </Button>
      </template>
    </Alert>
    <StudentMonthAttendance
      v-else-if="query"
      :archive-version="month.archiveVersion.value"
      :month="month.month.value"
      :selected-date="month.selectedDate.value"
      :state="month.state.value"
      :student-name="name"
      @day-action="dayAction"
      @retry="month.reload()"
      @select-date="month.selectDate"
      @select-month="month.selectMonth"
      @select-version="month.selectVersion"
    />
    <Alert
      v-else
      :title="$t('attendance.page.selectWorkspace')"
      show-icon
      type="info"
    />
    <AttendanceChangeModal
      ref="change"
      :scope-key="key"
      @refresh="month.reload()"
      @saved="saved"
    />
    <AttendanceHistoryDrawer ref="history" :scope-key="key" />
  </Card>
</template>
