import type { AdmissionJourneyScope } from './admission-journey';

import { sameAdmissionScope } from './admission-journey';

export const GUARDIAN_ROUTE = 'EnrollmentGuardianSearch';
export const GUARDIAN_STATE = 'kmpGuardianJourney';

interface GuardianJourney {
  phone: string;
  page: number;
  studentId: string;
  token: string;
  scope: AdmissionJourneyScope;
}

let source: GuardianJourney | undefined;

export function rememberGuardianJourney(journey: GuardianJourney) {
  source = journey;
}

export function findGuardianJourney(scope: AdmissionJourneyScope | undefined) {
  return source && sameAdmissionScope(scope, source.scope) ? source : undefined;
}

export function forgetGuardianJourney() {
  source = undefined;
}
