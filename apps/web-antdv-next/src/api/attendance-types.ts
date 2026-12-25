export type AttendanceStatus =
  | 'NON_ATTENDANCE_DAY'
  | 'NOT_STARTED'
  | 'ON_LEAVE'
  | 'OUTSIDE_MEMBERSHIP'
  | 'PENDING_SIGN_IN'
  | 'PRESENT'
  | 'UNHANDLED_ABSENCE';

export type AttendanceAction =
  | 'BATCH_SIGN_IN'
  | 'CANCEL'
  | 'CORRECT'
  | 'SIGN_IN'
  | 'SUPPLEMENT'
  | 'VIEW_HISTORY'
  | 'VIEW_MONTH';

export type AttendanceWriteAction =
  | 'CANCEL'
  | 'CORRECT'
  | 'SIGN_IN'
  | 'SUPPLEMENT';

export interface AttendanceCapability {
  action: AttendanceAction;
  allowed: boolean;
  reasonCode: null | string;
}

export interface AttendanceFact {
  leaveApplicationId: null | string;
  leaveRecordId: null | string;
  remark: null | string;
  result: 'ON_LEAVE' | 'PRESENT';
}

export interface AttendanceRecognition {
  actorId: null | string;
  actorName: null | string;
  attendanceId: string;
  leaveApplicationId: null | string;
  leaveRecordId: null | string;
  recognizedAt: null | string;
  remark: null | string;
  result: 'ON_LEAVE' | 'PRESENT' | null;
  version: string;
}

export interface AttendanceCalendarDay {
  attendanceDay: boolean;
  date: string;
  remark: null | string;
  type:
    | 'ADJUSTED_WORKDAY'
    | 'CAMPUS_HOLIDAY'
    | 'CAMPUS_WORKDAY'
    | 'HOLIDAY'
    | 'WORKING';
}

export interface AttendanceMonthLock {
  archiveVersion: null | string;
  locked: boolean;
}

export interface AttendanceDailyStudent {
  actions: AttendanceCapability[];
  clazzId: string;
  clazzName: string;
  monthLock: AttendanceMonthLock;
  recognition: AttendanceRecognition | null;
  status: AttendanceStatus;
  studentId: string;
  studentName: null | string;
}

export interface AttendanceDailyRoster {
  calendarDay: AttendanceCalendarDay;
  campusId: string;
  clazzId: string;
  date: string;
  items: AttendanceDailyStudent[];
  summary: {
    expectedCount: number;
    leaveCount: number;
    pendingCount: number;
    presentCount: number;
    unprocessedAbsenceCount: number;
  };
  today: string;
}

export interface AttendanceStudentDay {
  actions: AttendanceCapability[];
  calendarDay: AttendanceCalendarDay;
  clazzId: string;
  clazzName: string;
  date: string;
  monthLock: AttendanceMonthLock;
  recognition: AttendanceRecognition | null;
  status: AttendanceStatus;
}

export interface AttendanceStudentMonth {
  authorizedRanges: {
    clazzId: string;
    clazzName: string;
    fromDate: string;
    membershipId: string;
    toDate: string;
  }[];
  campusId: string;
  days: AttendanceStudentDay[];
  mode: 'LIVE';
  month: string;
  studentId: string;
  studentName: null | string;
  summary: {
    attendanceRatePercent: null | number;
    expectedDays: number;
    leaveDays: number;
    pendingDays: number;
    presentDays: number;
    unprocessedAbsenceDays: number;
  };
  today: string;
}

export interface AttendanceChangeRequest {
  action: AttendanceWriteAction;
  campusId: string;
  commandId: string;
  expectedVersion: null | string;
  reason: null | string;
  remark: null | string;
  studentId: string;
}

export interface AttendanceChangeReceipt {
  attendanceId: string;
  campusId: string;
  clazzId: string;
  date: string;
  eventId: string;
  studentId: string;
  version: string;
}

export interface AttendanceBatchResult {
  failedCount: number;
  items: {
    code: number;
    data: AttendanceChangeReceipt | null | Record<string, unknown>;
    retryable: boolean;
    msg: string;
    studentId: string;
  }[];
  succeededCount: number;
}

export interface AttendanceHistoryItem {
  action: string;
  actorId: string;
  actorName: null | string;
  after: AttendanceFact | null;
  attendanceDate: string;
  attendanceId: string;
  before: AttendanceFact | null;
  campusId: string;
  clazzId: string;
  eventId: string;
  occurredAt: string;
  reason: null | string;
  relatedLeaveApplicationId: null | string;
  studentId: string;
  version: string;
}

export interface AttendanceHistoryPage {
  items: AttendanceHistoryItem[];
  page: number;
  size: number;
  total: string;
  totalPages: number;
}
