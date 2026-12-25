import type {
  CalendarDateFact,
  CalendarDateSource,
  CalendarDateState,
  CalendarDateType,
  CampusCalendarDateType,
  NationalCalendarDay,
} from './calendar-types';
import type { InlineRequestErrorConfig } from './request';

import { requestClient } from './request';

const CALENDAR = '/org/calendar/v2';

export type CalendarWeekday = CalendarDateFact['weekday'];

export type CalendarLifecycle = 'ACTIVE' | 'DELETED' | 'INACTIVE';

export interface CalendarCampus {
  campusId: string;
  canManage: boolean;
  canRead: boolean;
  canReadLogs: boolean;
  lifecycle: CalendarLifecycle;
  name: string;
}

export interface CalendarYearPublication {
  published: boolean;
  publishedAt: null | string;
  year: number;
}

export interface CalendarNationalYear extends CalendarYearPublication {
  days: NationalCalendarDay[];
}

export interface CalendarRangeQuery {
  from: string;
  source?: CalendarDateSource;
  state?: CalendarDateState;
  to: string;
  type?: CalendarDateType;
}

export interface CalendarRange {
  days: CalendarDateFact[];
  summary: {
    byState: Partial<Record<CalendarDateState, number>>;
    byType: Partial<Record<CalendarDateType, number>>;
  };
  yearPublications: CalendarYearPublication[];
}

export interface CalendarDayDetail {
  definitionRevision: null | string;
  fact: CalendarDateFact;
  yearPublication: CalendarYearPublication;
}

export interface CampusDateDefinition {
  remark?: null | string;
  type: CampusCalendarDateType;
}

export interface CalendarChangeSelection {
  dates?: string[];
  effectiveStates?: CalendarDateState[];
  from?: string;
  to?: string;
  weekdays?: CalendarWeekday[];
}

export type CalendarChangeAction = 'DELETE' | 'SET';

export interface CalendarChangeDraft {
  action: CalendarChangeAction;
  definition?: CampusDateDefinition;
  expectedDefinitionRevision?: null | string;
  selection: CalendarChangeSelection;
}

export interface CalendarChangePreview {
  businessDate: string;
  changes: {
    after: CalendarDateFact;
    before: CalendarDateFact;
    date: string;
  }[];
  conflicts: string[];
  expiresAt: null | string;
  historicalDates: string[];
  historyConfirmationRequired: boolean;
  overwriteConfirmationRequired: boolean;
  previewToken: null | string;
  selectedDates: string[];
  skippedDates: string[];
}

export interface CalendarChangeConfirmation {
  historyConfirmed: boolean;
  operationReason?: string;
  overwriteConfirmed: boolean;
  previewToken: string;
}

export interface CalendarChangeReceipt {
  batchId: null | string;
  changedCount: number;
  effectiveChangedCount: number;
  skippedCount: number;
}

export type CalendarLogAction = 'CREATE' | 'DELETE' | 'UPDATE';

export interface CalendarLogEntry {
  action: CalendarLogAction;
  actorId: string;
  after: CampusDateDefinition | null;
  batchId: string;
  before: CampusDateDefinition | null;
  campusId: string;
  campusName: string;
  date: string;
  id: string;
  occurredAt: string;
  operationReason: null | string;
}

export interface CalendarLogQuery {
  action?: CalendarLogAction;
  actorId?: string;
  batchId?: string;
  date?: string;
  occurredFrom?: string;
  occurredTo?: string;
  page: number;
  size: number;
}

export interface CalendarLogPage {
  items: CalendarLogEntry[];
  page: number;
  size: number;
  total: string;
}

function config(signal: AbortSignal): InlineRequestErrorConfig {
  return { showErrorMessage: false, signal };
}

function campusPath(campusId: string) {
  return `${CALENDAR}/campuses/${encodeURIComponent(campusId)}`;
}

export function listCalendarCampuses(signal: AbortSignal) {
  return requestClient.get<CalendarCampus[]>(`${CALENDAR}/campuses`, {
    ...config(signal),
    params: { includeAuditOnly: true },
  });
}

export function getCalendarNationalYear(year: number, signal: AbortSignal) {
  return requestClient.get<CalendarNationalYear>(
    `${CALENDAR}/national/years/${year}`,
    config(signal),
  );
}

export function getCalendarRange(
  campusId: string,
  query: CalendarRangeQuery,
  signal: AbortSignal,
) {
  return requestClient.get<CalendarRange>(`${campusPath(campusId)}/days`, {
    ...config(signal),
    params: query,
  });
}

export function getCalendarDay(
  campusId: string,
  date: string,
  signal: AbortSignal,
) {
  return requestClient.get<CalendarDayDetail>(
    `${campusPath(campusId)}/days/${encodeURIComponent(date)}`,
    config(signal),
  );
}

export function previewCalendarChange(
  campusId: string,
  draft: CalendarChangeDraft,
  signal: AbortSignal,
) {
  return requestClient.post<CalendarChangePreview>(
    `${campusPath(campusId)}/changes/preview`,
    draft,
    config(signal),
  );
}

export function confirmCalendarChange(
  campusId: string,
  confirmation: CalendarChangeConfirmation,
  signal: AbortSignal,
) {
  return requestClient.post<CalendarChangeReceipt>(
    `${campusPath(campusId)}/changes/confirm`,
    confirmation,
    config(signal),
  );
}

export function getCalendarLogs(
  campusId: string,
  query: CalendarLogQuery,
  signal: AbortSignal,
) {
  return requestClient.get<CalendarLogPage>(`${campusPath(campusId)}/logs`, {
    ...config(signal),
    params: query,
  });
}
