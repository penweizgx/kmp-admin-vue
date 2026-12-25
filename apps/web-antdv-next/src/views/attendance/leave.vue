<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type {
  EffectiveLeaveQuery,
  EffectiveLeaveView,
  LeaveApplicationQuery,
  LeaveApplicationStatus,
  LeaveApplicationView,
  LeaveTypeView,
  LeaveWriteReceipt,
} from '#/api/attendance-leave-types';

import type { KmpStatusTone } from '#/ui2/components';

import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useDictStore } from '#/store/dict';

import {
  Alert,
  Button,
  DateRangePicker,
  Pagination,
  Select,
  Spin,
  Table,
  TabPane,
  Tabs,
} from 'antdv-next';

import {
  getLeaveTypesApi,
  listEffectiveLeavesApi,
  listLeaveApplicationsApi,
} from '#/api/attendance';
import { LEAVE_LIST_PAGE_SIZE } from '#/api/attendance-leave-types';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { attendanceScopeGateway } from '#/features/attendance/context/attendance-scope-gateway';
import { useAttendanceScope } from '#/features/attendance/context/useAttendanceScope';
import { useAttendanceSession } from '#/features/attendance/context/useAttendanceSession';
import LeaveApplicationDetailDrawer from '#/features/attendance/leave/components/LeaveApplicationDetailDrawer.vue';
import LeaveRecordDetailDrawer from '#/features/attendance/leave/components/LeaveRecordDetailDrawer.vue';
import LeaveRegisterModal from '#/features/attendance/leave/components/LeaveRegisterModal.vue';
import {
  formatCoveredDates,
  formatLeaveRange,
  formatLeaveTime,
  studentLabel,
} from '#/features/attendance/leave/model';
import { useLeaveList } from '#/features/attendance/leave/useLeaveList';
import { useStudentDirectory } from '#/features/attendance/leave/useStudentDirectory';
import { $t } from '#/locales';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

defineOptions({ name: 'AttendanceLeavePage' });

const route = useRoute();
const router = useRouter();
const session = useAttendanceSession();
const scope = useAttendanceScope(
  () =>
    session.canReadLeave.value && session.context.value
      ? session.context.value
      : undefined,
  attendanceScopeGateway,
);

const types = ref<LeaveTypeView[]>([]);
const typesError = ref<unknown>();
const typesLoading = ref(false);
const directory = useStudentDirectory(() =>
  scope.status.value === 'ready' && scope.campusId.value
    ? { campusId: scope.campusId.value, clazzes: scope.clazzOptions.value }
    : undefined,
);

/* ── 共享筛选 ─────────────────────────────────────────────────────────── */

const tab = ref<'applications' | 'records'>('applications');
const studentId = ref<string>();
const studentKeyword = ref('');
const applicationStatus = ref<'ALL' | LeaveApplicationStatus>('PENDING_REVIEW');
const recordStatus = ref<'ACTIVE' | 'ALL' | 'ENDED' | 'VOIDED'>('ALL');
const recordType = ref<'ALL' | string>('ALL');
const dateRange = ref<[Dayjs, Dayjs] | undefined>();
const pageSize = LEAVE_LIST_PAGE_SIZE;

const studentOptions = computed(() =>
  directory.students.value.map((student) => ({
    label: `${student.name ?? $t('attendance.leave.studentFallback', { id: student.studentId })} · ${student.clazzName}`,
    value: student.studentId,
  })),
);
const filteredStudentOptions = computed(() => {
  const keyword = studentKeyword.value.trim().toLocaleLowerCase();
  const source = keyword
    ? studentOptions.value.filter(
        (option) =>
          option.label.toLocaleLowerCase().includes(keyword) ||
          option.value.includes(keyword),
      )
    : studentOptions.value;
  return source.slice(0, 50);
});
const dictStore = useDictStore();

const applicationStatusOptions = computed(() => [
  { label: $t('attendance.leave.allStatuses'), value: 'ALL' },
  ...(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const).map(
    (status) => ({
      label: dictStore.getLabel(
        'leave_application_status',
        status,
        $t(`attendance.leave.applicationStatus.${status}`),
      ),
      value: status,
    }),
  ),
]);
const recordStatusOptions = computed(() => [
  { label: $t('attendance.leave.allStatuses'), value: 'ALL' },
  ...(['ACTIVE', 'ENDED', 'SPLIT', 'VOIDED'] as const).map((status) => ({
    label: dictStore.getLabel(
      'effective_leave_status',
      status,
      $t(`attendance.leave.recordStatus.${status}`),
    ),
    value: status,
  })),
]);
const typeOptions = computed(() => [
  { label: $t('attendance.leave.allTypes'), value: 'ALL' },
  ...types.value
    .filter((item) => item.enabled)
    .map((item) => ({
      label: dictStore.getLabel('leave_type', item.code, item.displayName),
      value: item.code,
    })),
]);
const nameMap = computed(() => directory.names.value);
/** 学生 → 当前主班；覆盖日定位只带已核对过的班，日页仍会重新鉴权。 */
const clazzByStudent = computed(() =>
  Object.fromEntries(
    directory.students.value.map((student) => [
      student.studentId,
      student.clazzId,
    ]),
  ),
);
const dateFilter = computed(() =>
  dateRange.value
    ? {
        fromDate: dateRange.value[0].format('YYYY-MM-DD'),
        toDate: dateRange.value[1].format('YYYY-MM-DD'),
      }
    : {},
);

/* ── 两个列表 ─────────────────────────────────────────────────────────── */

const applicationsQuery = computed<LeaveApplicationQuery | undefined>(() => {
  const campusId = scope.campusId.value;
  if (!campusId) return undefined;
  return {
    campusId,
    ...(studentId.value ? { studentId: studentId.value } : {}),
    ...(applicationStatus.value === 'ALL'
      ? {}
      : { status: applicationStatus.value }),
    ...dateFilter.value,
  };
});
const recordsQuery = computed<EffectiveLeaveQuery | undefined>(() => {
  const campusId = scope.campusId.value;
  if (!campusId) return undefined;
  return {
    campusId,
    ...(studentId.value ? { studentId: studentId.value } : {}),
    ...(recordStatus.value === 'ALL' ? {} : { status: recordStatus.value }),
    ...(recordType.value === 'ALL' ? {} : { type: recordType.value }),
    ...dateFilter.value,
  };
});
const applications = useLeaveList<LeaveApplicationQuery, LeaveApplicationView>(
  applicationsQuery,
  (query, page) => listLeaveApplicationsApi({ ...query, page, size: pageSize }),
);
const records = useLeaveList<EffectiveLeaveQuery, EffectiveLeaveView>(
  recordsQuery,
  (query, page) => listEffectiveLeavesApi({ ...query, page, size: pageSize }),
);

/** 业务错误 → 人话；取不到 code 时用兜底标题。 */
function describeError(error: unknown) {
  const response = pickApiResponse(error);
  return resolveErrorMessage(
    response?.code,
    response?.msg,
    $t('attendance.leave.loadFailed'),
  );
}

const applicationsError = computed(() =>
  applications.error.value ? describeError(applications.error.value) : '',
);
const recordsError = computed(() =>
  records.error.value ? describeError(records.error.value) : '',
);

/* ── 类型字典（校区就绪后取一次）─────────────────────────────────────── */

watch(
  scope.campusId,
  async (campusId) => {
    types.value = [];
    typesError.value = undefined;
    if (!campusId) return;
    typesLoading.value = true;
    try {
      types.value = await getLeaveTypesApi(campusId);
    } catch (error) {
      typesError.value = error;
    } finally {
      typesLoading.value = false;
    }
  },
  { immediate: true },
);
const typesErrorMessage = computed(() =>
  typesError.value ? describeError(typesError.value) : '',
);

/* ── 详情与写操作 ─────────────────────────────────────────────────────── */

const applicationDrawer =
  ref<InstanceType<typeof LeaveApplicationDetailDrawer>>();
const recordDrawer = ref<InstanceType<typeof LeaveRecordDetailDrawer>>();
const registerModal = ref<InstanceType<typeof LeaveRegisterModal>>();

function openApplication(record: LeaveApplicationView) {
  applicationDrawer.value?.open({ applicationId: record.applicationId });
}
function openRecord(record: EffectiveLeaveView) {
  recordDrawer.value?.open({ recordId: record.recordId });
}

/** 受理或登记成功后两个列表都刷新（一个申请通过会产生一条记录）。 */
function refreshAll(_receipt?: LeaveWriteReceipt) {
  void applications.reload();
  void records.reload();
}

function changeTab(next: number | string) {
  tab.value = next === 'records' ? 'records' : 'applications';
  void router.replace({
    query: { ...route.query, tab: tab.value },
  });
}

function resetFilters() {
  studentId.value = undefined;
  studentKeyword.value = '';
  applicationStatus.value = 'PENDING_REVIEW';
  recordStatus.value = 'ALL';
  recordType.value = 'ALL';
  dateRange.value = undefined;
  applications.search();
  records.search();
}

/** 深链：`?tab=records` 直接打开记录页；其它查询值不参与定位。 */
watch(
  () => route.query.tab,
  (value) => {
    if (value === 'records' || value === 'applications') tab.value = value;
  },
  { immediate: true },
);

function applicationStatusTone(status: LeaveApplicationStatus): KmpStatusTone {
  switch (status) {
    case 'APPROVED': {
      return 'success';
    }
    case 'PENDING_REVIEW': {
      return 'info';
    }
    case 'REJECTED': {
      return 'danger';
    }
    case 'WITHDRAWN': {
      return 'neutral';
    }
  }
}

function recordStatusTone(status: EffectiveLeaveView['status']): KmpStatusTone {
  switch (status) {
    case 'ACTIVE': {
      return 'success';
    }
    case 'ENDED': {
      return 'neutral';
    }
    case 'SPLIT': {
      return 'warning';
    }
    case 'VOIDED': {
      return 'danger';
    }
  }
}

const columnsApplications = computed(() => [
  {
    dataIndex: 'studentId',
    key: 'student',
    title: $t('attendance.leave.columns.student'),
  },
  {
    dataIndex: 'fromDate',
    key: 'range',
    title: $t('attendance.leave.columns.range'),
  },
  {
    dataIndex: 'type',
    key: 'type',
    title: $t('attendance.leave.columns.type'),
    width: 100,
  },
  {
    dataIndex: 'reason',
    key: 'reason',
    title: $t('attendance.leave.columns.reason'),
  },
  {
    dataIndex: 'status',
    key: 'status',
    title: $t('attendance.leave.columns.status'),
    width: 100,
  },
  {
    dataIndex: 'decidedAt',
    key: 'decidedAt',
    title: $t('attendance.leave.columns.decidedAt'),
    width: 170,
  },
  { key: 'actions', title: $t('attendance.leave.columns.actions'), width: 100 },
]);
const columnsRecords = computed(() => [
  {
    dataIndex: 'studentId',
    key: 'student',
    title: $t('attendance.leave.columns.student'),
  },
  {
    dataIndex: 'fromDate',
    key: 'range',
    title: $t('attendance.leave.columns.range'),
  },
  {
    dataIndex: 'type',
    key: 'type',
    title: $t('attendance.leave.columns.type'),
    width: 100,
  },
  {
    dataIndex: 'status',
    key: 'status',
    title: $t('attendance.leave.columns.status'),
    width: 100,
  },
  {
    dataIndex: 'sourceType',
    key: 'source',
    title: $t('attendance.leave.columns.source'),
    width: 110,
  },
  {
    dataIndex: 'coveredDates',
    key: 'coveredDates',
    title: $t('attendance.leave.columns.coveredDates'),
  },
  { key: 'actions', title: $t('attendance.leave.columns.actions'), width: 100 },
]);
</script>

<template>
  <div class="kmp-attendance-leave p-5">
    <KmpPageHeader :title="$t('attendance.leave.title')">
      <template #actions>
        <Button
          v-if="
            session.canReadLeave.value &&
            !session.denied.value &&
            scope.status.value === 'ready'
          "
          :disabled="
            !session.canManageLeave.value ||
            directory.students.value.length === 0
          "
          type="primary"
          @click="registerModal?.open()"
        >
          {{ $t('attendance.leave.register.open') }}
        </Button>
      </template>
    </KmpPageHeader>

    <div class="space-y-4">
      <Alert
        v-if="!session.canReadLeave.value || scope.status.value === 'forbidden'"
        :title="$t('attendance.leave.forbidden')"
        show-icon
        type="warning"
      />
      <Alert
        v-else-if="session.denied.value"
        :title="$t('attendance.page.forbidden')"
        show-icon
        type="warning"
      />
      <Spin v-else-if="scope.status.value === 'loading'" />
      <Alert
        v-else-if="scope.status.value === 'error'"
        :title="$t('attendance.leave.scopeFailed')"
        show-icon
        type="error"
      >
        <template #action>
          <Button size="small" @click="scope.reload()">
            {{ $t('attendance.leave.reload') }}
          </Button>
        </template>
      </Alert>
      <Alert
        v-else-if="scope.status.value === 'unresolved'"
        :title="$t('attendance.leave.selectWorkspace')"
        show-icon
        type="info"
      />
      <template v-else>
        <Alert
          v-if="typesErrorMessage"
          :title="typesErrorMessage"
          show-icon
          type="error"
        />
        <Alert
          v-if="directory.failed.value"
          :title="$t('attendance.leave.rosterFailed')"
          show-icon
          type="warning"
        />

        <Tabs :active-key="tab" @update:active-key="changeTab">
          <template #renderTabBar="{ props: barProps, TabNavListComponent }">
            <component :is="TabNavListComponent" v-bind="barProps" />
            <div
              class="kmp-toolbar mb-3 flex flex-wrap items-center gap-2.5"
              data-testid="kmp-attendance-leave-filter-bar"
            >
              <Select
                v-model:value="studentId"
                :filter-option="false"
                :options="filteredStudentOptions"
                :placeholder="$t('attendance.leave.filterStudent')"
                :not-found-content="directory.loading.value ? '…' : undefined"
                allow-clear
                class="w-full sm:w-72"
                show-search
                @search="(value: string) => (studentKeyword = value)"
              />
              <Select
                v-if="tab === 'applications'"
                v-model:value="applicationStatus"
                :options="applicationStatusOptions"
                class="w-full sm:w-40"
              />
              <template v-else>
                <Select
                  v-model:value="recordStatus"
                  :options="recordStatusOptions"
                  class="w-full sm:w-40"
                />
                <Select
                  v-model:value="recordType"
                  :options="typeOptions"
                  class="w-full sm:w-36"
                />
              </template>
              <DateRangePicker
                v-model:value="dateRange"
                class="w-full sm:w-auto"
                format="YYYY-MM-DD"
                :placeholder="[
                  $t('attendance.leave.startDate'),
                  $t('attendance.leave.endDate'),
                ]"
              />
              <Button @click="resetFilters">
                {{ $t('attendance.leave.reset') }}
              </Button>
              <Button
                :disabled="
                  tab === 'applications'
                    ? applications.status.value === 'loading'
                    : records.status.value === 'loading'
                "
                @click="
                  tab === 'applications'
                    ? applications.reload()
                    : records.reload()
                "
              >
                {{ $t('attendance.leave.reload') }}
              </Button>
            </div>
          </template>
          <TabPane
            key="applications"
            :tab="$t('attendance.leave.tabs.applications')"
          >
            <Alert
              v-if="applicationsError"
              :title="applicationsError"
              class="mb-3"
              show-icon
              type="error"
            >
              <template #action>
                <Button size="small" @click="applications.reload()">
                  {{ $t('attendance.leave.reload') }}
                </Button>
              </template>
            </Alert>
            <Spin :spinning="applications.status.value === 'loading'">
              <Table
                class="kmp-table"
                :columns="columnsApplications"
                :data-source="applications.data.value?.items ?? []"
                :locale="{ emptyText: $t('attendance.leave.empty') }"
                :pagination="false"
                :row-key="(row: LeaveApplicationView) => row.applicationId"
                :scroll="{ x: 900 }"
                size="small"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'student'">
                    <div class="font-medium leading-tight">
                      {{ studentLabel(record.studentId, nameMap) }}
                    </div>
                  </template>
                  <template v-else-if="column.key === 'range'">
                    <span class="kmp-tabular">
                      {{ formatLeaveRange(record.fromDate, record.toDate) }}
                    </span>
                  </template>
                  <template v-else-if="column.key === 'type'">
                    {{
                      types.find((item) => item.code === record.type)
                        ?.displayName ?? record.type
                    }}
                  </template>
                  <template v-else-if="column.key === 'reason'">
                    <span class="line-clamp-2 whitespace-pre-wrap">
                      {{ record.reason }}
                    </span>
                  </template>
                  <template v-else-if="column.key === 'status'">
                    <KmpStatusPill
                      :label="
                        $t(
                          `attendance.leave.applicationStatus.${record.status}`,
                        )
                      "
                      :tone="applicationStatusTone(record.status)"
                    />
                  </template>
                  <template v-else-if="column.key === 'decidedAt'">
                    <span class="kmp-tabular text-muted-foreground">
                      {{ formatLeaveTime(record.decidedAt) }}
                    </span>
                  </template>
                  <template v-else-if="column.key === 'actions'">
                    <Button
                      class="px-0!"
                      size="small"
                      type="link"
                      @click="openApplication(record)"
                    >
                      {{ $t('attendance.leave.detail.application') }}
                    </Button>
                  </template>
                </template>
              </Table>
              <div class="mt-3 flex justify-end">
                <Pagination
                  v-if="(applications.data.value?.totalPages ?? 0) > 0"
                  :current="applications.page.value"
                  :page-size="pageSize"
                  :show-size-changer="false"
                  :total="applications.data.value?.totalNumber ?? 0"
                  @change="applications.changePage"
                />
              </div>
            </Spin>
          </TabPane>
          <TabPane key="records" :tab="$t('attendance.leave.tabs.records')">
            <Alert
              v-if="recordsError"
              :title="recordsError"
              class="mb-3"
              show-icon
              type="error"
            >
              <template #action>
                <Button size="small" @click="records.reload()">
                  {{ $t('attendance.leave.reload') }}
                </Button>
              </template>
            </Alert>
            <Spin :spinning="records.status.value === 'loading'">
              <Table
                class="kmp-table"
                :columns="columnsRecords"
                :data-source="records.data.value?.items ?? []"
                :locale="{ emptyText: $t('attendance.leave.empty') }"
                :pagination="false"
                :row-key="(row: EffectiveLeaveView) => row.recordId"
                :scroll="{ x: 960 }"
                size="small"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'student'">
                    <div class="font-medium leading-tight">
                      {{ studentLabel(record.studentId, nameMap) }}
                    </div>
                  </template>
                  <template v-else-if="column.key === 'range'">
                    <span class="kmp-tabular">
                      {{ formatLeaveRange(record.fromDate, record.toDate) }}
                    </span>
                  </template>
                  <template v-else-if="column.key === 'type'">
                    {{
                      types.find((item) => item.code === record.type)
                        ?.displayName ?? record.type
                    }}
                  </template>
                  <template v-else-if="column.key === 'status'">
                    <KmpStatusPill
                      :label="
                        $t(`attendance.leave.recordStatus.${record.status}`)
                      "
                      :tone="recordStatusTone(record.status)"
                    />
                  </template>
                  <template v-else-if="column.key === 'source'">
                    {{ $t(`attendance.leave.source.${record.sourceType}`) }}
                  </template>
                  <template v-else-if="column.key === 'coveredDates'">
                    <span class="kmp-tabular">
                      {{ formatCoveredDates(record.coveredDates) }}
                    </span>
                  </template>
                  <template v-else-if="column.key === 'actions'">
                    <Button
                      class="px-0!"
                      size="small"
                      type="link"
                      @click="openRecord(record)"
                    >
                      {{ $t('attendance.leave.detail.record') }}
                    </Button>
                  </template>
                </template>
              </Table>
              <div class="mt-3 flex justify-end">
                <Pagination
                  v-if="(records.data.value?.totalPages ?? 0) > 0"
                  :current="records.page.value"
                  :page-size="pageSize"
                  :show-size-changer="false"
                  :total="records.data.value?.totalNumber ?? 0"
                  @change="records.changePage"
                />
              </div>
            </Spin>
          </TabPane>
        </Tabs>
      </template>

      <LeaveApplicationDetailDrawer
        ref="applicationDrawer"
        :campus-id="scope.campusId.value"
        :can-decide="session.canDecideLeave.value"
        :names="nameMap"
        :types="types"
        @decided="refreshAll"
      />
      <LeaveRecordDetailDrawer
        ref="recordDrawer"
        :campus-id="scope.campusId.value"
        :clazz-by-student="clazzByStudent"
        :names="nameMap"
        :types="types"
      />
      <LeaveRegisterModal
        ref="registerModal"
        :campus-id="scope.campusId.value"
        :names="nameMap"
        :students="directory.students.value"
        :types="types"
        @saved="refreshAll"
      />
    </div>
  </div>
</template>

<style scoped>
.kmp-toolbar {
  padding: 10px 12px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
}
</style>
