import { describe, expect, it } from 'vitest';

import { checkSettlement, formatMoney, toMinorUnits } from './money';

describe('收费金额', () => {
  it('精确转换整数分并拒绝超过两位小数', () => {
    expect(toMinorUnits('90071992547409.93')).toBe('9007199254740993');
    expect(toMinorUnits('0')).toBe('0');
    expect(formatMoney('9007199254740993')).toBe('90071992547409.93');
    expect(toMinorUnits('1.001')).toBeNull();
    expect(toMinorUnits('')).toBeNull();
    expect(toMinorUnits('-1')).toBeNull();
  });

  it('阻止少一分和未经同意的多收', () => {
    const input = { due: ['244000'], internal: [], acceptExcess: false };
    expect(checkSettlement({ ...input, external: ['243999'] }).valid).toBe(
      false,
    );
    expect(checkSettlement({ ...input, external: ['250000'] }).valid).toBe(
      false,
    );
    expect(
      checkSettlement({ ...input, external: ['250000'], acceptExcess: true })
        .difference,
    ).toBe(6000n);
  });

  it('接受内部资金全额结清并拒绝超额抵扣', () => {
    const input = { acceptExcess: false, due: ['200000'], external: [] };
    expect(
      checkSettlement({ ...input, internal: ['12000', '188000'] }).valid,
    ).toBe(true);
    expect(checkSettlement({ ...input, internal: ['200001'] }).valid).toBe(
      false,
    );
  });
});
