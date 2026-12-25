import type { LeaveConflict } from '../../../api/attendance-leave-types';
import type { LeaveConflictDay } from '../leave-conflicts/model';

/**
 * 请假页的纯展示逻辑（不依赖 Vue / HTTP，可被根 vitest 直接加载）。
 *
 * 学生姓名：请假接口只回 `studentId`，姓名来自学籍名册；名册拿不到的（跨校区、
 * 已离班、缺 `enroll:roster:read`）一律显示学号并标注，**绝不猜姓名**。
 */

/** 名册检索结果 → 学生姓名映射（只收录真实有名字的行）。 */
export function mergeStudentNames(
  names: Readonly<Record<string, string>>,
  rows: readonly { name?: null | string; studentId: string }[],
): Record<string, string> {
  const next: Record<string, string> = { ...names };
  for (const row of rows) {
    if (row.name && row.studentId) next[row.studentId] = row.name;
  }
  return next;
}

/** 学生展示名：有名用名，没有就回退学号（并标注「学号」以免误读为姓名）。 */
export function studentLabel(
  studentId: string,
  names: Readonly<Record<string, string>>,
): string {
  const name = names[studentId];
  return name && name !== studentId ? name : `学号 ${studentId}`;
}

/**
 * 冲突明细 → `AttendanceLeaveConflicts` 可消费的逐日行。
 *
 * 只输出后端点名的日期与月份；`openDay` 给日考勤定位（同校区、同班、同日），
 * 是否真能打开仍由日页按权限重新核验。归档月（`60003`）只给月份、没有单日定位。
 */
export function toLeaveConflictDays(
  conflict: LeaveConflict,
  names: Readonly<Record<string, string>>,
  reasonText: (code: string) => string = conflictReasonText,
): LeaveConflictDay[] {
  const { campusId, clazzId, dates, months, reasonCode, studentId } = conflict;
  let location:
    | undefined
    | { campusId: string; clazzId: string; studentId?: string };
  if (clazzId && studentId) location = { campusId, clazzId, studentId };
  else if (clazzId) location = { campusId, clazzId };
  let currentAttendance: string | undefined;
  if (reasonCode === 'ALREADY_PRESENT') currentAttendance = '已到校';
  else if (reasonCode === 'ON_LEAVE') currentAttendance = '已请假';
  const days: LeaveConflictDay[] = dates.map((date) => ({
    currentAttendance,
    date,
    hasActiveLeave: reasonCode === 'ON_LEAVE',
    ...(location ? { openDay: location } : {}),
    reasons: [reasonText(reasonCode)],
  }));
  for (const month of months) {
    days.push({
      archiveLocked: true,
      date: `${month}-01`,
      reasons: [`该学生 ${month} 月已归档锁定，需先由归档流程处理`],
    });
  }
  // 无任何可定位日期时仍给一行，让用户看到"整单被拒"而不是空白。
  if (days.length === 0) {
    days.push({
      date: conflict.dates[0] ?? '',
      reasons: [
        reasonText(reasonCode),
        `学生 ${studentLabel(studentId ?? '', names)}`,
      ],
    });
  }
  return days;
}

/** 冲突原因码 → 中文动作指引（后端 msg 只给结论，这里补"下一步做什么"）。 */
export function conflictReasonText(code: string): string {
  switch (code) {
    case 'ALREADY_PRESENT': {
      return '该日已有到校认定，需先处理当日考勤';
    }
    case 'NO_ATTENDANCE_DAY': {
      return '区间内没有应考勤日，无法生成请假覆盖';
    }
    case 'ON_LEAVE': {
      return '该日已有其他有效请假，不能重复覆盖';
    }
    case 'OUTSIDE_MEMBERSHIP': {
      return '该学生区间不在本校区主班在读期内';
    }
    case 'STUDENT_NOT_FOUND': {
      return '学生不存在或已不在本校区';
    }
    default: {
      return '请假依据已变化，请刷新后重新核对';
    }
  }
}

/** 申请与记录的时间列展示：`null` → —；ISO 时间只取到分钟。 */
export function formatLeaveTime(value: null | string | undefined): string {
  if (!value) return '—';
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/u.exec(value);
  return match ? `${match[1]} ${match[2]}` : value;
}

/** 期间展示：同日只显示一天，跨日显示 `起 ~ 止`。 */
export function formatLeaveRange(from: string, to: string): string {
  return from === to ? from : `${from} ~ ${to}`;
}

/** 覆盖日展示（最多 `limit` 个，超出折叠成"…共 N 天"）。 */
export function formatCoveredDates(
  dates: readonly string[],
  limit = 8,
): string {
  if (dates.length === 0) return '—';
  const head = dates.slice(0, limit).join('、');
  return dates.length > limit ? `${head} …共 ${dates.length} 天` : head;
}

/** 直接登记的学生候选：按姓名/学号本地过滤，最多 50 条，避免一次渲染整校名册。 */
export function filterStudentCandidates<
  T extends { name: null | string; studentId: string },
>(students: readonly T[], keyword: string, limit = 50): T[] {
  const query = keyword.trim().toLocaleLowerCase();
  if (!query) return students.slice(0, limit);
  return students
    .filter(
      (student) =>
        (student.name ?? '').toLocaleLowerCase().includes(query) ||
        student.studentId.includes(query),
    )
    .slice(0, limit);
}
