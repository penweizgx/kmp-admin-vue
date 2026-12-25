import type { AdmissionStage } from '../../api/admissions';

export const ADMISSION_ROUTE = 'EnrollmentAdmissions';
export const STUDENT_DETAIL_ROUTE = 'EnrollmentStudentDetail';
export const ADMISSION_JOURNEY_STATE = 'kmpAdmissionJourney';

export interface AdmissionJourneyScope {
  accountId: string;
  campusId: string;
  employeeId: string;
  tenantId: string;
}

export interface AdmissionJourney {
  admissionId: string;
  campusId: string;
  drawerScroll: number;
  filters: { ageYears?: number; keyword: string; stage?: AdmissionStage };
  listScroll: number;
  notesPage: number;
  page: number;
  rowAction: 'child' | 'view';
  scope: AdmissionJourneyScope;
  sourcePath: string;
  studentId: string;
  token: string;
}

export function sameAdmissionScope(
  a: AdmissionJourneyScope | undefined,
  b: AdmissionJourneyScope,
) {
  return (
    a?.accountId === b.accountId &&
    a.campusId === b.campusId &&
    a.employeeId === b.employeeId &&
    a.tenantId === b.tenantId
  );
}

let journey: AdmissionJourney | undefined;

export function rememberAdmissionJourney(value: AdmissionJourney) {
  journey = value;
}

export function forgetAdmissionJourney(token?: string) {
  if (!token || journey?.token === token) journey = undefined;
}

export function findAdmissionJourney(
  scope: AdmissionJourneyScope | undefined,
  target?: { studentId: string; token: unknown },
) {
  if (
    !journey ||
    journey.campusId !== scope?.campusId ||
    !sameAdmissionScope(scope, journey.scope)
  )
    return;
  if (
    target &&
    (target.token !== journey.token || target.studentId !== journey.studentId)
  )
    return;
  return journey;
}
