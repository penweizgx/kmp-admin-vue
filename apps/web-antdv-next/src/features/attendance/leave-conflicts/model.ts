import type {
  AttendanceDayTarget,
  AttendanceMonthTarget,
} from '../context/attendance-context';

import {
  attendanceMonthOf,
  parseAttendanceDayQuery,
  parseAttendanceMonthQuery,
} from '../context/attendance-context';

type ConflictLocation = Pick<
  AttendanceDayTarget,
  'campusId' | 'clazzId' | 'studentId'
>;

/** 受理宿主按可见权限投影，每个冲突日期一行。 */
export interface LeaveConflictDay {
  archiveLocked?: boolean;
  currentAttendance?: null | string;
  date: string;
  hasActiveLeave?: boolean;
  openArchive?: ConflictLocation;
  openDay?: ConflictLocation;
  reasons: readonly string[];
}

interface LeaveConflictRow extends Omit<
  LeaveConflictDay,
  'openArchive' | 'openDay'
> {
  archiveTarget?: AttendanceMonthTarget;
  dayTarget?: AttendanceDayTarget;
}

export function toLeaveConflictRows(
  days: readonly LeaveConflictDay[],
  campusId: string,
): LeaveConflictRow[] {
  return days
    .toSorted((first, second) => first.date.localeCompare(second.date))
    .map(({ openArchive, openDay, ...day }) => {
      const dayLink =
        openDay &&
        parseAttendanceDayQuery({ ...openDay, date: day.date }, campusId);
      const archiveLink =
        openArchive &&
        parseAttendanceMonthQuery(
          { ...openArchive, month: attendanceMonthOf(day.date) },
          campusId,
        );
      return {
        ...day,
        archiveTarget:
          archiveLink?.status === 'valid' ? archiveLink.target : undefined,
        dayTarget: dayLink?.status === 'valid' ? dayLink.target : undefined,
      };
    });
}
