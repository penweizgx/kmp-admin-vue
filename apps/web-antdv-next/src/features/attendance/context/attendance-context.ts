interface AttendanceLocation {
  campusId: string;
  clazzId: string;
  studentId?: string;
}

export interface AttendanceDayTarget extends AttendanceLocation {
  date: string;
}

export interface AttendanceMonthTarget extends AttendanceLocation {
  month: string;
}

export interface AttendanceScope {
  campusId: string;
  tenantId: string;
}

export interface AttendanceContext extends AttendanceScope {
  clazzId?: string;
  date?: string;
  month?: string;
  studentId?: string;
}

type AttendanceQuery = Readonly<Record<string, unknown>>;

type AttendanceQueryResult<T> =
  | { status: 'campus-mismatch' | 'invalid' }
  | { status: 'valid'; target: T };

const MAX_LONG_ID = '9223372036854775807';
const MONTH_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

export function parseAttendanceMonth(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    !MONTH_PATTERN.test(value) ||
    value.startsWith('0000')
  ) {
    return;
  }
  return value;
}

export function parseAttendanceDate(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    !DATE_PATTERN.test(value) ||
    !parseAttendanceMonth(value.slice(0, 7))
  ) {
    return;
  }
  // UTC 仅用于验证自然日，避免浏览器时区及夏令时影响。
  const date = new Date(`${value}T00:00:00Z`);
  if (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  ) {
    return value;
  }
}

export function attendanceMonthOf(value: unknown): string | undefined {
  return parseAttendanceDate(value)?.slice(0, 7);
}

function parseId(value: unknown): string | undefined {
  if (
    typeof value === 'string' &&
    /^[1-9]\d*$/u.test(value) &&
    (value.length < MAX_LONG_ID.length ||
      (value.length === MAX_LONG_ID.length && value <= MAX_LONG_ID))
  ) {
    return value;
  }
}

function parseLocation(query: AttendanceQuery): AttendanceLocation | undefined {
  const campusId = parseId(query.campusId);
  const clazzId = parseId(query.clazzId);
  const studentId = parseId(query.studentId);
  if (!campusId || !clazzId || (query.studentId !== undefined && !studentId)) {
    return;
  }
  return studentId ? { campusId, clazzId, studentId } : { campusId, clazzId };
}

/** 路由仅提供定位提示。班级、日期和学生仍由查询接口验证授权与归属。 */
export function parseAttendanceDayQuery(
  query: AttendanceQuery,
  currentCampusId: string,
): AttendanceQueryResult<AttendanceDayTarget> {
  const location = parseLocation(query);
  const date = parseAttendanceDate(query.date);
  if (!location || !date) return { status: 'invalid' };
  if (location.campusId !== currentCampusId)
    return { status: 'campus-mismatch' };
  return { status: 'valid', target: { ...location, date } };
}

export function parseAttendanceMonthQuery(
  query: AttendanceQuery,
  currentCampusId: string,
): AttendanceQueryResult<AttendanceMonthTarget> {
  const location = parseLocation(query);
  const month = parseAttendanceMonth(query.month);
  if (!location || !month) return { status: 'invalid' };
  if (location.campusId !== currentCampusId)
    return { status: 'campus-mismatch' };
  return { status: 'valid', target: { ...location, month } };
}

export function attendanceDayQuery({
  campusId,
  clazzId,
  date,
  studentId,
}: AttendanceDayTarget) {
  return studentId
    ? { campusId, clazzId, date, studentId }
    : { campusId, clazzId, date };
}

export function attendanceMonthQuery({
  campusId,
  clazzId,
  month,
  studentId,
}: AttendanceMonthTarget) {
  return studentId
    ? { campusId, clazzId, month, studentId }
    : { campusId, clazzId, month };
}

export function sameAttendanceScope(
  first: AttendanceScope,
  second: AttendanceScope,
): boolean {
  return (
    first.tenantId === second.tenantId && first.campusId === second.campusId
  );
}

export function sameAttendanceContext(
  first: AttendanceContext,
  second: AttendanceContext,
): boolean {
  return (
    sameAttendanceScope(first, second) &&
    first.clazzId === second.clazzId &&
    first.date === second.date &&
    first.month === second.month &&
    first.studentId === second.studentId
  );
}
