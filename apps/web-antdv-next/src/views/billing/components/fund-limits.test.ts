import { expect, it } from 'vitest';

import {
  monthDispositionAmount,
  nextBusinessDay,
  withinFundLimit,
} from './fund-limits';

it('同时限制原收费行与所选月份的额度', () => {
  expect(withinFundLimit('3334', '70000', '3333')).toBe(false);
  expect(withinFundLimit('3333', '70000', '3333')).toBe(true);
  expect(withinFundLimit('1', '0', '3333')).toBe(false);
});

it('按整数分计算人工月度未结差额', () => {
  expect(monthDispositionAmount('9007199254740993', '9007199254740992')).toBe(
    '1',
  );
  expect(monthDispositionAmount('6000', '10000')).toBeUndefined();
});

it('以当地业务日的日历日期计算续费起日', () => {
  expect(nextBusinessDay('2028-02-29')).toBe('2028-03-01');
  expect(nextBusinessDay('2026-12-31')).toBe('2027-01-01');
});
