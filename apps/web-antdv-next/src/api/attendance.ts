import type {
  EffectiveLeaveQuery,
  EffectiveLeaveView,
  LeaveApplicationQuery,
  LeaveApplicationView,
  LeavePage,
  LeavePageResult,
  LeaveTypeView,
  LeaveWriteReceipt,
} from './attendance-leave-types';
import type {
  ArchiveBatchResult,
  ArchiveCommandReceipt,
  AttendanceBatchResult,
  AttendanceChangeReceipt,
  AttendanceChangeRequest,
  AttendanceDailyRoster,
  AttendanceHistoryPage,
  AttendanceStudentMonth,
  ClassMonthMatrix,
  ClassReportDetail,
  ClassReportPage,
  UnlockCommandReceipt,
  UnlockRequestPage,
  UnlockRequestStatus,
  UnlockRequestView,
} from './attendance-types';

import type { InlineRequestErrorConfig } from '#/api/request';

import { requestClient } from '#/api/request';

import {
  LEAVE_LIST_PAGE_SIZE,
  readLeavePageShell,
} from './attendance-leave-types';

export interface AttendanceAccessClazz {
  clazzId: string;
  closed: boolean;
  displayName: string;
}

export interface AttendanceAccessScope {
  campusId: string;
  clazzes: AttendanceAccessClazz[];
  scope: 'CAMPUS' | 'CLAZZ';
  today: string;
}

/** 仅查询考勤对象范围；不表示日认定、请假或归档接口已交付。 */
export function getAttendanceAccessScopeApi(
  campusId?: string,
): Promise<AttendanceAccessScope> {
  return requestClient.get<AttendanceAccessScope>(
    campusId
      ? `/attendance/access-scope?campusId=${encodeURIComponent(campusId)}`
      : '/attendance/access-scope',
  );
}

export interface AttendanceTodayOverview {
  campusId: string;
  today: string;
  scope: 'CAMPUS' | 'CLAZZ';
  calendarDay: AttendanceDailyRoster['calendarDay'];
  clazzes: {
    clazzId: string;
    displayName: string;
    studentCount: number;
    summary: AttendanceDailyRoster['summary'];
  }[];
}

export function getAttendanceTodayOverviewApi(campusId: string) {
  return requestClient.get<AttendanceTodayOverview>(
    `/attendance/today-overview?campusId=${encodeURIComponent(campusId)}`,
    {
      showErrorMessage: false,
    } as InlineRequestErrorConfig,
  );
}

export type * from './attendance-types';

export function getAttendanceDailyRosterApi(
  clazzId: string,
  campusId: string,
  date: string,
) {
  const query = new URLSearchParams({ campusId, date });
  return requestClient.get<AttendanceDailyRoster>(
    `/attendance/clazzes/${encodeURIComponent(clazzId)}/daily-roster?${query}`,
  );
}

export function getAttendanceStudentMonthApi(
  studentId: string,
  month: string,
  campusId: string,
  clazzId?: string,
  archiveVersion?: string,
) {
  const query = new URLSearchParams({ campusId });
  if (clazzId) query.set('clazzId', clazzId);
  if (archiveVersion) query.set('archiveVersion', archiveVersion);
  return requestClient.get<AttendanceStudentMonth>(
    `/attendance/students/${encodeURIComponent(studentId)}/months/${encodeURIComponent(month)}?${query}`,
  );
}

export function changeAttendanceApi(
  clazzId: string,
  date: string,
  body: AttendanceChangeRequest,
) {
  return requestClient.post<AttendanceChangeReceipt>(
    `/attendance/clazzes/${encodeURIComponent(clazzId)}/days/${encodeURIComponent(date)}/recognitions/change`,
    body,
  );
}

export function batchChangeAttendanceApi(
  clazzId: string,
  date: string,
  campusId: string,
  items: Omit<AttendanceChangeRequest, 'campusId'>[],
) {
  return requestClient.post<AttendanceBatchResult>(
    `/attendance/clazzes/${encodeURIComponent(clazzId)}/days/${encodeURIComponent(date)}/recognitions/batch-change`,
    { campusId, items },
  );
}

export function getAttendanceHistoryApi(
  studentId: string,
  params: {
    campusId: string;
    clazzId?: string;
    fromDate: string;
    page?: number;
    size?: number;
    toDate: string;
  },
) {
  const query = new URLSearchParams({
    campusId: params.campusId,
    fromDate: params.fromDate,
    toDate: params.toDate,
    page: String(params.page ?? 1),
    size: String(params.size ?? 20),
  });
  if (params.clazzId) query.set('clazzId', params.clazzId);
  return requestClient.get<AttendanceHistoryPage>(
    `/attendance/students/${encodeURIComponent(studentId)}/attendance-history?${query}`,
  );
}

// ── D3 请假（类型 / 申请 / 有效记录 / 批准 / 驳回 / 直接登记）──────────────────

function leaveQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  return search.toString();
}

function withLeaveQuery(path: string, search: string): string {
  return search ? `${path}?${search}` : path;
}

/** 请假类型（全局预设；仍需通过对象范围与 `attendance:leave:read`）。 */
export function getLeaveTypesApi(campusId: string) {
  return requestClient.get<LeaveTypeView[]>(
    withLeaveQuery('/attendance/leave-types', leaveQuery({ campusId })),
  );
}

/** 请假申请列表（服务端分页；`total` 是字符串）。 */
export async function listLeaveApplicationsApi(
  query: LeaveApplicationQuery,
): Promise<LeavePageResult<LeaveApplicationView>> {
  const shell = await requestClient.get<LeavePage<LeaveApplicationView>>(
    withLeaveQuery(
      '/attendance/leave-applications',
      leaveQuery({
        campusId: query.campusId,
        studentId: query.studentId,
        status: query.status,
        fromDate: query.fromDate,
        toDate: query.toDate,
        page: query.page ?? 1,
        size: query.size ?? LEAVE_LIST_PAGE_SIZE,
      }),
    ),
  );
  return readLeavePageShell<LeaveApplicationView>(shell, {
    page: query.page ?? 1,
    size: query.size ?? LEAVE_LIST_PAGE_SIZE,
  });
}

/** 请假申请详情（含学生对象范围复核）。 */
export function getLeaveApplicationApi(
  applicationId: string,
  campusId: string,
) {
  return requestClient.get<LeaveApplicationView>(
    withLeaveQuery(
      `/attendance/leave-applications/${encodeURIComponent(applicationId)}`,
      leaveQuery({ campusId }),
    ),
  );
}

/** 有效请假记录列表（服务端分页；`total` 是字符串）。 */
export async function listEffectiveLeavesApi(
  query: EffectiveLeaveQuery,
): Promise<LeavePageResult<EffectiveLeaveView>> {
  const shell = await requestClient.get<LeavePage<EffectiveLeaveView>>(
    withLeaveQuery(
      '/attendance/effective-leaves',
      leaveQuery({
        campusId: query.campusId,
        studentId: query.studentId,
        type: query.type,
        status: query.status,
        fromDate: query.fromDate,
        toDate: query.toDate,
        page: query.page ?? 1,
        size: query.size ?? LEAVE_LIST_PAGE_SIZE,
      }),
    ),
  );
  return readLeavePageShell<EffectiveLeaveView>(shell, {
    page: query.page ?? 1,
    size: query.size ?? LEAVE_LIST_PAGE_SIZE,
  });
}

/** 有效请假记录详情（覆盖日、同源记录、操作历史均在同一响应）。 */
export function getEffectiveLeaveApi(recordId: string, campusId: string) {
  return requestClient.get<EffectiveLeaveView>(
    withLeaveQuery(
      `/attendance/effective-leaves/${encodeURIComponent(recordId)}`,
      leaveQuery({ campusId }),
    ),
  );
}

/** 整单通过（`attendance:leave:decide`；`expectedVersion` 原样回传申请详情版本）。 */
export function approveLeaveApplicationApi(
  applicationId: string,
  body: {
    campusId: string;
    commandId: string;
    expectedVersion: string;
    reason?: null | string;
  },
) {
  return requestClient.post<LeaveWriteReceipt>(
    `/attendance/leave-applications/${encodeURIComponent(applicationId)}/approve`,
    body,
  );
}

/** 整单驳回（`attendance:leave:decide`；原因必填，后端空串回 `90001`）。 */
export function rejectLeaveApplicationApi(
  applicationId: string,
  body: {
    campusId: string;
    commandId: string;
    expectedVersion: string;
    reason: string;
  },
) {
  return requestClient.post<LeaveWriteReceipt>(
    `/attendance/leave-applications/${encodeURIComponent(applicationId)}/reject`,
    body,
  );
}

/** 直接登记有效请假（`attendance:leave:manage`；同一 `commandId` 重放返回首次回执）。 */
export function registerEffectiveLeaveApi(body: {
  campusId: string;
  commandId: string;
  fromDate: string;
  reason: string;
  studentId: string;
  toDate: string;
  type: string;
}) {
  return requestClient.post<LeaveWriteReceipt>(
    '/attendance/effective-leaves/register',
    body,
  );
}

// ── D4 学生月归档、撤销审批与班月矩阵 ──────────────────────────────────────────

export function getClassMonthMatrixApi(
  clazzId: string,
  month: string,
  campusId: string,
) {
  const query = new URLSearchParams({ campusId });
  return requestClient.get<ClassMonthMatrix>(
    `/attendance/clazzes/${encodeURIComponent(clazzId)}/months/${encodeURIComponent(month)}/matrix?${query}`,
  );
}

export function archiveStudentMonthApi(
  studentId: string,
  month: string,
  body: { campusId: string; commandId: string },
) {
  return requestClient.post<ArchiveCommandReceipt>(
    `/attendance/students/${encodeURIComponent(studentId)}/months/${encodeURIComponent(month)}/archive`,
    body,
  );
}

export function batchArchiveClassMonthApi(
  clazzId: string,
  month: string,
  body: { campusId: string; items: { commandId: string; studentId: string }[] },
) {
  return requestClient.post<ArchiveBatchResult>(
    `/attendance/clazzes/${encodeURIComponent(clazzId)}/months/${encodeURIComponent(month)}/archive-batch`,
    body,
  );
}

export function createUnlockRequestApi(
  studentId: string,
  month: string,
  body: {
    archiveVersion: string;
    campusId: string;
    commandId: string;
    reason: string;
  },
) {
  return requestClient.post<UnlockCommandReceipt>(
    `/attendance/students/${encodeURIComponent(studentId)}/months/${encodeURIComponent(month)}/unlock-requests/create`,
    body,
  );
}

export function batchCreateUnlockRequestsApi(
  clazzId: string,
  month: string,
  body: {
    campusId: string;
    items: { archiveVersion: string; commandId: string; studentId: string }[];
    reason: string;
  },
) {
  return requestClient.post<ArchiveBatchResult>(
    `/attendance/clazzes/${encodeURIComponent(clazzId)}/months/${encodeURIComponent(month)}/unlock-requests/batch-create`,
    body,
  );
}

export function listUnlockRequestsApi(params: {
  campusId: string;
  clazzId?: string;
  month?: string;
  page?: number;
  size?: number;
  status?: UnlockRequestStatus;
  studentId?: string;
}) {
  return requestClient.get<UnlockRequestPage>(
    withLeaveQuery('/attendance/unlock-requests', leaveQuery(params)),
  );
}

export function getUnlockRequestApi(requestId: string, campusId: string) {
  return requestClient.get<UnlockRequestView>(
    withLeaveQuery(
      `/attendance/unlock-requests/${encodeURIComponent(requestId)}`,
      leaveQuery({ campusId }),
    ),
  );
}

export function approveUnlockRequestApi(
  requestId: string,
  body: {
    campusId: string;
    commandId: string;
    expectedVersion: string;
    reason?: null | string;
  },
) {
  return requestClient.post<UnlockCommandReceipt>(
    `/attendance/unlock-requests/${encodeURIComponent(requestId)}/approve`,
    body,
  );
}

export function rejectUnlockRequestApi(
  requestId: string,
  body: {
    campusId: string;
    commandId: string;
    expectedVersion: string;
    reason: string;
  },
) {
  return requestClient.post<UnlockCommandReceipt>(
    `/attendance/unlock-requests/${encodeURIComponent(requestId)}/reject`,
    body,
  );
}

// ── D5 班级归档报表与可打印冻结矩阵 ──────────────────────────────────────────

export function listClassReportsApi(params: {
  campusId: string;
  clazzId?: string;
  gradeLevel?: string;
  month?: string;
  page?: number;
  size?: number;
  termId?: string;
}) {
  return requestClient.get<ClassReportPage>(
    withLeaveQuery('/attendance/class-reports', leaveQuery(params)),
  );
}

export function getClassReportApi(
  clazzId: string,
  month: string,
  campusId: string,
) {
  return requestClient.get<ClassReportDetail>(
    withLeaveQuery(
      `/attendance/clazzes/${encodeURIComponent(clazzId)}/months/${encodeURIComponent(month)}/report`,
      leaveQuery({ campusId }),
    ),
  );
}

export function generateClassReportApi(
  clazzId: string,
  month: string,
  body: {
    campusId: string;
    commandId: string;
    expectedReportVersion?: null | string;
  },
) {
  return requestClient.post<ClassReportDetail>(
    `/attendance/clazzes/${encodeURIComponent(clazzId)}/months/${encodeURIComponent(month)}/report/generate`,
    body,
  );
}
