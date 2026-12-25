import type { BillingDeposit } from '#/api/billing-types';

import { expect, it } from 'vitest';

import { BILLING_ACCESS, canOpenBillingPage } from './access';
import { billingSourceLabel, depositChargeTarget, readPayments } from './forms';

it('仅获缴费状态权限的班主任可开受限学生名单', () => {
  const permissions = [BILLING_ACCESS.status];
  expect(canOpenBillingPage('BillingStudents', permissions)).toBe(true);
  expect(canOpenBillingPage('BillingCharge', permissions)).toBe(false);
  expect(canOpenBillingPage('BillingRecords', permissions)).toBe(false);
  expect(canOpenBillingPage('BillingSettings', permissions)).toBe(false);
});

it('接受内部资金全结清的无渠道支付，拒绝无效金额和重复渠道', () => {
  expect(readPayments([])).toEqual([]);
  expect(readPayments([{ channelId: 'CASH', amount: '5.05' }])).toEqual([
    { channelId: 'CASH', amountCents: '505' },
  ]);
  expect(readPayments([{ channelId: 'CASH', amount: '0' }])).toBeUndefined();
  expect(
    readPayments([{ channelId: 'CASH', amount: '0.005' }]),
  ).toBeUndefined();
  expect(
    readPayments([
      { channelId: 'CASH', amount: '1' },
      { channelId: 'CASH', amount: '2' },
    ]),
  ).toBeUndefined();
});

it('keeps admission deposits under the original source and only transfers to eligible linked students', () => {
  const deposit: BillingDeposit = {
    id: '500',
    version: '1',
    sourceType: 'ADMISSION',
    student: null,
    admission: { id: '200', nicknameAtReceipt: '小满', linkedStudentId: '100' },
    recordId: '501',
    receivedDate: '2026-12-16',
    amountCents: '200000',
    appliedCents: '0',
    refundedCents: '0',
    retainedCents: '0',
    pendingCents: '0',
    remainingCents: '200000',
    availableCents: '200000',
    status: 'OPEN',
    needsAttention: false,
    retentions: [],
    reason: '诚意金',
  };
  expect(billingSourceLabel(deposit)).toBe('新生 #200 · 小满 · 已关联学号 100');
  expect(depositChargeTarget(deposit)).toBe('100');
  expect(
    depositChargeTarget({ ...deposit, applyBlock: 'STUDENT_INELIGIBLE' }),
  ).toBeUndefined();
  expect(
    depositChargeTarget({ ...deposit, availableCents: '0' }),
  ).toBeUndefined();
});
