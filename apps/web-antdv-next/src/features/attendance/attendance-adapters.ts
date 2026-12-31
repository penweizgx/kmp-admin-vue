import type {
  AttendanceAction,
  AttendanceBatchResult,
  AttendanceCapability,
  AttendanceDailyRoster,
  AttendanceStatus,
  AttendanceStudentMonth,
} from '../../api/attendance-types';
import type {
  DailyRosterAction,
  DailyRosterBatchEntry,
} from './daily-roster/model';
import type { DailyAttendanceData } from './daily-roster/useDailyAttendanceRoster';
import type { AttendanceDayStatus } from './day-status';
import type { StudentAttendanceMonthState } from './student-month/model';

import { parseAttendanceDate } from './context/attendance-context';

export const ATTENDANCE_ACTIONS: Partial<
  Record<AttendanceAction, DailyRosterAction>
> = {
  CANCEL: 'cancelCheckIn',
  CORRECT: 'correct',
  SIGN_IN: 'checkIn',
  SUPPLEMENT: 'makeUp',
  VIEW_HISTORY: 'viewHistory',
  VIEW_MONTH: 'viewMonth',
};

const STATUSES: Record<AttendanceStatus, AttendanceDayStatus> = {
  NON_ATTENDANCE_DAY: 'nonAttendance',
  NOT_STARTED: 'notStarted',
  ON_LEAVE: 'leave',
  OUTSIDE_MEMBERSHIP: 'notEnrolled',
  PENDING_SIGN_IN: 'pending',
  PRESENT: 'present',
  UNHANDLED_ABSENCE: 'unprocessedAbsence',
};

function permitted(actions: AttendanceCapability[], action: AttendanceAction) {
  return actions.some((entry) => entry.action === action && entry.allowed);
}

function historicalStatus(
  status: AttendanceStatus,
  result: 'ON_LEAVE' | 'PRESENT' | null | undefined,
) {
  if (status !== 'NON_ATTENDANCE_DAY' || !result) return undefined;
  return result === 'PRESENT' ? ('present' as const) : ('leave' as const);
}

export function attendanceDailyModel(
  dto: AttendanceDailyRoster,
  reasonLabel: (code: string) => string,
): DailyAttendanceData {
  return {
    attendanceDay: dto.calendarDay.attendanceDay,
    calendarLabel: dto.calendarDay.remark ?? undefined,
    rows: dto.items.map((item) => ({
      actions: item.actions.flatMap((entry) => {
        const action = ATTENDANCE_ACTIONS[entry.action];
        return action
          ? [
              {
                action,
                allowed: entry.allowed,
                disabledReason: entry.reasonCode
                  ? reasonLabel(entry.reasonCode)
                  : undefined,
              },
            ]
          : [];
      }),
      archived: item.monthLock.locked,
      batchCheckInAllowed: permitted(item.actions, 'BATCH_SIGN_IN'),
      clazzName: item.clazzName,
      historicalStatus: historicalStatus(item.status, item.recognition?.result),
      name: item.studentName ?? item.studentId,
      note: item.recognition?.remark ?? undefined,
      recognitionVersion: item.recognition?.version ?? null,
      status: STATUSES[item.status],
      studentId: item.studentId,
    })),
    summary: dto.summary,
  };
}

export function attendanceStudentMonthModel(
  dto: AttendanceStudentMonth,
): Exclude<StudentAttendanceMonthState, { kind: 'error' | 'loading' }> {
  if (
    dto.days.length === 0 &&
    dto.authorizedRanges.length === 0 &&
    (!dto.archiveVersions || dto.archiveVersions.length === 0)
  )
    return { kind: 'empty' };
  return {
    archiveVersion: dto.archiveVersion ?? undefined,
    archiveVersions: (dto.archiveVersions ?? []).map((v) => ({
      active: v.active,
      archivedAt: v.archivedAt,
      archivedByName: v.archivedByName ?? undefined,
      archiveVersion: v.archiveVersion,
      calendarDigest: v.calendarDigest,
    })),
    days: dto.days.map((day) => ({
      actions:
        dto.mode === 'ARCHIVE_SNAPSHOT'
          ? []
          : day.actions.flatMap((entry) => {
              const action = ATTENDANCE_ACTIONS[entry.action];
              return entry.allowed &&
                (action === 'checkIn' ||
                  action === 'cancelCheckIn' ||
                  action === 'correct' ||
                  action === 'makeUp' ||
                  action === 'viewHistory')
                ? [action]
                : [];
            }),
      calendarLabel: day.calendarDay.remark ?? undefined,
      clazzId: day.clazzId,
      clazzName: day.clazzName,
      date: day.date,
      historicalStatus: historicalStatus(day.status, day.recognition?.result),
      note: day.recognition?.remark ?? undefined,
      recognitionVersion: day.recognition?.version ?? null,
      recognizedAt: day.recognition?.recognizedAt ?? undefined,
      recognizedBy:
        day.recognition?.actorName ?? day.recognition?.actorId ?? undefined,
      status: STATUSES[day.status],
    })),
    kind: 'ready',
    locked: dto.lock?.locked ?? false,
    mode: dto.mode ?? 'LIVE',
    studentName: dto.studentName ?? undefined,
    summary: dto.summary,
  };
}

export function attendanceBatchModel(
  result: AttendanceBatchResult,
): DailyRosterBatchEntry[] {
  return result.items.map((entry) => {
    if (entry.code === 0)
      return {
        name: entry.studentId,
        outcome: 'success',
        studentId: entry.studentId,
      };
    const detail = entry.data;
    let target;
    if (
      detail &&
      typeof detail === 'object' &&
      'dates' in detail &&
      Array.isArray(detail.dates)
    ) {
      const first = detail.dates[0];
      const date =
        first && typeof first === 'object'
          ? parseAttendanceDate(first.date)
          : undefined;
      if (
        date &&
        typeof detail.campusId === 'string' &&
        typeof detail.clazzId === 'string'
      )
        target = {
          campusId: detail.campusId,
          clazzId: detail.clazzId,
          date,
          studentId: entry.studentId,
        };
    }
    return {
      name: entry.studentId,
      outcome: 'failure',
      reason: entry.msg,
      retryable: entry.retryable,
      studentId: entry.studentId,
      target,
    };
  });
}
