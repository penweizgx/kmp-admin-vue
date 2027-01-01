<script setup lang="ts">
import type {
  ArchiveBatchResult,
  ClassMonthMatrix,
  ClassMonthStatus,
  ClassReportStatus,
  MatrixStudentRow,
} from '#/api/attendance-types';

import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Alert,
  Badge,
  Button,
  DatePicker,
  Drawer,
  Empty,
  Input,
  message,
  Modal,
  Spin,
  Tag,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  archiveStudentMonthApi,
  batchArchiveClassMonthApi,
  batchCreateUnlockRequestsApi,
  createUnlockRequestApi,
  getClassMonthMatrixApi,
  getClassReportApi,
} from '#/api/attendance';
import { pickApiResponse } from '#/api/types';
import { ClazzSelect } from '#/components/clazz';
import { attendanceScopeGateway } from '#/features/attendance/context/attendance-scope-gateway';
import { useAttendanceScope } from '#/features/attendance/context/useAttendanceScope';
import { useAttendanceSession } from '#/features/attendance/context/useAttendanceSession';
import ClassReportDrawer from '#/features/attendance/monthly/ClassReportDrawer.vue';
import UnlockApprovalDrawer from '#/features/attendance/monthly/UnlockApprovalDrawer.vue';
import StudentAttendancePanel from '#/features/attendance/student-month/StudentAttendancePanel.vue';
import { $t } from '#/locales';

const router = useRouter();
const session = useAttendanceSession();
const scope = useAttendanceScope(
  () => (session.canReadMonth.value ? session.context.value : undefined),
  attendanceScopeGateway,
);

const clazzId = ref<string>();
const month = ref<string>('');
const loading = ref(false);
const matrix = ref<ClassMonthMatrix | null>(null);
const selectedStudentIds = ref<string[]>([]);
const reportStatus = ref<ClassReportStatus>('PENDING_GENERATION');

const approvalOpen = ref(false);
const reportOpen = ref(false);
const snapshotStudent = ref<null | { name: string; studentId: string }>(null);

const batchResultOpen = ref(false);
const batchResult = ref<ArchiveBatchResult | null>(null);
const batchBusy = ref(false);

const unlockOpen = ref(false);
const unlockTarget = ref<MatrixStudentRow | null>(null);
const unlockReason = ref('');
const unlockSubmitting = ref(false);

const MONTH_STATUS_COLOR: Record<ClassMonthStatus, string> = {
  IN_PROGRESS: 'processing',
  NO_ATTENDANCE_DAYS: 'default',
  NOT_STARTED: 'default',
  READY_TO_ARCHIVE: 'success',
};

const REPORT_STATUS_COLOR: Record<ClassReportStatus, string> = {
  GENERATED: 'success',
  PENDING_GENERATION: 'default',
  STALE: 'warning',
};

const allowedClazzIds = computed(() =>
  scope.scopeType.value === 'CLAZZ'
    ? scope.clazzOptions.value.map((item) => item.clazzId)
    : undefined,
);

const panelContext = computed(() => {
  const ready = scope.readyScope.value;
  const today = scope.today.value;
  const identityKey = session.context.value?.identityKey;
  if (!ready || !today || !identityKey) return undefined;
  return {
    campusId: ready.campusId,
    clazzId: clazzId.value,
    identityKey,
    initialMonth: month.value,
    tenantId: ready.tenantId,
    today,
  };
});

const allSelected = computed(() => {
  const list = matrix.value?.students ?? [];
  return list.length > 0 && selectedStudentIds.value.length === list.length;
});

watch(
  () => scope.readyScope.value,
  (ready) => {
    if (!ready) {
      clazzId.value = undefined;
      matrix.value = null;
      return;
    }
    if (!month.value && scope.today.value) {
      month.value = scope.today.value.slice(0, 7);
    }
    const valid = scope.clazzOptions.value.some(
      (c) => c.clazzId === clazzId.value,
    );
    if (!valid) {
      const firstOpen = scope.clazzOptions.value.find((c) => !c.closed);
      clazzId.value = (firstOpen ?? scope.clazzOptions.value[0])?.clazzId;
    }
  },
  { immediate: true },
);

watch([clazzId, month], () => {
  selectedStudentIds.value = [];
  void loadMatrix();
});

async function loadMatrix() {
  const ready = scope.readyScope.value;
  if (!ready || !clazzId.value || !month.value) return;
  loading.value = true;
  try {
    const res = await getClassMonthMatrixApi(
      clazzId.value,
      month.value,
      ready.campusId,
    );
    matrix.value = res;
    if (session.canReadReport.value) {
      try {
        const rpt = await getClassReportApi(
          clazzId.value,
          month.value,
          ready.campusId,
        );
        reportStatus.value = rpt.status;
      } catch {
        // 忽略报表状态预拉失败，抽屉打开时可重试。
      }
    }
  } finally {
    loading.value = false;
  }
}

function toggleSelectAll() {
  if (!matrix.value) return;
  selectedStudentIds.value = allSelected.value
    ? []
    : matrix.value.students.map((s) => s.studentId);
}

function toggleStudent(id: string) {
  selectedStudentIds.value = selectedStudentIds.value.includes(id)
    ? selectedStudentIds.value.filter((i) => i !== id)
    : [...selectedStudentIds.value, id];
}

function changeMonth(_v: unknown, str: string | string[]) {
  if (typeof str === 'string' && /^\d{4}-\d{2}$/.test(str)) {
    month.value = str;
  }
}

function cellSymbol(status: string, leaveType: null | string) {
  if (status === 'PRESENT') return '✓';
  if (status === 'ON_LEAVE') {
    if (leaveType === 'SICK_LEAVE') return $t('attendance.report.symbol.sick');
    if (leaveType === 'PERSONAL_LEAVE')
      return $t('attendance.report.symbol.personal');
    if (leaveType === 'SUSPENSION')
      return $t('attendance.report.symbol.suspension');
    return $t('attendance.report.symbol.other');
  }
  if (status === 'PENDING_SIGN_IN')
    return $t('attendance.monthly.cell.pending');
  if (status === 'UNHANDLED_ABSENCE')
    return $t('attendance.monthly.cell.absence');
  if (status === 'NOT_STARTED') return '·';
  return '—';
}

function cellClass(status: string, leaveType: null | string) {
  if (status === 'PRESENT')
    return 'bg-emerald-50 text-emerald-700 font-semibold';
  if (status === 'ON_LEAVE') {
    if (leaveType === 'SICK_LEAVE')
      return 'bg-amber-50 text-amber-700 font-semibold';
    if (leaveType === 'PERSONAL_LEAVE')
      return 'bg-orange-50 text-orange-700 font-semibold';
    if (leaveType === 'SUSPENSION')
      return 'bg-violet-50 text-violet-700 font-semibold';
    return 'bg-sky-50 text-sky-700 font-semibold';
  }
  if (status === 'UNHANDLED_ABSENCE')
    return 'bg-rose-50 text-rose-700 font-semibold';
  if (status === 'PENDING_SIGN_IN') return 'bg-blue-50 text-blue-700';
  return 'text-muted-foreground';
}

function shortWeekday(date: string) {
  const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
  const keys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return $t(`attendance.report.shortWeekday.${keys[wd] ?? 'mon'}`);
}

function rowCan(row: MatrixStudentRow, action: string) {
  return row.actions.some((a) => a.action === action && a.allowed);
}

function jumpToDaily(date: string) {
  if (!clazzId.value) return;
  void router.push({
    path: '/attendance/daily',
    query: { clazzId: clazzId.value, date },
  });
}

async function archiveOne(row: MatrixStudentRow) {
  const ready = scope.readyScope.value;
  if (!ready || !month.value) return;
  try {
    const res = await archiveStudentMonthApi(row.studentId, month.value, {
      campusId: ready.campusId,
      commandId: crypto.randomUUID(),
    });
    message.success(
      $t('attendance.monthly.archiveSuccess', { v: res.archiveVersion }),
    );
    await loadMatrix();
  } catch (error) {
    const body = pickApiResponse(error);
    if (
      body?.code === 60_005 &&
      body.data &&
      typeof body.data === 'object' &&
      'dates' in body.data
    ) {
      const dates = (
        (body.data as { dates?: { date: string }[] }).dates ?? []
      ).map((d) => d.date);
      Modal.warning({
        content: $t('attendance.monthly.archiveMissingDates', {
          dates: dates.join('、'),
        }),
        title: $t('attendance.monthly.archiveBlockedTitle'),
      });
    }
  }
}

async function batchArchive(studentIds?: string[]) {
  const ready = scope.readyScope.value;
  const ids = studentIds ?? selectedStudentIds.value;
  if (!ready || !clazzId.value || !month.value || ids.length === 0) return;
  batchBusy.value = true;
  try {
    const res = await batchArchiveClassMonthApi(clazzId.value, month.value, {
      campusId: ready.campusId,
      items: ids.map((id) => ({
        commandId: crypto.randomUUID(),
        studentId: id,
      })),
    });
    batchResult.value = res;
    batchResultOpen.value = true;
    await loadMatrix();
  } finally {
    batchBusy.value = false;
  }
}

function retryFailedArchive() {
  const failedIds = (batchResult.value?.items ?? [])
    .filter((i) => i.code !== 0)
    .map((i) => i.studentId);
  if (failedIds.length > 0) {
    void batchArchive(failedIds);
  }
}

function blockedDatesOf(data: unknown): string[] {
  if (
    data &&
    typeof data === 'object' &&
    'dates' in data &&
    Array.isArray(data.dates)
  ) {
    return data.dates
      .map((item) =>
        item && typeof item === 'object' && 'date' in item
          ? String(item.date)
          : '',
      )
      .filter(Boolean);
  }
  return [];
}

function studentNameOf(studentId: string) {
  return (
    matrix.value?.students.find((s) => s.studentId === studentId)
      ?.studentName || studentId
  );
}

function openUnlockModal(row: MatrixStudentRow | null) {
  unlockTarget.value = row;
  unlockReason.value = '';
  unlockOpen.value = true;
}

async function submitUnlock() {
  const ready = scope.readyScope.value;
  if (!ready || !clazzId.value || !month.value) return;
  const reason = unlockReason.value.trim();
  if (!reason) {
    message.warning($t('attendance.unlock.reasonRequired'));
    return;
  }
  unlockSubmitting.value = true;
  try {
    if (unlockTarget.value) {
      const target = unlockTarget.value;
      if (!target.lock.archiveVersion) return;
      await createUnlockRequestApi(target.studentId, month.value, {
        archiveVersion: target.lock.archiveVersion,
        campusId: ready.campusId,
        commandId: crypto.randomUUID(),
        reason,
      });
      message.success($t('attendance.unlock.createSuccess'));
    } else {
      const targets = (matrix.value?.students ?? []).filter(
        (s) =>
          selectedStudentIds.value.includes(s.studentId) &&
          s.lock.locked &&
          s.lock.archiveVersion &&
          !s.pendingUnlock,
      );
      if (targets.length === 0) {
        message.warning($t('attendance.unlock.noEligibleSelection'));
        return;
      }
      const res = await batchCreateUnlockRequestsApi(
        clazzId.value,
        month.value,
        {
          campusId: ready.campusId,
          items: targets.map((s) => ({
            archiveVersion: s.lock.archiveVersion as string,
            commandId: crypto.randomUUID(),
            studentId: s.studentId,
          })),
          reason,
        },
      );
      batchResult.value = res;
      batchResultOpen.value = true;
    }
    unlockOpen.value = false;
    await loadMatrix();
  } finally {
    unlockSubmitting.value = false;
  }
}
</script>

<template>
  <Page
    :description="$t('attendance.monthly.description')"
    :title="$t('attendance.monthly.title')"
    auto-content-height
  >
    <div class="space-y-4">
      <Alert
        v-if="
          !session.canReadMonth.value ||
          session.denied.value ||
          scope.status.value === 'forbidden'
        "
        :title="$t('attendance.monthly.forbidden')"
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
          <Button @click="scope.reload()">
            {{ $t('attendance.dailyRoster.retry') }}
          </Button>
        </template>
      </Alert>
      <Alert
        v-else-if="!scope.readyScope.value"
        :title="$t('attendance.page.selectWorkspace')"
        show-icon
        type="info"
      />

      <template v-else>
        <!-- 顶部筛选与操作工具栏 -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3"
        >
          <div class="flex flex-wrap items-center gap-2">
            <ClazzSelect
              v-model="clazzId"
              :allow-closed="true"
              :allowed-clazz-ids="allowedClazzIds"
              :campus-id="scope.campusId.value"
              :placeholder="$t('attendance.page.pickClazz')"
              class="min-w-[180px]"
            />
            <DatePicker
              :allow-clear="false"
              :value="month ? dayjs(`${month}-01`) : undefined"
              format="YYYY-MM"
              picker="month"
              @change="changeMonth"
            />
            <Button :loading="loading" @click="loadMatrix">
              {{ $t('attendance.page.refresh') }}
            </Button>
            <Tag v-if="matrix" :color="MONTH_STATUS_COLOR[matrix.status]">
              {{ $t(`attendance.monthly.status.${matrix.status}`) }}
            </Tag>
            <span
              v-if="matrix"
              class="text-xs text-muted-foreground tabular-nums"
            >
              {{
                $t('attendance.monthly.archiveProgress', {
                  done: matrix.archivedCount,
                  total: matrix.totalStudents,
                })
              }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <Button
              v-if="session.canArchiveMonth.value"
              :disabled="selectedStudentIds.length === 0 || !matrix"
              :loading="batchBusy"
              type="primary"
              @click="batchArchive()"
            >
              {{
                $t('attendance.monthly.batchArchive', {
                  count: selectedStudentIds.length,
                })
              }}
            </Button>
            <Button
              v-if="session.canRequestUnlock.value"
              :disabled="selectedStudentIds.length === 0 || !matrix"
              @click="openUnlockModal(null)"
            >
              {{ $t('attendance.monthly.batchRequestUnlock') }}
            </Button>
            <Badge :count="matrix?.pendingUnlockCount ?? 0" :offset="[-4, 0]">
              <Button @click="approvalOpen = true">
                {{ $t('attendance.monthly.openApprovals') }}
              </Button>
            </Badge>
            <Button
              v-if="session.canReadReport.value"
              @click="reportOpen = true"
            >
              <span class="flex items-center gap-1.5">
                {{ $t('attendance.monthly.openReport') }}
                <Tag :color="REPORT_STATUS_COLOR[reportStatus]" class="!me-0">
                  {{ $t(`attendance.report.status.${reportStatus}`) }}
                </Tag>
              </span>
            </Button>
          </div>
        </div>

        <!-- 班级月度矩阵 -->
        <Spin :spinning="loading">
          <div class="rounded-lg border bg-card p-3">
            <Empty
              v-if="!loading && (!matrix || matrix.students.length === 0)"
              :description="$t('attendance.monthly.empty')"
            />
            <div v-else-if="matrix" class="overflow-x-auto">
              <table class="w-full min-w-[720px] border-collapse text-xs">
                <thead>
                  <tr class="bg-muted text-muted-foreground">
                    <th
                      class="sticky left-0 z-10 w-[36px] border bg-muted p-1.5 text-center"
                    >
                      <input
                        :checked="allSelected"
                        type="checkbox"
                        @change="toggleSelectAll"
                      />
                    </th>
                    <th
                      class="sticky left-[36px] z-10 min-w-[140px] border bg-muted px-2 py-1.5 text-left"
                    >
                      {{ $t('attendance.monthly.colStudent') }}
                    </th>
                    <th
                      v-for="date in matrix.attendanceDates"
                      :key="date"
                      class="min-w-[34px] border px-1 py-1 text-center"
                    >
                      <div class="tabular-nums font-semibold">
                        {{ date.slice(8, 10) }}
                      </div>
                      <div class="font-normal">{{ shortWeekday(date) }}</div>
                    </th>
                    <th class="min-w-[76px] border px-2 py-1.5 text-center">
                      {{ $t('attendance.monthly.colSummary') }}
                    </th>
                    <th class="min-w-[96px] border px-2 py-1.5 text-center">
                      {{ $t('attendance.monthly.colArchive') }}
                    </th>
                    <th class="min-w-[168px] border px-2 py-1.5 text-center">
                      {{ $t('attendance.monthly.colActions') }}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in matrix.students"
                    :key="row.studentId"
                    class="hover:bg-muted/30"
                  >
                    <td
                      class="sticky left-0 z-10 border bg-card p-1.5 text-center"
                    >
                      <input
                        :checked="selectedStudentIds.includes(row.studentId)"
                        type="checkbox"
                        @change="toggleStudent(row.studentId)"
                      />
                    </td>
                    <td
                      class="sticky left-[36px] z-10 border bg-card px-2 py-1.5"
                    >
                      <div class="font-medium text-foreground">
                        {{ row.studentName || row.studentId }}
                      </div>
                      <div
                        v-if="
                          row.enrollmentEvents.some((e) => !e.attendanceDay)
                        "
                        class="mt-0.5 flex flex-wrap gap-1"
                      >
                        <Tag
                          v-for="(ev, idx) in row.enrollmentEvents.filter(
                            (e) => !e.attendanceDay,
                          )"
                          :key="idx"
                          class="!me-0 !text-[11px]"
                        >
                          {{ $t(`attendance.monthly.event.${ev.type}`) }}
                          {{ ev.date.slice(5) }}
                        </Tag>
                      </div>
                    </td>
                    <td
                      v-for="cell in row.cells"
                      :key="cell.date"
                      :class="cellClass(cell.status, cell.leaveType)"
                      class="cursor-pointer border px-1 py-1 text-center"
                      @click="jumpToDaily(cell.date)"
                    >
                      <div>{{ cellSymbol(cell.status, cell.leaveType) }}</div>
                      <div
                        v-if="cell.events.length > 0"
                        class="text-[10px] leading-none text-slate-600"
                      >
                        {{
                          $t(`attendance.monthly.eventShort.${cell.events[0]}`)
                        }}
                      </div>
                    </td>
                    <td class="border px-2 py-1 text-center tabular-nums">
                      {{ row.presentDays }}/{{ row.expectedDays }}
                      <span v-if="row.leaveDays > 0" class="text-amber-700">
                        ({{ row.leaveDays }})
                      </span>
                    </td>
                    <td class="border px-2 py-1 text-center">
                      <Tag v-if="row.lock.locked" color="success" class="!me-0">
                        V{{ row.lock.archiveVersion }}
                      </Tag>
                      <Tag v-else class="!me-0">
                        {{ $t('attendance.monthly.unarchived') }}
                      </Tag>
                      <Tag
                        v-if="row.pendingUnlock"
                        color="warning"
                        class="!me-0 mt-0.5"
                      >
                        {{ $t('attendance.monthly.unlockPending') }}
                      </Tag>
                    </td>
                    <td class="border px-2 py-1 text-center">
                      <div
                        class="flex flex-wrap items-center justify-center gap-1"
                      >
                        <Button
                          v-if="rowCan(row, 'ARCHIVE')"
                          size="small"
                          type="link"
                          @click="archiveOne(row)"
                        >
                          {{ $t('attendance.monthly.archive') }}
                        </Button>
                        <Button
                          v-if="rowCan(row, 'REQUEST_UNLOCK')"
                          size="small"
                          type="link"
                          @click="openUnlockModal(row)"
                        >
                          {{ $t('attendance.monthly.requestUnlock') }}
                        </Button>
                        <Button
                          v-if="rowCan(row, 'VIEW_SNAPSHOT')"
                          size="small"
                          type="link"
                          @click="
                            snapshotStudent = {
                              studentId: row.studentId,
                              name: row.studentName || row.studentId,
                            }
                          "
                        >
                          {{ $t('attendance.monthly.viewSnapshot') }}
                        </Button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </Spin>
      </template>
    </div>

    <!-- 撤销申请弹窗（单人/批量共用原因） -->
    <Modal
      :confirm-loading="unlockSubmitting"
      :open="unlockOpen"
      :title="
        unlockTarget
          ? $t('attendance.unlock.createTitleOne', {
              name: unlockTarget.studentName || unlockTarget.studentId,
            })
          : $t('attendance.unlock.createTitleBatch', {
              count: selectedStudentIds.length,
            })
      "
      @cancel="unlockOpen = false"
      @ok="submitUnlock"
    >
      <div class="space-y-2">
        <p class="text-sm text-muted-foreground">
          {{ $t('attendance.unlock.createHint') }}
        </p>
        <Input.TextArea
          v-model:value="unlockReason"
          :maxlength="1000"
          :placeholder="$t('attendance.unlock.reasonPlaceholder')"
          :rows="3"
        />
      </div>
    </Modal>

    <!-- 批量结果弹窗 -->
    <Modal
      :footer="null"
      :open="batchResultOpen"
      :title="$t('attendance.monthly.batchResultTitle')"
      width="620px"
      @cancel="batchResultOpen = false"
    >
      <div v-if="batchResult" class="space-y-3 text-sm">
        <div class="flex items-center justify-between">
          <span>
            {{
              $t('attendance.monthly.batchResultSummary', {
                ok: batchResult.succeededCount,
                fail: batchResult.failedCount,
              })
            }}
          </span>
          <Button
            v-if="batchResult.failedCount > 0"
            size="small"
            type="primary"
            @click="retryFailedArchive"
          >
            {{ $t('attendance.dailyRoster.retryFailed') }}
          </Button>
        </div>
        <ul class="max-h-[320px] space-y-2 overflow-y-auto">
          <li
            v-for="item in batchResult.items"
            :key="item.studentId"
            class="rounded border px-3 py-2"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-medium">{{
                studentNameOf(item.studentId)
              }}</span>
              <Tag :color="item.code === 0 ? 'success' : 'error'">
                {{ item.code === 0 ? $t('attendance.monthly.ok') : item.msg }}
              </Tag>
            </div>
            <div
              v-if="item.code !== 0 && blockedDatesOf(item.data).length > 0"
              class="mt-1 flex flex-wrap gap-1.5 text-xs"
            >
              <Button
                v-for="d in blockedDatesOf(item.data)"
                :key="d"
                size="small"
                type="link"
                @click="
                  batchResultOpen = false;
                  jumpToDaily(d);
                "
              >
                {{ d }}
              </Button>
            </div>
          </li>
        </ul>
      </div>
    </Modal>

    <!-- 撤销审批抽屉 -->
    <UnlockApprovalDrawer
      v-if="scope.readyScope.value"
      v-model:open="approvalOpen"
      :campus-id="scope.readyScope.value.campusId"
      :clazz-id="clazzId"
      :month="month"
      @decided="loadMatrix"
    />

    <!-- 班级报表抽屉（含查找与打印/PNG 导出） -->
    <ClassReportDrawer
      v-if="scope.readyScope.value && clazzId && month"
      v-model:open="reportOpen"
      :campus-id="scope.readyScope.value.campusId"
      :clazz-id="clazzId"
      :month="month"
      @updated="
        (st) => {
          reportStatus = st;
        }
      "
    />

    <!-- 学生归档快照抽屉（复用 UI-03） -->
    <Drawer
      :open="Boolean(snapshotStudent)"
      :title="snapshotStudent ? `${snapshotStudent.name} · ${month}` : ''"
      width="720px"
      @close="snapshotStudent = null"
    >
      <StudentAttendancePanel
        v-if="snapshotStudent && panelContext"
        :context="panelContext"
        :student-id="snapshotStudent.studentId"
        :student-name="snapshotStudent.name"
        @changed="loadMatrix"
      />
    </Drawer>
  </Page>
</template>
