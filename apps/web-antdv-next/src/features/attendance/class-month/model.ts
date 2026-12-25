import type { AttendanceDayStatus } from '../day-status';

export type ClassMonthDayStatus = Exclude<
  AttendanceDayStatus,
  'nonAttendance' | 'notEnrolled'
>;

export type ClassMonthArchiveStatus = 'archived' | 'reopened' | 'unarchived';

export type ClassMonthStatus =
  | 'future'
  | 'inProgress'
  | 'noAttendanceDays'
  | 'pendingArchive';

export interface ClassMonthEnrollmentEvent {
  date: string;
  kind: 'entered' | 'left' | 'transferredIn' | 'transferredOut';
}

export interface ClassMonthDay {
  canViewDetails: boolean;
  date: string;
  status: ClassMonthDayStatus;
}

export interface ClassMonthStudent {
  archiveStatus: ClassMonthArchiveStatus;
  days: readonly ClassMonthDay[];
  events: readonly ClassMonthEnrollmentEvent[];
  id: string;
  name: string;
}

export interface ClassMonthMatrixInput {
  attendanceDates: readonly string[];
  month: string;
  status: ClassMonthStatus;
  students: readonly ClassMonthStudent[];
}

export interface ClassMonthDayTarget {
  date: string;
  studentId: string;
}

export const CLASS_MONTH_STATUS_LABELS = {
  future: '月份尚未开始',
  inProgress: '考勤中',
  noAttendanceDays: '本月无应考勤日',
  pendingArchive: '待归档',
} satisfies Record<ClassMonthStatus, string>;

export const CLASS_MONTH_ARCHIVE_STATUS = {
  archived: { color: 'green', label: '已归档' },
  reopened: { color: 'orange', label: '待重新归档' },
  unarchived: { color: 'default', label: '未归档' },
} satisfies Record<ClassMonthArchiveStatus, { color: string; label: string }>;

export const CLASS_MONTH_DAY_STATUS_LABELS = {
  leave: '请假',
  notStarted: '尚未开始',
  pending: '待签',
  present: '到校',
  suspension: '休学',
  unprocessedAbsence: '缺勤（未处理）',
} satisfies Record<ClassMonthDayStatus, string>;

export const CLASS_MONTH_EVENT_LABELS = {
  entered: '入校',
  left: '离校',
  transferredIn: '调入',
  transferredOut: '调出',
} satisfies Record<ClassMonthEnrollmentEvent['kind'], string>;

const weekday = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'UTC',
  weekday: 'short',
});

/**
 * Rows and daily facts are already scoped to the selected class by the caller.
 * A date without a fact for this row cannot inherit another student's or class's state.
 */
export function buildClassMonthMatrix(input: ClassMonthMatrixInput) {
  const dates = input.attendanceDates.toSorted();
  const dateSet = new Set(dates);

  return {
    columns: dates.map((date) => ({
      date,
      day: Number(date.slice(-2)),
      weekday: weekday.format(new Date(`${date}T00:00:00Z`)),
    })),
    month: input.month,
    rows: input.students.map(({ archiveStatus, days, events, id, name }) => {
      const dayByDate = new Map(days.map((day) => [day.date, day]));
      const eventsByDate = new Map<string, ClassMonthEnrollmentEvent[]>();
      const otherEvents: ClassMonthEnrollmentEvent[] = [];

      for (const event of events) {
        if (!dateSet.has(event.date)) {
          otherEvents.push(event);
          continue;
        }

        const dateEvents = eventsByDate.get(event.date) ?? [];
        dateEvents.push(event);
        eventsByDate.set(event.date, dateEvents);
      }

      return {
        archiveStatus,
        cells: dates.map((date) => ({
          date,
          day: dayByDate.get(date),
          events: eventsByDate.get(date) ?? [],
        })),
        id,
        name,
        otherEvents,
      };
    }),
    status: input.status,
  };
}
