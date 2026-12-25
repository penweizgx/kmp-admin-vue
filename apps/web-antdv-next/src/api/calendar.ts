import type {
  NationalCalendarAuditPage,
  NationalCalendarAuditQuery,
  NationalCalendarPublicationPreview,
  NationalCalendarPublicationReceipt,
  NationalCalendarYear,
  ReplaceNationalCalendarDraft,
} from './calendar-types';
import type { InlineRequestErrorConfig } from './request';

import { requestClient } from './request';

const NATIONAL_YEARS = '/platform/calendar/national/years';
const inlineErrors: InlineRequestErrorConfig = { showErrorMessage: false };

export function getNationalCalendarYear(year: number) {
  return requestClient.get<NationalCalendarYear>(
    `${NATIONAL_YEARS}/${year}`,
    inlineErrors,
  );
}

export function replaceNationalCalendarDraft(
  year: number,
  draft: ReplaceNationalCalendarDraft,
) {
  return requestClient.post<NationalCalendarYear>(
    `${NATIONAL_YEARS}/${year}/draft`,
    draft,
    inlineErrors,
  );
}

export function previewNationalCalendarPublication(
  year: number,
  expectedRevision: string,
) {
  return requestClient.post<NationalCalendarPublicationPreview>(
    `${NATIONAL_YEARS}/${year}/publication/preview`,
    { expectedRevision },
    inlineErrors,
  );
}

export function confirmNationalCalendarPublication(
  year: number,
  previewToken: string,
) {
  return requestClient.post<NationalCalendarPublicationReceipt>(
    `${NATIONAL_YEARS}/${year}/publication/confirm`,
    { previewToken, publishConfirmed: true },
    inlineErrors,
  );
}

export function getNationalCalendarAudit(params: NationalCalendarAuditQuery) {
  return requestClient.get<NationalCalendarAuditPage>(
    '/platform/calendar/national/logs',
    { ...inlineErrors, params },
  );
}
