import { expect, it } from 'vitest';

import {
  naturalBillingMonth,
  nextBillingDay,
  rollingBillingMonth,
} from './periods';

it('自然月和续接期间按校区日期及包含首尾日计算', () => {
  expect(naturalBillingMonth('2028-02-17')).toEqual({
    startDate: '2028-02-01',
    endDate: '2028-02-29',
  });
  expect(naturalBillingMonth('2028-02-17', true).startDate).toBe('2028-02-17');
  expect(nextBillingDay('2026-12-31')).toBe('2027-01-01');
});

it('滚动月包含开始日，月末以目标月最后一日收口', () => {
  expect(rollingBillingMonth('2028-01-31')).toEqual({
    startDate: '2028-01-31',
    endDate: '2028-02-29',
  });
  expect(rollingBillingMonth('2026-12-10').endDate).toBe('2027-01-09');
});
