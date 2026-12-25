import type { ChargePreview } from '#/api/billing-types';

import { expect, it } from 'vitest';

import {
  matchesChargeReceipt,
  sameChargeTerms,
  servicePeriod,
} from './charge-review';
const line = {
  subjectId: '2',
  subjectName: '保教',
  rateId: '3',
  rateName: '普通',
  startDate: '2026-03-01',
  endDate: '2026-03-31',
  amountCents: '100',
  suggestedCents: '100',
  externalCents: '100',
  balanceCents: '0',
  depositCents: '0',
};
const quote: ChargePreview = {
  lines: [line],
  dueCents: '100',
  externalCents: '100',
  balanceCents: '0',
  depositCents: '0',
  receivedCents: '0',
  differenceCents: '-100',
  overpaymentCents: '0',
  previewToken: 'a',
  warnings: [],
};
it('同金额仍要检查收费期间和新增警告，录入渠道后允许重新获取令牌', () => {
  expect(
    sameChargeTerms(quote, {
      ...quote,
      previewToken: 'b',
      receivedCents: '100',
      differenceCents: '0',
    }),
  ).toBe(true);
  expect(
    sameChargeTerms(quote, {
      ...quote,
      lines: [{ ...line, endDate: '2026-03-30' }],
    }),
  ).toBe(false);
  expect(
    sameChargeTerms(quote, { ...quote, warnings: [{ reason: '重复购买' }] }),
  ).toBe(false);
  expect(servicePeriod(line)).toBe('2026-03-01 至 2026-03-31');
  expect(servicePeriod({ ...line, startDate: null, quantity: 3 })).toBe(
    '数量 3',
  );
});
it('原收费回执按命令动作和编号识别', () => {
  const receipt = {
    commandId: 'abc',
    action: 'RECORD_CHARGE',
    entityId: '2',
    version: '0',
    committedAt: '2026-03-01',
  };
  expect(matchesChargeReceipt(receipt, 'abc')).toBe(true);
  expect(matchesChargeReceipt(receipt, 'xyz')).toBe(false);
  expect(matchesChargeReceipt({ ...receipt, action: 'CHARGE' }, 'abc')).toBe(
    false,
  );
});
