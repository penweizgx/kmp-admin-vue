import type { AttendanceDayTarget } from '../context/attendance-context';
import type {
  AttendanceDayStatus,
  HistoricalAttendanceStatus,
} from '../day-status';

export type DailyRosterAction =
  | 'cancelCheckIn'
  | 'checkIn'
  | 'correct'
  | 'makeUp'
  | 'viewArchive'
  | 'viewHistory'
  | 'viewLeave'
  | 'viewMonth';

export interface DailyRosterCapability {
  action: DailyRosterAction;
  allowed: boolean;
  disabledReason?: string;
}

export interface DailyRosterStudent {
  actions: DailyRosterCapability[];
  archived?: boolean;
  batchCheckInAllowed?: boolean;
  recognitionVersion?: null | string;
  clazzName?: string;
  effectiveLeave?: string;
  historicalStatus?: HistoricalAttendanceStatus;
  name: string;
  note?: string;
  pendingLeave?: boolean;
  status: AttendanceDayStatus;
  studentId: string;
  studentIdentifier?: string;
}

export interface DailyRosterSummary {
  expectedCount: number;
  leaveCount: number;
  pendingCount: number;
  presentCount: number;
  unprocessedAbsenceCount: number;
}

interface DailyRosterBatchStudent {
  name: string;
  studentId: string;
}

export type DailyRosterBatchEntry = DailyRosterBatchStudent &
  (
    | {
        outcome: 'failure';
        reason: string;
        retryable?: boolean;
        target?: AttendanceDayTarget;
      }
    | { outcome: 'success' }
  );

export const DAILY_ROSTER_BATCH_LIMIT = 100;

const WRITE_ACTIONS = new Set<DailyRosterAction>([
  'cancelCheckIn',
  'checkIn',
  'correct',
  'makeUp',
]);

export function isDailyRosterWriteAction(action: DailyRosterAction): boolean {
  return WRITE_ACTIONS.has(action);
}

export function getDailyRosterCheckInSelection(
  rows: readonly DailyRosterStudent[],
  selectedStudentIds: readonly string[],
) {
  const eligible = rows
    .filter(
      (row) =>
        row.batchCheckInAllowed ??
        row.actions.some(
          ({ action, allowed }) => action === 'checkIn' && allowed,
        ),
    )
    .map(({ studentId }) => studentId);
  const requested = new Set(selectedStudentIds);
  const selected = eligible.filter((id) => requested.has(id));
  const allSelected =
    eligible.length > 0 && selected.length === eligible.length;

  return {
    allSelected,
    eligible,
    partiallySelected: !allSelected && selected.length > 0,
    selected,
  };
}

export function summarizeDailyRosterBatch(
  entries: readonly DailyRosterBatchEntry[],
) {
  const failures = entries.filter((entry) => entry.outcome === 'failure');
  return {
    failedCount: failures.length,
    retryStudentIds: failures
      .filter(({ retryable }) => retryable)
      .map(({ studentId }) => studentId),
    successfulCount: entries.length - failures.length,
  };
}

export function rosterProgress(
  summary: DailyRosterSummary | undefined,
  attendanceDay?: boolean,
) {
  if (!attendanceDay || !summary || summary.expectedCount <= 0) return;
  return {
    confirmed: summary.presentCount + summary.leaveCount,
    total: summary.expectedCount,
  };
}

export function batchFeedback(
  entries: readonly DailyRosterBatchEntry[],
  visibleEligible: readonly string[],
) {
  const visible = new Set(visibleEligible);
  const summary = summarizeDailyRosterBatch(entries);
  return {
    ...summary,
    retryStudentIds: summary.retryStudentIds.filter((id) => visible.has(id)),
    ordered: [
      ...entries.filter((item) => item.outcome === 'failure'),
      ...entries.filter((item) => item.outcome === 'success'),
    ],
  };
}

export function sameBatch(
  current: readonly string[],
  original: readonly string[],
) {
  return (
    current.length === original.length &&
    current.every((id, index) => id === original[index])
  );
}
