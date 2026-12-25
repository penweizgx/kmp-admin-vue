import type {
  CalendarDateDefinition,
  CalendarDateFact,
  CalendarDateSource,
  CalendarDateState,
} from '../../api/calendar-types';
import type {
  CalendarCampus,
  CalendarChangeAction,
  CalendarChangeDraft,
  CalendarChangeSelection,
  CampusDateDefinition,
} from '../../api/campus-calendar';

import { ErrorCode, pickApiResponse } from '../../api/types';

export const WEEKDAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const satisfies readonly CalendarDateFact['weekday'][];

export const CAMPUS_TYPES = [
  'WINTER_BREAK',
  'SUMMER_BREAK',
  'SPRING_BREAK',
  'AUTUMN_BREAK',
  'DESIGNATED_NORMAL_DAY',
  'DESIGNATED_REST_DAY',
] as const;

export const DATE_TYPES = [
  'WEEKDAY',
  'WEEKEND',
  'NATIONAL_HOLIDAY',
  'NATIONAL_MAKEUP_WORKDAY',
  ...CAMPUS_TYPES,
] as const;

export const CALENDAR_STATES = [
  'NORMAL',
  'REST',
] as const satisfies readonly CalendarDateState[];

export const CALENDAR_SOURCES = [
  'NATURAL',
  'NATIONAL',
  'CAMPUS',
] as const satisfies readonly CalendarDateSource[];

const DAY_MS = 86_400_000;
const DATE = /^[1-9]\d{3}-\d{2}-\d{2}$/;
const CHINA_DATE = new Intl.DateTimeFormat('sv-SE', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
});

export function chinaDate(now = new Date()) {
  return CHINA_DATE.format(now);
}

export function isCalendarDate(value: string) {
  if (!DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  );
}

export function calendarDayCount(from: string, to: string) {
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) return 0;
  return (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
}

export function monthBounds(month: string) {
  const [year, index] = month.split('-').map(Number);
  const end =
    year && index ? new Date(Date.UTC(year, index, 0)).getUTCDate() : 1;
  return {
    from: `${month}-01`,
    to: `${month}-${String(end).padStart(2, '0')}`,
  };
}

export function shiftCalendarMonth(month: string, delta: number) {
  const [year, index] = month.split('-').map(Number);
  if (!year || !index) return month;
  const next = new Date(Date.UTC(year, index - 1 + delta, 1));
  return next.getUTCFullYear() >= 1000 && next.getUTCFullYear() <= 9999
    ? next.toISOString().slice(0, 7)
    : month;
}

export function monthColumn(month: string) {
  return ((new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export function hasReason(value: string) {
  return value.trim().length > 0;
}

export function needsRemark({ type }: CampusDateDefinition) {
  return type === 'DESIGNATED_NORMAL_DAY' || type === 'DESIGNATED_REST_DAY';
}

export function uniqueDates(dates: string[]) {
  return [...new Set(dates)].toSorted();
}

export function fitsCalendarText(value: string) {
  return new TextEncoder().encode(value.trim()).length <= 1024;
}

export function createChangeDraft(
  action: CalendarChangeAction,
  selected: CalendarChangeSelection,
  definition: CampusDateDefinition,
  revision?: null | string,
): CalendarChangeDraft {
  return {
    action,
    ...(action === 'SET'
      ? {
          definition: {
            ...definition,
            remark: definition.remark?.trim() || null,
          },
        }
      : {}),
    ...(revision === undefined ? {} : { expectedDefinitionRevision: revision }),
    selection: selected,
  };
}

export const CALENDAR_PERMISSIONS = {
  delete: 'org:calendar:restore',
  logs: 'org:calendar:logs',
  read: 'org:calendar:read',
  set: 'org:calendar:override',
} as const;

export function calendarWriteActions(
  campus: CalendarCampus | undefined,
  codes: string[],
  platform: boolean,
) {
  if (!campus?.canManage || campus.lifecycle !== 'ACTIVE' || platform)
    return [];
  const actions: CalendarChangeAction[] = [];
  if (codes.includes(CALENDAR_PERMISSIONS.set)) actions.push('SET');
  if (codes.includes(CALENDAR_PERMISSIONS.delete)) actions.push('DELETE');
  return actions;
}

export function calendarProblem(error: unknown) {
  const response = pickApiResponse(error);
  const reason: unknown = response?.data?.reason;
  if (response?.code === ErrorCode.ACCESS_DENIED) return 'forbidden';
  if (response?.code === ErrorCode.OPTIMISTIC_LOCK_CONFLICT) {
    return reason === 'DETAIL_REVISION_CHANGED' ? 'detailStale' : 'stale';
  }
  if (response?.code === ErrorCode.INVARIANT_VIOLATED) {
    if (reason === 'CAMPUS_INACTIVE') return 'inactive';
    if (reason === 'OVERWRITE_CONFIRMATION_REQUIRED') return 'overwrite';
    if (reason === 'HISTORY_CONFIRMATION_REQUIRED') return 'history';
  }
  if (response?.code === ErrorCode.PARAM_INVALID) return 'invalid';
  return !response || (response.code >= 500 && response.code < 600)
    ? 'uncertain'
    : 'request';
}

export function calendarFields(error: unknown) {
  const fields: unknown = pickApiResponse(error)?.data?.fieldErrors;
  return fields && typeof fields === 'object'
    ? Object.values(fields).filter(
        (value): value is string => typeof value === 'string',
      )
    : [];
}

export function calendarDefinitionText(
  definition: CalendarDateDefinition | CampusDateDefinition | null,
) {
  if (!definition) return '';
  return (
    ('description' in definition
      ? definition.description
      : definition.remark) ?? ''
  );
}

export function chinaTimeFilter(value: string) {
  return value
    ? `${value}${value.length === 16 ? ':00' : ''}+08:00`
    : undefined;
}
