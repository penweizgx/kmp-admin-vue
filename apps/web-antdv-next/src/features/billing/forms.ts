import type {
  BillingDeposit,
  BillingPayment,
  BillingSource,
} from '#/api/billing-types';

import { toMinorUnits } from './money';

export function readPayments(rows: { channelId?: string; amount: string }[]) {
  const payments: BillingPayment[] = [];
  for (const { channelId, amount } of rows) {
    const amountCents = toMinorUnits(amount);
    if (
      !channelId ||
      amountCents === null ||
      BigInt(amountCents) <= 0n ||
      payments.some((payment) => payment.channelId === channelId)
    )
      return;
    payments.push({ channelId, amountCents });
  }
  return payments;
}

export function positiveCents(amount: string) {
  const cents = toMinorUnits(amount);
  return cents !== null && BigInt(cents) > 0n ? cents : undefined;
}

export function studentLabel(student: {
  name: string;
  studentNo: string;
  clazzName?: null | string;
}) {
  return [student.name, student.studentNo, student.clazzName]
    .filter(Boolean)
    .join(' · ');
}

export const PERIOD_MODES = [
  { value: 'FULL', label: '整月' },
  { value: 'HALF', label: '半月' },
  { value: 'ATTENDANCE_DAYS', label: '按应出勤日折算' },
  { value: 'MANUAL', label: '人工填额' },
];

export const GAP_STATES = {
  NEVER_PAID: '从未缴',
  GAP: '漏缴',
  DUE: '到期',
  SOON: '即将到期',
};

export const PAYMENT_STATES = {
  PAID: '已缴',
  DUE: '到期',
  UNPAID: '未缴',
  NOT_REQUIRED: '无需缴费',
  UNASSIGNED: '未配置',
};

export function billingSourceLabel(source: BillingSource) {
  if (source.sourceType === 'ADMISSION') {
    const { id, nicknameAtReceipt, linkedStudentId } = source.admission;
    return [
      `新生 #${id}`,
      nicknameAtReceipt,
      linkedStudentId ? `已关联学号 ${linkedStudentId}` : undefined,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return studentLabel(source.student);
}

export function depositChargeTarget(deposit: BillingDeposit) {
  if (deposit.applyBlock || BigInt(deposit.availableCents) <= 0n)
    return undefined;
  return deposit.sourceType === 'ADMISSION'
    ? (deposit.admission.linkedStudentId ?? undefined)
    : deposit.student.id;
}
