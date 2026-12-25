import type {
  RegisterStudentRequest,
  RegisterStudentResult,
} from './enrollment';
import type { InlineRequestErrorConfig } from './request';

import { requestClient } from './request';

export type AdmissionStage = 'ENROLLED' | 'INTENT' | 'LOST' | 'PHONE' | 'VISIT';
export type AdmissionInitialStage = Exclude<
  AdmissionStage,
  'ENROLLED' | 'LOST'
>;

export interface AdmissionAge {
  basis: 'BIRTH_MONTH' | 'ESTIMATED_MONTH' | 'ESTIMATED_YEAR';
  months?: number;
  years: number;
}

export interface AdmissionProfile {
  ageMonths?: number;
  ageYears: number;
  area?: string;
  birthMonth?: string;
  nickname?: string;
  phone: string;
  relation?: string;
}

export interface AdmissionCampus {
  id: string;
  name: string;
  permissions: string[];
  timeZone: string;
  today: string;
}

export interface AdmissionCandidate {
  campusId: string;
  campusName: string;
  currentAge: AdmissionAge;
  id: string;
  nickname?: string;
  registeredOn: string;
  stage: AdmissionStage;
  version: string;
}

export interface AdmissionRow extends AdmissionCandidate {
  lastFollowedAt?: string;
  phone: string;
  studentId?: string;
}

export interface AdmissionDetail extends AdmissionRow {
  enrolledAt?: string;
  profile: AdmissionProfile;
  registeredAt: string;
  registeredByName: string;
}

export interface AdmissionNote {
  body: string;
  createdAt: string;
  createdByName: string;
  editedAt?: string;
  editedByName?: string;
  id: string;
  version: string;
}

export interface AdmissionPage<T> {
  items: T[];
  page: number;
  size: number;
  total: number | string;
  totalPages: number | string;
}

interface Command {
  commandId: string;
}
interface Versioned extends Command {
  expectedVersion: string;
}
interface Receipt {
  admissionId: string;
  registration?: RegisterStudentResult;
  stage: AdmissionStage;
  studentId?: string;
  version: string;
}

export type AdmissionBooking = Versioned & { confirmLost?: boolean } & (
    | { existingStudentId: string; origin: 'ADMISSION' }
    | {
        newStudent: Omit<RegisterStudentRequest, 'commandId'>;
        origin: 'ADMISSION' | 'STUDENT';
      }
  );

const path = '/enrollment/admissions';
const detailPath = (id: string) => `${path}/${encodeURIComponent(id)}`;

const inline: InlineRequestErrorConfig = { showErrorMessage: false };
const get = <T>(url: string, params?: object) =>
  requestClient.get<T>(url, { ...inline, params });
const post = <T>(url: string, data: object) =>
  requestClient.post<T>(url, data, inline);

export const admissionApi = {
  campuses: () => get<AdmissionCampus[]>(`${path}/campuses`),
  list: (params: {
    ageYears?: number;
    campusId: string;
    keyword?: string;
    page: number;
    stage?: AdmissionStage;
  }) => get<AdmissionPage<AdmissionRow>>(path, params),
  detail: (id: string) => get<AdmissionDetail>(detailPath(id)),
  notes: (id: string, page: number) =>
    get<AdmissionPage<AdmissionNote>>(`${detailPath(id)}/notes`, { page }),
  matches: (params: URLSearchParams) =>
    get<AdmissionPage<AdmissionCandidate>>(
      `${path}/matches?${params.toString()}`,
    ),
  register: (
    data: Command & {
      campusId: string;
      firstNote?: string;
      profile: AdmissionProfile;
      stage: AdmissionInitialStage;
    },
  ) => post<Receipt>(path, data),
  revise: (id: string, data: Versioned & { profile: AdmissionProfile }) =>
    post<Receipt>(`${detailPath(id)}/revise`, data),
  stage: (
    id: string,
    data: Versioned & { stage: Exclude<AdmissionStage, 'ENROLLED'> },
  ) => post<Receipt>(`${detailPath(id)}/stage`, data),
  addNote: (id: string, data: Command & { body: string }) =>
    post<Receipt>(`${detailPath(id)}/notes`, data),
  reviseNote: (
    id: string,
    noteId: string,
    data: Versioned & { body: string },
  ) =>
    post<Receipt>(
      `${detailPath(id)}/notes/${encodeURIComponent(noteId)}/revise`,
      data,
    ),
  enroll: (id: string, data: AdmissionBooking) =>
    post<Receipt>(`${detailPath(id)}/enroll`, data),
};
