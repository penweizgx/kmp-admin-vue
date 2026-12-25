import type { AdmissionCandidate } from './admissions';
import type {
  BillingAudit,
  BillingCampus,
  BillingCatalog,
  BillingClass,
  BillingDeposit,
  BillingDue,
  BillingGap,
  BillingIssue,
  BillingMonthInput,
  BillingMonthRow,
  BillingPageResult,
  BillingPayment,
  BillingPlanInput,
  BillingPlanPreview,
  BillingProfile,
  BillingRateInput,
  BillingReceipt,
  BillingRecord,
  BillingRecordDetail,
  BillingRecordTotals,
  BillingSettingsInput,
  BillingStatus,
  BillingStudent,
  BillingSubjectInput,
  ChargeInput,
  ChargePreview,
  DispositionInput,
  DispositionPreview,
  RecordFilters,
} from './billing-types';
import type { InlineRequestErrorConfig } from './request';

import { requestClient } from './request';

interface Pagination {
  page?: number;
  size?: number;
}

interface StudentFilters extends Pagination {
  keyword?: string;
  clazzId?: string;
}

interface DueFilters extends StudentFilters {
  from?: string;
  to?: string;
  subjectId?: string;
  status?: BillingGap['status'];
}

interface DepositFilters extends Pagination {
  admissionId?: string;
  studentId?: string;
  keyword?: string;
  status?: BillingDeposit['status'];
  from?: string;
  to?: string;
  needsAttention?: boolean;
}

export interface ConfirmedCommand {
  commandId: string;
  confirmed: boolean;
}

interface VersionedCommand extends ConfirmedCommand {
  expectedVersion: string;
}

interface PreviewedCommand extends ConfirmedCommand {
  previewToken: string;
}

const inline: InlineRequestErrorConfig = { showErrorMessage: false };
const base = '/billing/campuses';
const pathId = encodeURIComponent;

export function getBillingCampuses() {
  return requestClient.get<BillingCampus[]>(base, inline);
}

export function billingApi(campus: string) {
  const scope = `${base}/${pathId(campus)}`;
  const read = <T>(path: string, params?: object) =>
    requestClient.get<T>(scope + path, { ...inline, params });
  const post = <T>(path: string, data: object) =>
    requestClient.post<T>(scope + path, data, inline);
  const command = (path: string, data: object) =>
    post<BillingReceipt>(path, data);
  const student = (id: string) => `/students/${pathId(id)}`;
  const deposit = (id: string) => `/deposits/${pathId(id)}`;
  const line = (id: string) => `/lines/${pathId(id)}`;
  const month = (key: string) => `/months/${pathId(key)}`;

  return {
    classes: () => read<BillingClass[]>('/clazzes'),
    terms: () =>
      read<{ id: string; name: string; startDate: string; endDate: string }[]>(
        '/terms',
      ),
    students: (params: StudentFilters & { departed?: boolean }) =>
      read<BillingPageResult<BillingStudent>>('/students', params),
    statuses: (params: StudentFilters) =>
      read<BillingPageResult<BillingStatus>>('/payment-statuses', params),
    catalog: () => read<BillingCatalog>('/catalog'),
    profile: (id: string) => read<BillingProfile>(student(id)),
    dues: (params: DueFilters) =>
      read<
        BillingPageResult<BillingDue> & {
          summary: Record<BillingGap['status'], number>;
        }
      >('/dues', params),
    saveSettings: (data: BillingSettingsInput & VersionedCommand) =>
      command('/settings', data),
    saveSubject: (
      data: BillingSubjectInput &
        ConfirmedCommand & { id?: string; expectedVersion?: string },
    ) => command('/subjects', data),
    saveRate: (
      data: BillingRateInput &
        ConfirmedCommand & { id?: string; expectedVersion?: string },
    ) => command('/rates', data),
    previewPlans: (data: BillingPlanInput) =>
      post<BillingPlanPreview>('/plans/preview', data),
    savePlans: (
      data: BillingPlanInput & { commandId: string; previewToken: string },
    ) => command('/plans', data),
    clearStudent: (id: string, data: VersionedCommand) =>
      command(`${student(id)}/clearance`, data),
    previewCharge: (data: ChargeInput) =>
      post<ChargePreview>('/charges/preview', data),
    saveCharge: (data: ChargeInput & PreviewedCommand) =>
      command('/charges', data),
    previewBatch: (items: ChargeInput[]) =>
      post<{
        items: {
          studentId: string;
          preview?: ChargePreview;
          error?: BillingIssue;
        }[];
      }>('/charges/batch/preview', { items }),
    saveBatch: (items: (ChargeInput & PreviewedCommand)[]) =>
      post<{
        items: {
          studentId: string;
          receipt?: BillingReceipt;
          error?: BillingIssue;
        }[];
      }>('/charges/batch', { items }),
    supplement: (
      id: string,
      data: VersionedCommand & {
        amountCents: string;
        channels: BillingPayment[];
        reason: string;
      },
    ) => command(`${line(id)}/supplement`, data),
    coverage: (
      id: string,
      data: VersionedCommand & { endDate: string; reason: string },
    ) => command(`${line(id)}/coverage`, data),
    depositAdmissions: (params: Pagination & { keyword?: string }) =>
      read<BillingPageResult<AdmissionCandidate & { phone: string }>>(
        '/deposit-admissions',
        params,
      ),
    deposits: (params: DepositFilters) =>
      read<
        BillingPageResult<BillingDeposit> & { remainingTotalCents?: string }
      >('/deposits', params),
    deposit: (id: string) => read<BillingDeposit>(deposit(id)),
    saveDeposit: (
      data: ConfirmedCommand & (
          | { admissionId: string; admissionVersion: string; studentId?: never }
          | { studentId: string; admissionId?: never; admissionVersion?: never }
        ) &
        {
        amountCents: string;
        channels: BillingPayment[];
        reason: string;
      },
    ) => command('/deposits', data),
    requestRetention: (
      id: string,
      data: VersionedCommand & { amountCents: string; reason: string },
    ) => command(`${deposit(id)}/retentions`, data),
    decideRetention: (
      id: string,
      data: VersionedCommand & { approved: boolean; reason: string },
    ) => command(`/retentions/${pathId(id)}/decision`, data),
    previewDisposition: (data: DispositionInput) =>
      post<DispositionPreview>('/dispositions/preview', data),
    saveDisposition: (data: DispositionInput & PreviewedCommand) =>
      command('/dispositions', data),
    monthly: (
      key: string,
      params: StudentFilters & {
        subjectId: string;
        status?: 'ANOMALIES' | BillingMonthRow['status'];
      },
    ) =>
      read<
        BillingPageResult<BillingMonthRow> & {
          summary: Record<BillingMonthRow['status'], number>;
        }
      >(month(key), params),
    previewMonth: (key: string, data: BillingMonthInput) =>
      post<{ previewToken: string; row: BillingMonthRow }>(
        `${month(key)}/preview`,
        data,
      ),
    saveMonth: (key: string, data: BillingMonthInput & PreviewedCommand) =>
      command(month(key), data),
    reconcile: (
      key: string,
      data: VersionedCommand & {
        studentId: string;
        subjectId: string;
        amountCents: string;
        reason: string;
        evidence: string;
        recordId?: string;
      },
    ) => command(`${month(key)}/reconciliations`, data),
    records: (params: Pagination & RecordFilters) =>
      read<BillingPageResult<BillingRecord> & { totals: BillingRecordTotals }>(
        '/records',
        params,
      ),
    record: (id: string) => read<BillingRecordDetail>(`/records/${pathId(id)}`),
    exportRecords: (params: RecordFilters) =>
      requestClient.get<Blob>(`${scope}/records/export`, {
        ...inline,
        params,
        responseReturn: 'body',
        responseType: 'blob',
      }),
    audit: (params: Pagination & { entityId: string }) =>
      read<BillingPageResult<BillingAudit>>('/audit', params),
    receipt: (id: string) =>
      read<BillingReceipt | null>(`/receipts/${pathId(id)}`),
  };
}

export type BillingApi = ReturnType<typeof billingApi>;
