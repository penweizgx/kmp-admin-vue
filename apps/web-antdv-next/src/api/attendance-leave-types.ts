/**
 * D3 请假（leave）HTTP 契约的 DTO 与纯逻辑。
 *
 * 契约依据：后端 `LeaveController.kt` + `LeaveQueryService.kt` + `LeaveWrite.kt`，
 * 草案见 `kmp3/docs/ddd-modeling-v4/attendance/d3-api-draft.md`（首批已冻结交付）。
 *
 * ⚠️ **`Long` 一律是字符串**：平台给 `Long` 挂了 `ToStringSerializer`，`applicationId` /
 * `recordId` / `studentId` / `campusId` / `version` / `total` 在报文里都是 `"1900000000000900001"`
 * 这样的字符串。**禁止 `Number()` / `parseInt`**；id 进 URL 一律 `encodeURIComponent`。
 * `total` 只在分页控件换算成数字（`totalNumber`），不参与业务运算。
 *
 * ⚠️ **本模块不引 `#/` 别名**：请假审计、审批和页面共用的纯判定都放这里，
 * 根 `vitest.config.ts` 没有 `#/` 映射，引了用例就跑不起来（见 `docs/CONTRIBUTING.md`）。
 */
import { ErrorCode, pickApiResponse } from './types';

// ── 枚举 ────────────────────────────────────────────────────────────────────

/** 预设请假类型（后端 `LeaveType` 固定集合；`SUSPENSION` = 休学）。 */
export type LeaveTypeCode = 'PERSONAL_LEAVE' | 'SICK_LEAVE' | 'SUSPENSION';

/** 申请状态；`WITHDRAWN` 属 P1 家长入口，本批前端只展示不产生。 */
export type LeaveApplicationStatus =
  | 'APPROVED'
  | 'PENDING_REVIEW'
  | 'REJECTED'
  | 'WITHDRAWN';

/** 有效记录状态；`SPLIT` 表示已被拆分出子记录（父事实保留）。 */
export type EffectiveLeaveStatus = 'ACTIVE' | 'ENDED' | 'SPLIT' | 'VOIDED';

/** 记录来源：审批产生 vs 后台直接登记。 */
export type LeaveSourceType = 'APPLICATION' | 'DIRECT';

/** 申请受理动作（整单通过 / 整单驳回）。 */
export type LeaveDecisionAction = 'approve' | 'reject';

// ── DTO ────────────────────────────────────────────────────────────────────

export interface LeaveTypeView {
  code: LeaveTypeCode | string;
  displayName: string;
  enabled: boolean;
  isSuspension: boolean;
}

export interface LeaveApplicationView {
  applicationId: string;
  campusId: string;
  studentId: string;
  fromDate: string;
  toDate: string;
  type: LeaveTypeCode | string;
  reason: string;
  status: LeaveApplicationStatus;
  decidedAt: null | string;
  decidedBy: null | string;
  decisionReason: null | string;
  version: string;
}

export interface EffectiveLeaveView {
  recordId: string;
  campusId: string;
  studentId: string;
  type: LeaveTypeCode | string;
  status: EffectiveLeaveStatus;
  fromDate: string;
  toDate: string;
  sourceType: LeaveSourceType;
  sourceApplicationId: null | string;
  parentRecordId: null | string;
  coveredDates: string[];
  endedOn: null | string;
  version: string;
}

/** 服务端分页外壳（`total` 来自 `Long` ⇒ 报文里是字符串）。 */
export interface LeavePage<T> {
  items: T[];
  page: number;
  size: number;
  total: string;
  totalPages: number;
}

/** 页面消费的归一页：`totalNumber` 只给分页控件与"共 N 条"文案，不参与业务运算。 */
export interface LeavePageResult<T> {
  items: T[];
  page: number;
  size: number;
  total: string;
  totalNumber: number;
  totalPages: number;
}

/** 审批写入回执（通过带回 `recordId` 与覆盖日；驳回只回申请）。 */
export interface LeaveWriteReceipt {
  applicationId: null | string;
  recordId: null | string;
  childRecordId?: null | string;
  status: string;
  version: string;
  coveredDates: string[];
  clearedDates?: string[];
  keptDates?: string[];
}

/** 冲突定位：`60004` 时后端在 `data` 里一次给出全部可定位日期（整单无部分生效）。 */
export interface AttendanceFailureDetailData {
  campusId: string;
  clazzId: null | string;
  studentId: null | string;
  dates: { date: string; reasonCode: string }[];
  months: string[];
  currentVersion?: null | string;
  reasonCode: string;
}

// ── 列表查询与归一 ──────────────────────────────────────────────────────────

export interface LeaveApplicationQuery {
  campusId: string;
  studentId?: string;
  status?: LeaveApplicationStatus;
  fromDate?: string;
  toDate?: string;
  page?: number;
  size?: number;
}

export interface EffectiveLeaveQuery {
  campusId: string;
  studentId?: string;
  type?: string;
  status?: EffectiveLeaveStatus;
  fromDate?: string;
  toDate?: string;
  page?: number;
  size?: number;
}

/** 请假列表默认页大小（后端缺省 `size=20`，上限 200）。 */
export const LEAVE_LIST_PAGE_SIZE = 20;
/** 后端 `size ∈ 1..200`，越界回 `400 + 90001`。 */
export const LEAVE_PAGE_SIZE_MAX = 200;

function normalizePage(page: null | number | undefined): number {
  if (page === null || page === undefined || !Number.isFinite(page)) return 1;
  return Math.max(1, Math.trunc(page));
}

function normalizeSize(size: null | number | undefined): number {
  if (size === null || size === undefined || !Number.isFinite(size)) {
    return LEAVE_LIST_PAGE_SIZE;
  }
  return Math.min(LEAVE_PAGE_SIZE_MAX, Math.max(1, Math.trunc(size)));
}

/**
 * 把服务端分页外壳归一成页面可用的结果。
 *
 * `total` 原样保留成字符串（`Long` 纪律），另给 `totalNumber` 只供分页控件与计数文案。
 * 脏值（`items` 不是数组、`totalPages` 非法）一律回落，不把上游异常画成"第 NaN 页"。
 */
export function readLeavePageShell<T>(
  shell: unknown,
  fallback: { page?: number; size?: number } = {},
): LeavePageResult<T> {
  const page = normalizePage(fallback.page);
  const size = normalizeSize(fallback.size);
  if (!shell || typeof shell !== 'object') {
    return { items: [], page, size, total: '0', totalNumber: 0, totalPages: 0 };
  }
  const raw = shell as Record<string, unknown>;
  const items = Array.isArray(raw.items) ? (raw.items as T[]) : [];
  let total = String(items.length);
  if (typeof raw.total === 'string') {
    total = raw.total;
  } else if (typeof raw.total === 'number' && Number.isFinite(raw.total)) {
    total = String(raw.total);
  }
  const totalNumber = Number(total);
  const safeTotal =
    Number.isFinite(totalNumber) && totalNumber >= 0 ? totalNumber : 0;
  let totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / size);
  if (
    typeof raw.totalPages === 'number' &&
    Number.isFinite(raw.totalPages) &&
    raw.totalPages >= 0
  ) {
    totalPages = Math.trunc(raw.totalPages);
  }
  return {
    items,
    page:
      typeof raw.page === 'number' && Number.isFinite(raw.page) && raw.page >= 1
        ? Math.trunc(raw.page)
        : page,
    size:
      typeof raw.size === 'number' && Number.isFinite(raw.size) && raw.size > 0
        ? Math.trunc(raw.size)
        : size,
    total,
    totalNumber: safeTotal,
    totalPages,
  };
}

// ── 冲突解析 ────────────────────────────────────────────────────────────────

/**
 * `60004`（日事实冲突）或 `60003`（归档锁）里的冲突明细。
 *
 * 只采信学生/校区与本次目标一致的载荷；`dates` 与 `months` 各自去重排序并截断，
 * 避免异常响应撑爆页面。整单无部分生效——这里列出的是"哪些日期挡住了整张单"。
 */
export interface LeaveConflict {
  campusId: string;
  clazzId?: string;
  dates: string[];
  months: string[];
  reasonCode: string;
  studentId?: string;
}

const MAX_CONFLICT_DATES = 62;
const MAX_CONFLICT_MONTHS = 24;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const ISO_MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;

function isoDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  ) {
    return value;
  }
}

function isoMonth(value: unknown): string | undefined {
  if (typeof value !== 'string' || !ISO_MONTH.test(value)) return;
  if (value.startsWith('0000')) return;
  return value;
}

function uniqueSorted(values: readonly string[], limit: number): string[] {
  return [...new Set(values)].toSorted().slice(0, limit);
}

/**
 * 从失败响应中读冲突明细；形状不符或与学生/校区对不上返回 undefined，
 * 调用方回落到普通业务错误提示（不拿可疑载荷做定位）。
 */
export function parseLeaveConflict(
  error: unknown,
  expect: { campusId?: string; studentId?: string } = {},
): LeaveConflict | undefined {
  const response = pickApiResponse(error);
  if (!response) return;
  const code = response.code;
  if (
    code !== ErrorCode.ATTENDANCE_FACT_CONFLICT &&
    code !== ErrorCode.ATTENDANCE_MONTH_LOCKED &&
    code !== ErrorCode.ATTENDANCE_DAY_NOT_ELIGIBLE
  ) {
    return;
  }
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const detail = data as Record<string, unknown>;
  const campusId = typeof detail.campusId === 'string' ? detail.campusId : '';
  if (!campusId) return;
  if (expect.campusId && campusId !== expect.campusId) return;
  const studentId =
    typeof detail.studentId === 'string' ? detail.studentId : undefined;
  if (expect.studentId && studentId && studentId !== expect.studentId) return;
  const dates = uniqueSorted(
    Array.isArray(detail.dates)
      ? detail.dates.flatMap((item) => {
          if (!item || typeof item !== 'object') return [];
          const date = isoDate((item as Record<string, unknown>).date);
          return date ? [date] : [];
        })
      : [],
    MAX_CONFLICT_DATES,
  );
  const months = uniqueSorted(
    Array.isArray(detail.months)
      ? detail.months
          .map((item) => isoMonth(item))
          .filter((item): item is string => item !== undefined)
      : [],
    MAX_CONFLICT_MONTHS,
  );
  if (dates.length === 0 && months.length === 0) return;
  return {
    campusId,
    ...(typeof detail.clazzId === 'string' ? { clazzId: detail.clazzId } : {}),
    dates,
    months,
    reasonCode:
      typeof detail.reasonCode === 'string' ? detail.reasonCode : 'UNKNOWN',
    ...(studentId ? { studentId } : {}),
  };
}

// ── 状态 / 类型展示 ─────────────────────────────────────────────────────────

/** 冲突原因码 → 前端文案键（`attendance.leave.conflict.reason.*`）。 */
const CONFLICT_REASON_KEYS: Readonly<Record<string, string>> = {
  ALREADY_PRESENT: 'alreadyPresent',
  ATTENDANCE_FAILURE: 'unknown',
  NO_ATTENDANCE_DAY: 'noAttendanceDay',
  ON_LEAVE: 'onLeave',
  OUTSIDE_MEMBERSHIP: 'outsideMembership',
  STUDENT_NOT_FOUND: 'studentNotFound',
};

export function conflictReasonKey(code: string): string {
  return CONFLICT_REASON_KEYS[code] ?? 'unknown';
}

export const LEAVE_APPLICATION_STATUS_COLORS: Readonly<
  Record<LeaveApplicationStatus, string>
> = {
  APPROVED: 'success',
  PENDING_REVIEW: 'processing',
  REJECTED: 'error',
  WITHDRAWN: 'default',
};

export const EFFECTIVE_LEAVE_STATUS_COLORS: Readonly<
  Record<EffectiveLeaveStatus, string>
> = {
  ACTIVE: 'success',
  ENDED: 'default',
  SPLIT: 'warning',
  VOIDED: 'error',
};

/** 申请状态是否还能受理（只有待受理能通过/驳回）。 */
export function isDecidable(status: string | undefined): boolean {
  return status === 'PENDING_REVIEW';
}

/** 有效记录是否还能维护（只有生效中能调整/销假/拆分/作废）。 */
export function isMaintainable(status: string | undefined): boolean {
  return status === 'ACTIVE';
}

// ── 本地校验 ────────────────────────────────────────────────────────────────

/** 请假原因/登记原因/驳回原因的长度上限（契约未规定长度；本地上限仅作输入提示）。 */
export const LEAVE_REASON_MAX_LENGTH = 500;

/** 直接登记的本地校验结果（返回 i18n 键，页面 `$t` 后展示）。 */
export type LeaveRegisterIssue =
  | 'dateRange'
  | 'fromDate'
  | 'reasonRequired'
  | 'studentRequired'
  | 'toDate'
  | 'typeRequired';

export function validateLeaveRegister(input: {
  fromDate?: null | string;
  reason?: null | string;
  studentId?: null | string;
  toDate?: null | string;
  type?: null | string;
}): LeaveRegisterIssue[] {
  const issues: LeaveRegisterIssue[] = [];
  if (!input.studentId) issues.push('studentRequired');
  if (!input.type) issues.push('typeRequired');
  if (!input.fromDate) issues.push('fromDate');
  if (!input.toDate) issues.push('toDate');
  if (!input.reason?.trim()) issues.push('reasonRequired');
  if (
    input.fromDate &&
    input.toDate &&
    isoDate(input.fromDate) &&
    isoDate(input.toDate) &&
    input.fromDate > input.toDate
  ) {
    issues.push('dateRange');
  }
  return issues;
}

/**
 * 同一次提交的重试键：内容不变就复用 `commandId`（后端按租户+动作+聚合做幂等），
 * 内容一变就换新命令，避免把"改了日期/原因"的请求当成旧命令重放而收到 `60010`。
 */
export function leaveCommandFingerprint(parts: readonly unknown[]): string {
  return JSON.stringify(parts);
}
