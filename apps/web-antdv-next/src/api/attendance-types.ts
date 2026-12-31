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

export interface AttendanceArchiveVersion {
  active: boolean;
  archivedAt: string;
  archivedBy: string;
  archivedByName: null | string;
  archiveVersion: string;
  calendarDigest: string;
}

export interface AttendanceStudentMonth {
  archiveVersion?: null | string;
  archiveVersions?: AttendanceArchiveVersion[];
  authorizedRanges: {
    clazzId: string;
    clazzName: string;
    fromDate: string;
    membershipId: string;
    toDate: string;
  }[];
  campusId: string;
  days: AttendanceStudentDay[];
  lock?: AttendanceMonthLock;
  mode: 'ARCHIVE_SNAPSHOT' | 'LIVE';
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

// ── D4 学生月归档、撤销审批与班月矩阵 ──────────────────────────────────────────

export type ClassMonthStatus =
  | 'IN_PROGRESS'
  | 'NO_ATTENDANCE_DAYS'
  | 'NOT_STARTED'
  | 'READY_TO_ARCHIVE';

export type UnlockRequestStatus = 'APPROVED' | 'PENDING_REVIEW' | 'REJECTED';

export interface MatrixStudentCell {
  attendanceDay: boolean;
  date: string;
  events: string[];
  inClazz: boolean;
  leaveType: null | string;
  status: AttendanceStatus;
}

export interface MatrixEnrollmentEvent {
  attendanceDay: boolean;
  date: string;
  type: string;
}

export interface MatrixPendingUnlock {
  reason: string;
  requestedAt: string;
  requestedByName: null | string;
  requestId: string;
  targetArchiveVersion: string;
  version: string;
}

export interface MatrixStudentRow {
  actions: { action: string; allowed: boolean; reasonCode: null | string }[];
  cells: MatrixStudentCell[];
  enrollmentEvents: MatrixEnrollmentEvent[];
  expectedDays: number;
  leaveDays: number;
  lock: AttendanceMonthLock;
  pendingDays: number;
  pendingUnlock: MatrixPendingUnlock | null;
  presentDays: number;
  studentId: string;
  studentName: null | string;
  unprocessedAbsenceDays: number;
}

export interface ClassMonthMatrix {
  archivedCount: number;
  attendanceDates: string[];
  calendarDays: AttendanceCalendarDay[];
  campusId: string;
  clazzId: string;
  clazzName: string;
  month: string;
  pendingUnlockCount: number;
  status: ClassMonthStatus;
  students: MatrixStudentRow[];
  today: string;
  totalStudents: number;
}

export interface ArchiveCommandReceipt {
  archiveVersion: string;
  attendanceRatePercent: null | number;
  campusId: string;
  eventId: string;
  expectedDays: number;
  leaveDays: number;
  month: string;
  presentDays: number;
  snapshotId: string;
  studentId: string;
  studentMonthId: string;
}

export interface UnlockCommandReceipt {
  campusId: string;
  eventId: string;
  locked: boolean;
  month: string;
  requestId: string;
  status: string;
  studentId: string;
  targetArchiveVersion: string;
  version: string;
}

export interface ArchiveBatchResult {
  failedCount: number;
  items: {
    code: number;
    data:
      | ArchiveCommandReceipt
      | null
      | Record<string, unknown>
      | UnlockCommandReceipt;
    msg: string;
    retryable: boolean;
    studentId: string;
  }[];
  succeededCount: number;
}

export interface UnlockRequestView {
  actions: { action: string; allowed: boolean; reasonCode: null | string }[];
  campusId: string;
  currentArchiveVersion: null | string;
  currentLocked: boolean;
  decidedAt: null | string;
  decidedBy: null | string;
  decidedByName: null | string;
  decisionReason: null | string;
  month: string;
  reason: string;
  requestedAt: string;
  requestedBy: string;
  requestedByName: null | string;
  requestId: string;
  status: UnlockRequestStatus;
  studentId: string;
  studentName: null | string;
  targetArchiveVersion: string;
  version: string;
}

export interface UnlockRequestPage {
  items: UnlockRequestView[];
  page: number;
  size: number;
  total: string;
  totalPages: number;
}

// ── D5 班级归档报表与可打印冻结矩阵 ──────────────────────────────────────────

export type ClassReportStatus = 'GENERATED' | 'PENDING_GENERATION' | 'STALE';

export interface ClassReportCalendarDay {
  attendanceDay: boolean;
  date: string;
  dayType: string;
}

export interface ClassReportStudentDay {
  attendanceDay: boolean;
  date: string;
  inClazz: boolean;
  leaveType?: null | string;
  status: string;
}

export interface ClassReportStudentRow {
  archiveVersion: string;
  attendanceRate: null | number;
  days: ClassReportStudentDay[];
  leaveDays: number;
  presentDays: number;
  requiredDays: number;
  studentId: string;
  studentName: string;
}

export interface ClassReportPayload {
  attendanceDates: string[];
  attendanceRate: null | number;
  calendarDays: ClassReportCalendarDay[];
  studentCount: number;
  students: ClassReportStudentRow[];
  totals: {
    leaveDays: number;
    presentDays: number;
    requiredDays: number;
  };
}

export interface ClassReportSummaryItem {
  attendanceRate: null | number;
  campusId: string;
  clazzDisplayName: string;
  clazzId: string;
  generatedAt: null | string;
  generatedByName: null | string;
  gradeLevel: null | string;
  latestVersion: null | string;
  leaveDays: null | number;
  month: string;
  presentDays: null | number;
  printable: boolean;
  requiredDays: null | number;
  status: ClassReportStatus;
  studentCount: null | number;
  termId: null | string;
  termName: null | string;
}

export interface ClassReportPage {
  items: ClassReportSummaryItem[];
  page: number;
  size: number;
  total: string;
  totalPages: number;
}

export interface ClassReportDetail {
  actions: { action: string; allowed: boolean; reasonCode: null | string }[];
  calendarDigest: null | string;
  campusId: string;
  campusName: string;
  clazzDisplayName: string;
  clazzId: string;
  generatedAt: null | string;
  generatedBy: null | string;
  generatedByName: null | string;
  gradeLevel: null | string;
  month: string;
  payload: ClassReportPayload | null;
  printable: boolean;
  reportVersion: null | string;
  sourceDigest: null | string;
  status: ClassReportStatus;
  termId: null | string;
  termName: null | string;
  triggerType: 'MANUAL' | 'SCHEDULED' | null;
}
