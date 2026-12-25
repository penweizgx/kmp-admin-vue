import type {
  AdmissionAge,
  AdmissionCandidate,
  AdmissionStage,
} from '#/api/admissions';
import type { DuplicateLeftHint } from '#/api/enrollment-utils';

import { pickApiResponse } from '#/api/types';
import { BILLING_ACCESS } from '#/features/billing/access';
import { $t } from '#/locales';

export const admissionStages = [
  'PHONE',
  'VISIT',
  'INTENT',
  'LOST',
  'ENROLLED',
] as const;
export const stageLabel = (stage: AdmissionStage) =>
  $t(`admissions.stage.${stage}`);
export const displayCandidate = ({
  id,
  nickname,
}: Pick<AdmissionCandidate, 'id'> & {
  nickname?: null | string;
}) => (nickname ? `${nickname} #${id}` : $t('admissions.unnamed', { id }));
export const displayAge = (age: AdmissionAge) =>
  $t(`admissions.age.${age.basis}.${age.months ? 'months' : 'years'}`, {
    years: age.years,
    months: age.months,
  });

export function phoneKey(phone: string) {
  return phone.trim().replaceAll(/[\s()（）-]/g, '');
}

export function guardianPhones(phones: (string | undefined)[]) {
  return [
    ...new Set(
      phones
        .map((phone) => phone?.trim() ?? '')
        .filter((phone) => /^1[3-9]\d{9}$/.test(phone)),
    ),
  ].toSorted();
}

export function studentMatchParams(phones: string[], page = 0) {
  const params = new URLSearchParams({
    purpose: 'STUDENT',
    page: String(page),
  });
  for (const phone of phones) params.append('phone', phone);
  return params;
}

export function bookingDecision(
  selected: string | undefined,
  ready: boolean,
  hasCandidates: boolean,
) {
  if (selected === 'skip') return 'standalone';
  if (!ready || (hasCandidates && !selected)) return 'blocked';
  return selected ? 'associate' : 'standalone';
}

export function admissionError(error: unknown) {
  const response = pickApiResponse(error);
  const code = Number(response?.code);
  return $t(
    code >= 51_001 && code <= 51_008
      ? `admissions.error.${code}`
      : 'admissions.error.generic',
  );
}

export function admissionConflict(error: unknown) {
  return [51_003, 51_004, 51_005, 51_006].includes(
    Number(pickApiResponse(error)?.code),
  );
}

export function admissionCommandReused(error: unknown) {
  return Number(pickApiResponse(error)?.code) === 51_008;
}

export function admissionAccessDenied(error: unknown) {
  return (
    admissionStatus(error) === 403 ||
    Number(pickApiResponse(error)?.code) === 403
  );
}

function admissionStatus(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status;
}

export function admissionRejected(error: unknown) {
  const status = admissionStatus(error);
  const code = Number(pickApiResponse(error)?.code);
  if (status !== undefined && status >= 500) return false;
  return (
    (status !== undefined && status >= 400 && status < 500) ||
    (code >= 400 && code < 500) ||
    (code >= 10_000 && code < 100_000)
  );
}

export interface RegistrationOutcome {
  admission?: Pick<
    AdmissionCandidate,
    'campusId' | 'campusName' | 'id' | 'nickname'
  >;
  created: boolean;
  duplicateLeftHint?: DuplicateLeftHint | null;
  origin: 'ADMISSION' | 'STUDENT';
  studentId: string;
  studentName: string;
}

export function hasChargeAccess(permissions: readonly string[]) {
  return (
    permissions.includes(BILLING_ACCESS.campusRead) &&
    permissions.includes(BILLING_ACCESS.charge)
  );
}
