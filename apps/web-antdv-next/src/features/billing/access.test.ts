import { expect, it } from 'vitest';

import { BILLING_ACCESS, currentBillingCampus } from './access';

it('工作台与收费页只读顶部指定的校区，无权限时不回退到其他授权校区', () => {
  const campus = {
    id: '1',
    name: '一校',
    timeZone: 'Asia/Shanghai',
    today: '2026-12-01',
    permissions: [BILLING_ACCESS.record],
  };
  const branch = {
    ...campus,
    id: '2',
    name: '二校',
    permissions: [BILLING_ACCESS.settings],
  };
  const choices = [campus, branch];
  expect(currentBillingCampus(choices, '2')).toBe(branch);
  expect(currentBillingCampus(choices, '2', 'BillingSettings')).toBe(branch);
  expect(currentBillingCampus(choices, '2', 'BillingRecords')).toBeUndefined();
  expect(currentBillingCampus(choices, '3')).toBeUndefined();
  expect(currentBillingCampus(choices, '')).toBeUndefined();
});
