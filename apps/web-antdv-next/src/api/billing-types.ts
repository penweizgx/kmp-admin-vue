export interface BillingPageResult<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
}

export interface BillingIssue {
  reason: string;
  fieldErrors?: Record<string, string>;
  conflictIds?: string[];
}

export interface BillingReceipt {
  commandId: string;
  action: string;
  entityId: string;
  version: string;
  committedAt: string;
}

export interface BillingCampus {
  id: string;
  name: string;
  timeZone: string;
  today: string;
  permissions: string[];
}

export interface BillingClass {
  id: string;
  name: string;
}

export interface BillingStudent {
  id: string;
  studentNo: string;
  name: string;
  clazzId?: null | string;
  clazzName?: null | string;
  enrolledOn?: null | string;
  departedOn?: null | string;
  departed: boolean;
}

export interface BillingStatus {
  id: string;
  studentNo: string;
  name: string;
  clazzId?: null | string;
  clazzName?: null | string;
  subjectId?: null | string;
  subjectName?: null | string;
  status: 'DUE' | 'NOT_REQUIRED' | 'PAID' | 'UNASSIGNED' | 'UNPAID';
}

export type PartialMonthMode = 'ATTENDANCE_DAYS' | 'FULL' | 'HALF' | 'MANUAL';

export interface BillingChannel {
  id: string;
  name: string;
  active: boolean;
}

export interface BillingSettingsInput {
  channels: BillingChannel[];
  renewalNoticeDays: number;
  depositsEnabled: boolean;
  balanceReminder: boolean;
  depositNoticeDays: number;
  partialMonthMode: PartialMonthMode;
}

export interface BillingSettings extends BillingSettingsInput {
  version: string;
  openDepositCount: number;
  openDepositCents: string;
}

export interface BillingRateInput {
  subjectId: string;
  name: string;
  amountCents: string;
  unit: 'DAY' | 'MONTH' | 'PIECE' | 'QUARTER' | 'SET' | 'TERM' | 'TIME';
  dailyRefundCents?: null | string;
  active: boolean;
}

export interface BillingRate extends BillingRateInput {
  id: string;
  version: string;
  usageCount: number;
}

export interface BillingSubjectInput {
  name: string;
  kind: 'QUANTITY' | 'TIME';
  collectionTiming?: 'ADVANCE' | 'AFTER' | null;
  attendanceLinked: boolean;
  leavePolicy?: 'ANY' | 'CONSECUTIVE' | 'MANUAL' | null;
  leaveThresholdDays?: null | number;
  refundMode?: 'FIXED' | 'MANUAL' | 'PRORATED' | null;
  dailyRefundCents?: null | string;
  postChargeMode?: 'ATTENDED_DAYS' | 'FIXED' | 'MANUAL' | null;
  dailyChargeCents?: null | string;
  active: boolean;
}

export interface BillingSubject extends BillingSubjectInput {
  id: string;
  version: string;
  usageCount: number;
  pendingMonthCount: number;
  pendingStudentCount: number;
  affectedMonths: string[];
  rates: BillingRate[];
}

export interface BillingCatalog {
  settings: BillingSettings;
  subjects: BillingSubject[];
}

export interface BillingPeriod {
  startDate: string;
  endDate: string;
}

export interface BillingPlanInput {
  studentIds: string[];
  subjectId: string;
  rateId: string;
  planId?: string;
  startDate?: string;
  endDate?: null | string;
  pauses: BillingPeriod[];
  agreementCents?: null | string;
  agreementReason?: string;
  mode?: 'MISSING_ONLY' | 'REPLACE';
  agreementMode?: 'CLEAR' | 'KEEP' | 'SET';
}

export interface BillingPlan {
  id: string;
  version: string;
  subjectId: string;
  subjectName: string;
  rateId: string;
  rateName: string;
  startDate: string;
  endDate?: null | string;
  pauses: BillingPeriod[];
  agreementCents?: null | string;
  agreementReason?: null | string;
  effectiveCents: string;
  active: boolean;
}

export interface BillingPlanPreview {
  previewToken: string;
  items: {
    student: BillingStudent;
    plan?: BillingPlan | null;
    status: 'ADD' | 'CONFLICT' | 'EDIT' | 'REPLACE' | 'SKIP';
    reason?: null | string;
  }[];
}

export interface BillingGap extends BillingPeriod {
  subjectId: string;
  subjectName: string;
  rateId: string;
  status: 'DUE' | 'GAP' | 'NEVER_PAID' | 'SOON';
  paidThrough?: null | string;
  suggestedCents: string;
}

export interface BillingDue {
  student: BillingStudent;
  gap: BillingGap;
}

export interface BillingProfile {
  student: BillingStudent;
  version: string;
  balanceCents: string;
  balances: { subjectId: string; amountCents: string }[];
  plans: BillingPlan[];
  coverage: BillingLine[];
  records: BillingRecord[];
  gaps: BillingGap[];
  deposits: BillingDeposit[];
  clearance: {
    status: 'ACTIVE' | 'CLEARED' | 'PENDING';
    blockers: {
      type: string;
      id?: null | string;
      amountCents?: null | string;
    }[];
  };
}

export interface BillingPayment {
  channelId: string;
  amountCents: string;
}

export interface DepositAmount {
  depositId: string;
  amountCents: string;
}

export interface ChargeLineInput {
  rateId: string;
  termId?: string;
  startDate?: string;
  endDate?: string;
  quantity?: number;
  amountCents?: string;
  adjustmentReason?: string;
  balanceCents?: string;
  deposits?: DepositAmount[];
  partialMonthMode?: PartialMonthMode;
  reviewMonth?: string;
}

export interface ChargeInput {
  studentId: string;
  lines: ChargeLineInput[];
  channels: BillingPayment[];
  confirmOverpayment?: boolean;
  overpaymentSubjectId?: string;
  confirmGap?: boolean;
  confirmSimilar?: boolean;
}

export interface ChargePreview {
  previewToken: string;
  lines: {
    subjectId: string;
    subjectName: string;
    rateId: string;
    rateName: string;
    suggestedCents: string;
    amountCents: string;
    startDate?: null | string;
    endDate?: null | string;
    quantity?: null | number;
    balanceCents: string;
    depositCents: string;
    externalCents: string;
  }[];
  dueCents: string;
  balanceCents: string;
  depositCents: string;
  externalCents: string;
  receivedCents: string;
  differenceCents: string;
  overpaymentCents: string;
  warnings: BillingIssue[];
  overpaymentSubjectId?: null | string;
}

export interface BillingRetention {
  id: string;
  version: string;
  amountCents: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  reason: string;
  decisionReason?: null | string;
  requestedBy: string;
  decidedBy?: null | string;
}

export type BillingSource =
  | {
      sourceType: 'ADMISSION';
      student?: null;
      admission: {
        id: string;
        nicknameAtReceipt?: null | string;
        linkedStudentId?: null | string;
      };
    }
  | { sourceType?: 'STUDENT'; student: BillingStudent; admission?: null };

export type BillingDeposit = BillingSource & {
  id: string;
  version: string;
  applyBlock?:
    | 'NO_ACCESS'
    | 'NO_AVAILABLE'
    | 'STUDENT_INELIGIBLE'
    | 'UNLINKED'
    | null;
  recordId: string;
  receivedDate: string;
  amountCents: string;
  appliedCents: string;
  refundedCents: string;
  retainedCents: string;
  pendingCents: string;
  remainingCents: string;
  availableCents: string;
  status: 'CLOSED' | 'OPEN' | 'PENDING';
  needsAttention: boolean;
  retentions: BillingRetention[];
  reason: string;
};

export interface DispositionInput {
  source: 'BALANCE' | 'DEPOSIT' | 'LINE';
  sourceId: string;
  kind: 'REFUND' | 'TRANSFER';
  amountCents: string;
  month?: string;
  depositRestores?: DepositAmount[];
  channelId?: string;
  refundDate?: string;
  reason?: string;
  newEndDate?: string;
  subjectId?: string;
}

export interface DispositionPreview {
  previewToken: string;
  remainingCents: string;
  monthRemainingCents?: null | string;
  restoreBalanceCents: string;
  restoreDepositCents: string;
  externalRefundCents: string;
  transferCents: string;
  depositSources: { depositId: string; availableCents: string }[];
  warnings: BillingIssue[];
}

export interface BillingMonthInput {
  studentId: string;
  subjectId: string;
  amountCents: string;
  reason: string;
  evidence: string;
  attendanceDays?: number;
  attendedDays?: number;
  leaveDays?: number;
  refundableDays?: number;
  lineId?: string;
  disposition?: DispositionInput;
}

export interface BillingMonthRow {
  student: BillingStudent;
  subjectId: string;
  month: string;
  version: string;
  source: 'MANUAL' | 'NONE';
  status:
    | 'MISSING_SOURCE'
    | 'NO_ACTION'
    | 'PENDING'
    | 'PROCESSED'
    | 'RECONCILE'
    | 'UNARCHIVED';
  suggestedCents?: null | string;
  processedCents: string;
  deltaCents?: null | string;
  resolvedCents: string;
  remainingDeltaCents?: null | string;
  evidence?: null | string;
  reason?: null | string;
  attendanceDays?: null | number;
  attendedDays?: null | number;
  leaveDays?: null | number;
  refundableDays?: null | number;
  lineId?: null | string;
}

export interface RecordFilters {
  admissionId?: string;
  from?: string;
  to?: string;
  studentId?: string;
  keyword?: string;
  clazzId?: string;
  subjectId?: string;
  channelId?: string;
  operatorId?: string;
  status?: 'VALID' | 'VOID';
}

export type BillingRecord = BillingSource & {
  id: string;
  number: string;
  kind:
    | 'CHARGE'
    | 'DEPOSIT'
    | 'REFUND'
    | 'RETENTION'
    | 'SUPPLEMENT'
    | 'TRANSFER';
  status: 'VALID' | 'VOID';
  businessDate: string;
  committedAt: string;
  operatorId: string;
  operatorName: string;
  amountCents: string;
  receivedCents: string;
  refundedCents: string;
  internalCents: string;
  channels: (BillingPayment & { name: string })[];
  relatedId?: null | string;
};

export interface BillingRecordTotals {
  receivedCents: string;
  refundedCents: string;
  netCents: string;
  internalCents: string;
  subjectCents?: null | string;
  channelReceivedCents?: null | string;
  channelRefundedCents?: null | string;
}

export interface BillingLine {
  id: string;
  recordId: string;
  version: string;
  subjectId: string;
  subjectName: string;
  rateId: string;
  rateName: string;
  amountCents: string;
  suggestedCents: string;
  quantity?: null | number;
  originalStartDate?: null | string;
  originalEndDate?: null | string;
  startDate?: null | string;
  endDate?: null | string;
  adjustmentReason?: null | string;
  supplementCents: string;
  refundCents: string;
  transferCents: string;
  remainingCents: string;
  balanceCents: string;
  restoredBalanceCents: string;
  externalCents: string;
  depositCents: string;
  depositSources: DispositionPreview['depositSources'];
  months: {
    month: string;
    amountCents: string;
    processedCents: string;
    remainingCents: string;
  }[];
}

export interface BillingAudit {
  amountCents?: null | string;
  recordId?: null | string;
  action: string;
  entityId: string;
  operatorId: string;
  operatorName: string;
  committedAt: string;
  reason?: null | string;
  before?: unknown;
  after?: unknown;
}

export type BillingRecordDetail = BillingRecord & {
  lines: BillingLine[];
  relatedIds: string[];
  audit: BillingAudit[];
};
