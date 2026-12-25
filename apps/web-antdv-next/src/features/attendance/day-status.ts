export type AttendanceDayStatus =
  | 'leave'
  | 'nonAttendance'
  | 'notEnrolled'
  | 'notStarted'
  | 'pending'
  | 'present'
  | 'suspension'
  | 'unprocessedAbsence';

export type HistoricalAttendanceStatus = 'leave' | 'present' | 'suspension';

export const ATTENDANCE_DAY_STATUS_COLOR: Record<AttendanceDayStatus, string> =
  {
    leave: 'processing',
    nonAttendance: 'default',
    notEnrolled: 'default',
    notStarted: 'default',
    pending: 'warning',
    present: 'success',
    suspension: 'processing',
    unprocessedAbsence: 'error',
  };
