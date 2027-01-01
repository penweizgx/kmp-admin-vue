<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { AttendanceDayTarget } from '#/features/attendance/context/attendance-context';
import type { DailyRosterAction } from '#/features/attendance/daily-roster/model';
import type { AttendanceDayStatus } from '#/features/attendance/day-status';

import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Select,
  Spin,
} from 'antdv-next';
import dayjs from 'dayjs';

import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { ClazzSelect } from '#/components/clazz';
import { dailyAttendanceGateway } from '#/features/attendance/attendance-gateways';
import { attendanceScopeGateway } from '#/features/attendance/context/attendance-scope-gateway';
import { useAttendanceScope } from '#/features/attendance/context/useAttendanceScope';
import { useAttendanceSession } from '#/features/attendance/context/useAttendanceSession';
import DailyAttendanceRoster from '#/features/attendance/daily-roster/DailyAttendanceRoster.vue';
import { useDailyAttendanceRoster } from '#/features/attendance/daily-roster/useDailyAttendanceRoster';
import AttendanceHistoryDrawer from '#/features/attendance/history/AttendanceHistoryDrawer.vue';
import AttendanceChangeModal from '#/features/attendance/recognition/AttendanceChangeModal.vue';
import StudentAttendancePanel from '#/features/attendance/student-month/StudentAttendancePanel.vue';
import { $t } from '#/locales';
import { KmpPageHeader } from '#/ui2/components';

defineOptions({ name: 'AttendanceDailyPage' });
const route = useRoute();
const session = useAttendanceSession();
const scope = useAttendanceScope(
  () => (session.canReadDaily.value ? session.context.value : undefined),
  attendanceScopeGateway,
);
const daily = useDailyAttendanceRoster(
  scope.dailyQuery,
  dailyAttendanceGateway,
);
const nameFilter = ref('');
const statusFilter = ref<'all' | AttendanceDayStatus>('all');
const locationError = ref(false);
const action = ref<InstanceType<typeof AttendanceChangeModal>>();
const history = ref<InstanceType<typeof AttendanceHistoryDrawer>>();
const [StudentDrawer, drawerApi] = useVbenDrawer({
  footer: false,
  onOpenChange: (open) => {
    if (!open) scope.closeStudent();
  },
});
const allowedClazzIds = computed(() =>
  scope.scopeType.value === 'CLAZZ'
    ? scope.clazzOptions.value.map((item) => item.clazzId)
    : undefined,
);
const clazzOptions = computed(() => scope.clazzOptions.value);
const statuses: AttendanceDayStatus[] = [
  'pending',
  'present',
  'leave',
  'unprocessedAbsence',
  'nonAttendance',
  'notStarted',
  'notEnrolled',
];
const statusOptions = computed(() => [
  { label: $t('attendance.page.allStatuses'), value: 'all' },
  ...statuses.map((status) => ({
    label: $t(`attendance.dayStatus.${status}`),
    value: status,
  })),
]);
const rows = computed(
  () =>
    daily.data.value?.rows.filter(
      (row) =>
        row.name
          .toLocaleLowerCase()
          .includes(nameFilter.value.trim().toLocaleLowerCase()) &&
        (statusFilter.value === 'all' || row.status === statusFilter.value),
    ) ?? [],
);
watch([nameFilter, statusFilter], () => daily.selectStudents([]), {
  flush: 'sync',
});
function quickFilter(status: 'all' | 'pending' | 'unprocessedAbsence') {
  nameFilter.value = '';
  statusFilter.value = status;
}
const dateValue = computed(() =>
  scope.date.value ? dayjs(scope.date.value) : undefined,
);
const scopeKey = computed(() =>
  scope.dailyQuery.value && session.context.value
    ? JSON.stringify([
        session.context.value.identityKey,
        scope.dailyQuery.value,
      ])
    : undefined,
);
const student = computed(() =>
  daily.data.value?.rows.find((row) => row.studentId === scope.studentId.value),
);
/** 名册加载失败时把具体业务码翻成人话；取不到 code 时交给组件的兜底标题。 */
const rosterError = computed(() => {
  const response = pickApiResponse(daily.error.value);
  return daily.error.value
    ? resolveErrorMessage(
        response?.code,
        response?.msg,
        $t('attendance.dailyRoster.loadError'),
      )
    : undefined;
});
const studentContext = computed(() =>
  scope.studentContext.value && session.context.value
    ? {
        ...scope.studentContext.value,
        identityKey: session.context.value.identityKey,
      }
    : undefined,
);

watch(
  () => [scope.status.value, route.query] as const,
  () => {
    if (route.name !== 'AttendanceDaily') return;
    if (scope.status.value !== 'ready' || !scope.campusId.value) return;
    locationError.value = false;
    if (
      route.query.clazzId !== undefined ||
      route.query.date !== undefined ||
      route.query.campusId !== undefined
    ) {
      if (
        route.query.status === 'pending' &&
        route.query.date !== scope.today.value
      ) {
        locationError.value = true;
        scope.selectClazz(undefined);
        return;
      }
      locationError.value = !scope.selectLocation(route.query);
      if (!locationError.value)
        statusFilter.value =
          route.query.status === 'pending' ? 'pending' : 'all';
    } else if (scope.clazzOptions.value.length > 0 && !scope.clazzId.value) {
      const firstOpen = scope.clazzOptions.value.find((item) => !item.closed);
      scope.selectClazz((firstOpen ?? scope.clazzOptions.value[0])?.clazzId);
    }
  },
  { immediate: true },
);
watch(
  scopeKey,
  () => {
    nameFilter.value = '';
    statusFilter.value = 'all';
    void drawerApi.close();
  },
  { flush: 'sync' },
);
watch(scope.studentId, (value) => {
  if (!value) void drawerApi.close();
});
function changeDate(value: Dayjs | Dayjs[] | null) {
  scope.selectDate(
    Array.isArray(value) ? '' : (value?.format('YYYY-MM-DD') ?? ''),
  );
}
function openBlockedDate(target: AttendanceDayTarget) {
  if (
    target.campusId !== scope.campusId.value ||
    !scope.clazzOptions.value.some((clazz) => clazz.clazzId === target.clazzId)
  )
    return;
  scope.selectClazz(target.clazzId);
  scope.selectDate(target.date);
}
function rowAction(next: DailyRosterAction, studentId: string) {
  const query = scope.dailyQuery.value;
  const row = daily.data.value?.rows.find(
    (item) => item.studentId === studentId,
  );
  if (
    !query ||
    !row?.actions.some(
      (capability) => capability.action === next && capability.allowed,
    )
  )
    return;
  const target = {
    ...query,
    expectedVersion: row.recognitionVersion ?? null,
    name: row.name,
    studentId,
  };
  if (next === 'viewMonth') {
    scope.openStudent(studentId);
    drawerApi.open();
    return;
  }
  if (next === 'viewHistory') {
    history.value?.open(target);
    return;
  }
  const actions = {
    cancelCheckIn: 'CANCEL',
    checkIn: 'SIGN_IN',
    correct: 'CORRECT',
    makeUp: 'SUPPLEMENT',
  } as const;
  if (next in actions)
    action.value?.open(target, actions[next as keyof typeof actions], row.note);
}
</script>

<template>
  <div class="kmp-attendance-daily p-5">
    <KmpPageHeader :title="$t('attendance.page.title')">
      <template #actions>
        <Button
          v-if="
            !session.denied.value &&
            session.canReadDaily.value &&
            scope.status.value === 'ready'
          "
          :disabled="
            daily.submitting.value ||
            !scope.dailyQuery.value ||
            daily.status.value === 'loading'
          "
          @click="daily.reload()"
        >
          {{ $t('attendance.page.refresh') }}
        </Button>
      </template>
    </KmpPageHeader>

    <div class="space-y-4">
      <Alert
        v-if="
          session.denied.value ||
          !session.canReadDaily.value ||
          scope.status.value === 'forbidden'
        "
        :title="$t('attendance.page.forbidden')"
        show-icon
        type="warning"
      />
      <Spin v-else-if="scope.status.value === 'loading'" />
      <Alert
        v-else-if="scope.status.value === 'error'"
        :title="$t('attendance.page.scopeFailed')"
        show-icon
        type="error"
      >
        <template #action>
          <Button size="small" @click="scope.reload()">
            {{ $t('attendance.dailyRoster.retry') }}
          </Button>
        </template>
      </Alert>
      <Alert
        v-else-if="scope.status.value === 'unresolved'"
        :title="$t('attendance.page.selectWorkspace')"
        show-icon
        type="info"
      />
      <template v-else>
        <Alert
          v-if="locationError"
          :title="$t('attendance.page.invalidLocation')"
          show-icon
          type="warning"
        />
        <div
          class="kmp-toolbar grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:flex-wrap sm:gap-2.5"
          data-testid="kmp-attendance-daily-filter-bar"
        >
          <ClazzSelect
            :allow-closed="true"
            :allowed-clazz-ids="allowedClazzIds"
            :campus-id="scope.campusId.value"
            :model-value="scope.clazzId.value"
            :placeholder="$t('attendance.page.pickClazz')"
            class="col-span-2 w-full sm:w-64"
            allow-clear
            @change="(value) => scope.selectClazz(value)"
          />
          <DatePicker
            :value="dateValue"
            :allow-clear="false"
            class="w-full sm:w-auto"
            :aria-label="$t('attendance.page.pickDate')"
            @change="changeDate"
          />
          <div
            v-if="scope.dailyQuery.value"
            class="col-span-2 grid grid-cols-2 items-center gap-2 sm:ms-auto sm:flex sm:gap-2.5"
          >
            <Input
              :disabled="daily.submitting.value"
              v-model:value="nameFilter"
              :placeholder="$t('attendance.page.searchStudent')"
              class="w-full sm:w-52"
              allow-clear
            />
            <Select
              :disabled="daily.submitting.value"
              v-model:value="statusFilter"
              :options="statusOptions"
              class="w-full sm:w-44"
            />
          </div>
        </div>
        <Empty
          v-if="!clazzOptions.length"
          :description="$t('attendance.page.noClazz')"
        />
        <Alert
          v-else-if="!scope.dailyQuery.value"
          :title="$t('attendance.page.pickClazz')"
          show-icon
          type="info"
        />
        <template v-else>
          <Alert
            v-if="daily.submissionError.value"
            :title="$t('attendance.page.batchFailed')"
            show-icon
            type="error"
          />
          <DailyAttendanceRoster
            :attendance-day="daily.data.value?.attendanceDay"
            :batch-result="daily.batchResult.value"
            :calendar-label="daily.data.value?.calendarLabel"
            :date="scope.dailyQuery.value.date"
            :error-message="rosterError"
            :rows="rows"
            :filter="statusFilter"
            :searched="Boolean(nameFilter.trim())"
            :unresolved-ids="daily.unresolvedIds.value"
            @filter="quickFilter"
            :selected-student-ids="daily.selectedStudentIds.value"
            :status="
              daily.status.value === 'idle' ? 'loading' : daily.status.value
            "
            :submitting="daily.submitting.value"
            :summary="daily.data.value?.summary"
            @open-blocked-date="openBlockedDate"
            @batch-check-in="daily.checkIn"
            @retry="daily.reload()"
            @retry-batch="daily.checkIn($event, true)"
            @row-action="rowAction"
            @selection-change="daily.selectStudents"
          />
        </template>
      </template>
      <AttendanceChangeModal
        ref="action"
        :scope-key="scopeKey"
        @refresh="daily.reload()"
        @saved="daily.reload()"
      />
      <AttendanceHistoryDrawer ref="history" :scope-key="scopeKey" />
      <StudentDrawer
        :title="$t('attendance.studentMonth.title')"
        class="w-full sm:w-[54rem]"
      >
        <StudentAttendancePanel
          v-if="scope.studentId.value && studentContext"
          :context="studentContext"
          :student-id="scope.studentId.value"
          :student-name="student?.name"
          @changed="daily.reload()"
        />
      </StudentDrawer>
    </div>
  </div>
</template>

<style scoped>
.kmp-toolbar {
  padding: 10px 12px;
  background: var(--kmp-bg-canvas);
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
}
</style>
