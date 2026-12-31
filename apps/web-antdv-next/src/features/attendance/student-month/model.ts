import type {
  AttendanceDayStatus,
  HistoricalAttendanceStatus,
} from '../day-status';

import { parseAttendanceMonth } from '../context/attendance-context';

export type StudentAttendanceDayAction =
  | 'cancelCheckIn'
  | 'checkIn'
  | 'correct'
  | 'makeUp'
  | 'viewHistory'
  | 'viewLeave';

export interface StudentAttendanceDay {
  actions?: StudentAttendanceDayAction[];
  calendarLabel?: string;
  clazzId?: string;
  recognitionVersion?: null | string;
  clazzName?: string;
  date: string;
  historicalStatus?: HistoricalAttendanceStatus;
  note?: string;
  recognizedAt?: string;
  recognizedBy?: string;
  status: AttendanceDayStatus;
}

export interface StudentAttendanceSummary {
  attendanceRatePercent: null | number;
  expectedDays: number;
  leaveDays: number;
  pendingDays: number;
  presentDays: number;
  scopeLabel?: string;
  unprocessedAbsenceDays: number;
}

export interface StudentAttendanceArchiveVersion {
  active: boolean;
  archivedAt: string;
  archivedByName?: string;
  archiveVersion: string;
  calendarDigest: string;
}

export type StudentAttendanceMonthState =
  | {
      archiveVersion?: string;
      archiveVersions?: StudentAttendanceArchiveVersion[];
      days: StudentAttendanceDay[];
      kind: 'ready';
      locked?: boolean;
      mode?: 'ARCHIVE_SNAPSHOT' | 'LIVE';
      studentName?: string;
      summary?: StudentAttendanceSummary;
    }
  | { kind: 'empty' }
  | { kind: 'error'; message?: string }
  | { kind: 'forbidden' }
  | { kind: 'loading' };

interface StudentAttendanceCalendarCell {
  date: string;
  day: number;
  detail?: StudentAttendanceDay;
}

/** UTC 仅用于排列自然日，避免浏览器时区改变星期或日期。 */
export function buildStudentAttendanceWeeks(
  month: string,
  days: StudentAttendanceDay[],
): (null | StudentAttendanceCalendarCell)[][] {
  if (!parseAttendanceMonth(month)) return [];
  const firstDay = new Date(`${month}-01T00:00:00Z`);

  const offset = (firstDay.getUTCDay() + 6) % 7;
  const lastDay = new Date(firstDay);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  const dayCount = lastDay.getUTCDate();
  const byDate = new Map(days.map((detail) => [detail.date, detail]));

  return Array.from({ length: Math.ceil((offset + dayCount) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = 1 + week * 7 + weekday - offset;
      if (day < 1 || day > dayCount) return null;

      const date = `${month}-${String(day).padStart(2, '0')}`;
      return { date, day, detail: byDate.get(date) };
    }),
  );
}

export function formatStudentAttendanceRate(
  percent: null | number,
  locale: string,
  unavailable: string,
): string {
  return percent === null
    ? unavailable
    : new Intl.NumberFormat(locale, {
        maximumFractionDigits: 2,
        style: 'percent',
      }).format(percent / 100);
}
