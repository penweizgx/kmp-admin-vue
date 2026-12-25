import type { BillingMonthRow } from '#/api/billing-types';

import { expect, it } from 'vitest';

import { monthDifference, unchangedMonth } from './month-review';

const row = {
  student: { id: '1', studentNo: '01', name: '林禾', departed: false },
  subjectId: '2',
  month: '2026-03',
  version: '1',
  status: 'PENDING',
  source: 'MANUAL',
  lineId: '3',
  suggestedCents: '10000',
  processedCents: '0',
  resolvedCents: '0',
  deltaCents: '10000',
  remainingDeltaCents: '10000',
} satisfies BillingMonthRow;
it('差额以接口剩余金额为准，区分未核定、零和部分核差', () => {
  expect(monthDifference({ status: 'UNARCHIVED' })).toBe('尚未核定');
  expect(monthDifference({ ...row, deltaCents: '0' })).toBe('无差额');
  expect(
    monthDifference({
      ...row,
      status: 'RECONCILE',
      deltaCents: '-10000',
      remainingDeltaCents: '2500',
    }),
  ).toBe('待核差 25.00');
  expect(monthDifference(row)).toBe('待补处理 100.00');
});
it('继续核对时不得复用过期、错人或错月的选中项', () => {
  expect(unchangedMonth(row, { ...row })).toBe(true);
  expect(unchangedMonth(row)).toBe(false);
  for (const patch of [
    { version: '2' },
    { student: { ...row.student, id: '9' } },
    { month: '2026-02' },
    { subjectId: '9' },
    { lineId: '4' },
    { suggestedCents: '9999' },
    { processedCents: '500' },
    { remainingDeltaCents: '200' },
  ])
    expect(unchangedMonth(row, { ...row, ...patch })).toBe(false);
});
