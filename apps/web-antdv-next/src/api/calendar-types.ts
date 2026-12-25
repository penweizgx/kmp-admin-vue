export type NationalCalendarDayType =
  | 'NATIONAL_HOLIDAY'
  | 'NATIONAL_MAKEUP_WORKDAY';

export type NationalCalendarYearState = 'DRAFT' | 'PUBLISHED' | 'UNIMPORTED';

export interface NationalCalendarDay {
  date: string;
  holidayName: string;
  type: NationalCalendarDayType;
}

export interface NationalCalendarYear {
  canMaintain: boolean;
  days: NationalCalendarDay[];
  publishedAt: null | string;
  publishedRevision: null | string;
  revision: null | string;
  state: NationalCalendarYearState;
  year: number;
}

export interface ReplaceNationalCalendarDraft {
  days: NationalCalendarDay[];
  expectedRevision: null | string;
}

export type CalendarDateState = 'NORMAL' | 'REST';

export type CalendarDateSource = 'CAMPUS' | 'NATIONAL' | 'NATURAL';

export type CampusCalendarDateType =
  | 'AUTUMN_BREAK'
  | 'DESIGNATED_NORMAL_DAY'
  | 'DESIGNATED_REST_DAY'
  | 'SPRING_BREAK'
  | 'SUMMER_BREAK'
  | 'WINTER_BREAK';

export type CalendarDateType =
  | 'WEEKDAY'
  | 'WEEKEND'
  | CampusCalendarDateType
  | NationalCalendarDayType;

export interface CalendarDateDefinition {
  description: null | string;
  source: CalendarDateSource;
  state: CalendarDateState;
  type: CalendarDateType;
}

export interface CalendarDateFact {
  campus: CalendarDateDefinition | null;
  date: string;
  effective: CalendarDateDefinition;
  isWeekend: boolean;
  national: CalendarDateDefinition | null;
  natural: CalendarDateDefinition;
  weekday:
    | 'FRIDAY'
    | 'MONDAY'
    | 'SATURDAY'
    | 'SUNDAY'
    | 'THURSDAY'
    | 'TUESDAY'
    | 'WEDNESDAY';
}

export interface NationalCalendarPublicationPreview {
  calendar: CalendarDateFact[];
  expiresAt: string;
  previewToken: string;
  revision: string;
  specialDateCount: number;
  state: 'DRAFT';
  year: number;
}

export interface NationalCalendarPublicationReceipt {
  publishedAt: string;
  revision: string;
  state: 'PUBLISHED';
  year: number;
}

export type NationalCalendarAuditAction = 'IMPORT' | 'PUBLISH' | 'REIMPORT';

export interface NationalCalendarAuditQuery {
  action?: NationalCalendarAuditAction;
  actorId?: string;
  date?: string;
  occurredFrom?: string;
  occurredTo?: string;
  page: number;
  size: number;
  year: number;
}

export interface NationalCalendarAuditEntry {
  action: NationalCalendarAuditAction;
  actorId: string;
  daysAfter: NationalCalendarDay[];
  daysBefore: NationalCalendarDay[] | null;
  id: string;
  occurredAt: string;
  revisionAfter: string;
  revisionBefore: null | string;
  year: number;
}

export interface NationalCalendarAuditPage {
  items: NationalCalendarAuditEntry[];
  page: number;
  size: number;
  total: string;
  totalPages: number;
}
