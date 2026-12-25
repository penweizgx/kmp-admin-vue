import { describe, expect, it } from 'vitest';

import {
  classifyRosterError,
  echoedAsOfDate,
  effectiveEndDateText,
  rosterCounts,
  shouldOfferRetry,
} from './roster-logic';

describe('名册区块的失败分类', () => {
  it('403 归为权限不足，20002 归为班级不存在', () => {
    expect(classifyRosterError(403)).toBe('denied');
    expect(classifyRosterError(20_002)).toBe('notFound');
  });

  it('网络错误与未识别码归为未知失败（唯一该给重试的一类）', () => {
    expect(classifyRosterError(undefined)).toBe('unknown');
    expect(classifyRosterError(500)).toBe('unknown');
    expect(classifyRosterError(90_001)).toBe('unknown');
  });

  it('只有未知失败才提供重试：权限不足与班级不存在重试多少次都一样', () => {
    expect(shouldOfferRetry('unknown')).toBe(true);
    expect(shouldOfferRetry('denied')).toBe(false);
    expect(shouldOfferRetry('notFound')).toBe(false);
  });
});

describe('名册的时点回显', () => {
  it('回显服务端给的 asOfDate（未传时 = 业务今天）', () => {
    expect(echoedAsOfDate('2026-10-11')).toBe('2026-10-11');
  });

  it('服务端没回显时不给本地今天顶替（时区可能不同，会是个错答案）', () => {
    expect(echoedAsOfDate(null)).toBeUndefined();
    expect(echoedAsOfDate('  ')).toBeUndefined();
    expect(echoedAsOfDate(undefined)).toBeUndefined();
  });
});

describe('名册计数与结束日', () => {
  it('主班与辅助班分开返回，绝不合并成总数', () => {
    const counts = rosterCounts({ auxiliaryCount: 3, primaryCount: 5 });

    expect(counts).toEqual({ auxiliary: 3, primary: 5 });
    // 🔴 这条断言本身就是纪律：两个计数不得被合成一个数
    expect(Object.keys(counts).toSorted()).toEqual(['auxiliary', 'primary']);
  });

  it('有效结束日为空时给占位，不填哨兵日期', () => {
    expect(effectiveEndDateText('2027-02-05')).toBe('2027-02-05');
    expect(effectiveEndDateText(null)).toBe('—');
    expect(effectiveEndDateText(undefined)).toBe('—');
  });
});
