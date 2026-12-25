import type {
  NationalCalendarDay,
  NationalCalendarDayType,
  NationalCalendarPublicationPreview,
  NationalCalendarPublicationReceipt,
  NationalCalendarYear,
} from '../../../api/calendar-types';

import { ErrorCode, pickApiResponse } from '../../../api/types';

export const NATIONAL_CALENDAR_PERMISSIONS = {
  import: 'platform:calendar:import',
  publish: 'platform:calendar:publish',
  read: 'platform:calendar:read',
} as const;

export const NATIONAL_DAY_TYPES = [
  'NATIONAL_HOLIDAY',
  'NATIONAL_MAKEUP_WORKDAY',
] as const;

export const WEEKDAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const;

const DAY_MS = 86_400_000;

export interface NationalDateRange {
  from: string;
  holidayName: string;
  to: string;
  type: NationalCalendarDayType;
}

export interface NationalDayCell {
  date: string;
  holidayName?: string;
  label: number;
  type: 'WEEKDAY' | 'WEEKEND' | NationalCalendarDayType;
}

type DateRangeIssue = 'date' | 'required' | 'reversed' | 'year';
type RangeIssue = 'name' | 'nameTooLong' | 'overlap' | 'type' | DateRangeIssue;
type RangeField = keyof NationalDateRange;

interface DraftIssue {
  date?: string;
  field: RangeField;
  kind: RangeIssue;
  row: number;
}

interface DraftDay {
  day: NationalCalendarDay;
  row: number;
}

function parseDate(value: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (Number.isFinite(timestamp) && dateAt(timestamp) === value)
    return timestamp;
}

function dateAt(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function rangeDates(from: string, to: string, year: number) {
  const left = from || to;
  const right = to || from;
  const start = parseDate(left);
  const end = parseDate(right);
  if (!left) return { field: 'from', issue: 'required' } as const;
  if (start === undefined || end === undefined) {
    return {
      field: from && start === undefined ? 'from' : 'to',
      issue: 'date',
    } as const;
  }
  if (Number(left.slice(0, 4)) !== year || Number(right.slice(0, 4)) !== year) {
    return {
      field: from && Number(left.slice(0, 4)) !== year ? 'from' : 'to',
      issue: 'year',
    } as const;
  }
  if (start > end) return { field: 'to', issue: 'reversed' } as const;
  return { end, start } as const;
}

export function rangeDayCount(from: string, to: string, year: number) {
  const result = rangeDates(from, to, year);
  return result.issue ? 0 : (result.end - result.start) / DAY_MS + 1;
}

export function expandNationalDateRanges(
  ranges: NationalDateRange[],
  year: number,
) {
  const days = new Map<string, DraftDay>();
  const issues: DraftIssue[] = [];
  for (const [row, range] of ranges.entries()) {
    const result = rangeDates(range.from, range.to, year);
    if (result.issue) {
      issues.push({ field: result.field, kind: result.issue, row });
      continue;
    }

    const holidayName = range.holidayName.trim();
    if (!holidayName) issues.push({ field: 'holidayName', kind: 'name', row });
    if (new TextEncoder().encode(holidayName).length > 65_535) {
      issues.push({ field: 'holidayName', kind: 'nameTooLong', row });
    }
    if (!NATIONAL_DAY_TYPES.includes(range.type)) {
      issues.push({ field: 'type', kind: 'type', row });
    }

    for (let time = result.start; time <= result.end; time += DAY_MS) {
      const date = dateAt(time);
      const conflict = days.get(date);
      if (conflict) {
        for (const index of [conflict.row, row]) {
          if (
            !issues.some(
              (issue) => issue.row === index && issue.kind === 'overlap',
            )
          ) {
            issues.push({ date, field: 'from', kind: 'overlap', row: index });
          }
        }
        continue;
      }
      days.set(date, { day: { date, holidayName, type: range.type }, row });
    }
  }

  return {
    days: [...days.entries()]
      .toSorted(([left], [right]) => left.localeCompare(right))
      .map(([, item]) => item),
    issues,
  };
}

export function groupNationalDays(
  days: NationalCalendarDay[],
): NationalDateRange[] {
  const groups: NationalDateRange[] = [];
  for (const { date, holidayName, type } of days) {
    const last = groups.at(-1);
    if (
      last?.type === type &&
      last.holidayName === holidayName &&
      Date.parse(date) - Date.parse(last.to || last.from) === DAY_MS
    ) {
      last.to = date;
    } else {
      groups.push({ from: date, holidayName, to: '', type });
    }
  }
  return groups;
}

export function mapDraftFieldErrors(
  fields: Record<string, string>,
  days: DraftDay[],
) {
  const form: string[] = [];
  const rows: {
    date: string;
    field: RangeField;
    message: string;
    row: number;
  }[] = [];
  for (const [path, message] of Object.entries(fields)) {
    const match = /^days\[(\d+)\](?:\.(date|holidayName|type))?$/.exec(path);
    const item = match ? days[Number(match[1])] : undefined;
    if (item) {
      const field = match?.[2];
      rows.push({
        date: item.day.date,
        field: field === 'holidayName' || field === 'type' ? field : 'from',
        message,
        row: item.row,
      });
    } else {
      form.push(message);
    }
  }
  return { form, rows };
}

export function nationalCalendarMonths(
  year: number,
  days: NationalCalendarDay[],
) {
  const arrangements = new Map(days.map((day) => [day.date, day]));
  return Array.from({ length: 12 }, (_, index) => {
    const start = Date.UTC(year, index, 1);
    const offset = (new Date(start).getUTCDay() + 6) % 7;
    const length = (Date.UTC(year, index + 1, 1) - start) / DAY_MS;
    const cells = Array.from({ length }, (_, day): NationalDayCell => {
      const date = dateAt(start + day * DAY_MS);
      const special = arrangements.get(date);
      return {
        date,
        holidayName: special?.holidayName,
        label: day + 1,
        type:
          special?.type ?? ((offset + day) % 7 >= 5 ? 'WEEKEND' : 'WEEKDAY'),
      };
    });
    return { cells, month: index + 1, offset };
  });
}

export function isPublishedDraft(
  calendar: NationalCalendarYear,
  draftRevision: string,
) {
  // 发布将草稿修订递增一次，后续载入的状态也可能已进入下一份草稿。
  return (
    /^\d+$/.test(draftRevision) &&
    calendar.publishedRevision === String(BigInt(draftRevision) + 1n)
  );
}

export function publicationResultMustBeChecked(error: unknown) {
  const code = pickApiResponse(error)?.code;
  return code === undefined || code === ErrorCode.SYSTEM_ERROR;
}

export async function publishNationalDraft({
  canConfirm,
  confirm,
  preview,
  revision,
  year,
}: {
  canConfirm: () => boolean;
  confirm: (
    year: number,
    token: string,
  ) => Promise<NationalCalendarPublicationReceipt>;
  preview: (
    year: number,
    revision: string,
  ) => Promise<NationalCalendarPublicationPreview>;
  revision: string;
  year: number;
}) {
  let confirming = false;
  try {
    const candidate = await preview(year, revision);
    if (!canConfirm()) return { kind: 'cancelled' } as const;
    if (
      candidate.year !== year ||
      candidate.revision !== revision ||
      candidate.state !== 'DRAFT' ||
      !candidate.previewToken
    ) {
      return { kind: 'stale' } as const;
    }
    confirming = true;
    const receipt = await confirm(year, candidate.previewToken);
    return { kind: 'published', receipt } as const;
  } catch (error) {
    return { confirming, error, kind: 'failed' } as const;
  }
}

export type NationalCalendarError =
  | { fields: Record<string, string>; kind: 'fields' }
  | { kind: 'closed' | 'forbidden' | 'preview' | 'request' | 'revision' };

export function canMaintainNationalCalendar(
  calendar: Pick<NationalCalendarYear, 'canMaintain'> | undefined,
  error?: NationalCalendarError,
): boolean {
  return calendar?.canMaintain === true && error?.kind !== 'closed';
}

export function chinaCalendarYear(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
    }).format(now),
  );
}

export function isCalendarYear(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1000 &&
    value <= 9999
  );
}

export function describeNationalCalendarError(
  error: unknown,
): NationalCalendarError {
  const body = pickApiResponse(error);
  if (body?.code === ErrorCode.ACCESS_DENIED) return { kind: 'forbidden' };

  if (body?.code === ErrorCode.PARAM_INVALID) {
    const rawFields: unknown = body.data?.fieldErrors;
    const entries =
      rawFields && typeof rawFields === 'object'
        ? Object.entries(rawFields)
        : [];
    return {
      fields: Object.fromEntries(
        entries.filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      ),
      kind: 'fields',
    };
  }

  if (
    body?.code === ErrorCode.OPTIMISTIC_LOCK_CONFLICT &&
    body.data?.reason === 'DRAFT_REVISION_CHANGED'
  ) {
    return { kind: 'revision' };
  }

  if (
    body?.code === ErrorCode.INVARIANT_VIOLATED &&
    body.data?.reason === 'NATIONAL_YEAR_IN_PAST'
  ) {
    return { kind: 'closed' };
  }

  if (
    (body?.code === ErrorCode.OPTIMISTIC_LOCK_CONFLICT &&
      ['CONFIRMATION_INPUT_CHANGED', 'PREVIEW_EXPIRED'].includes(
        String(body.data?.reason),
      )) ||
    (body?.code === ErrorCode.INVARIANT_VIOLATED &&
      body.data?.reason === 'NATIONAL_YEAR_NOT_DRAFT')
  ) {
    return { kind: 'preview' };
  }

  return { kind: 'request' };
}
