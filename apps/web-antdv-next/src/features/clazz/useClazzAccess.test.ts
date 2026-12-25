import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CAMPUS_ACCESS_CODES } from '../campus/useCampusAccess';
import {
  CLAZZ_ACCESS_CODES,
  CLAZZ_ACCESS_CONTROL,
  CLAZZ_CAMPUS_READ_CODE,
  evaluateClazzAccess,
  useClazzAccess,
} from './useClazzAccess';

const accessState = vi.hoisted(() => ({
  /** 故意放宽成 `unknown`：要覆盖"拿不到清单"（非数组）这一分支。 */
  accessCodes: [] as unknown,
}));

vi.mock('@vben/stores', () => ({
  useAccessStore: () => accessState,
}));

const ALL_CODES = Object.values(CLAZZ_ACCESS_CODES);

describe('学期与班级权限判定', () => {
  beforeEach(() => {
    accessState.accessCodes = [];
  });

  it('权限码登记处只含六个真实码，且全部落在 term/clazz 两个命名空间', () => {
    expect([...ALL_CODES].toSorted()).toEqual([
      'org:clazz:close',
      'org:clazz:open',
      'org:clazz:read',
      'org:clazz:update',
      'org:term:manage',
      'org:term:read',
    ]);
    expect(
      ALL_CODES.every(
        (code) => code.startsWith('org:clazz:') || code.startsWith('org:term:'),
      ),
    ).toBe(true);
  });

  it('后端不存在的 org:clazz:manage 不在登记处', () => {
    expect(ALL_CODES).not.toContain('org:clazz:manage');
  });

  it('持有码时对应操作被允许，且保留原始码集合', () => {
    accessState.accessCodes = [
      CLAZZ_ACCESS_CODES.readClazz,
      CLAZZ_ACCESS_CODES.openClazz,
      CLAZZ_ACCESS_CODES.readTerm,
    ];
    const access = useClazzAccess();

    expect(access.canReadClazz.value).toBe(true);
    expect(access.canOpenClazz.value).toBe(true);
    expect(access.canReadTerm.value).toBe(true);
    // 没持有的码仍然拒绝：逐码判定，不互相放行
    expect(access.canUpdateClazz.value).toBe(false);
    expect(access.canCloseClazz.value).toBe(false);
    expect(access.canManageTerm.value).toBe(false);
    expect(access.accessCodes.value).toEqual(accessState.accessCodes);
  });

  it('一个码都没有时全部拒绝（fail-closed）', () => {
    const access = useClazzAccess();

    expect(access.canReadTerm.value).toBe(false);
    expect(access.canManageTerm.value).toBe(false);
    expect(access.canReadClazz.value).toBe(false);
    expect(access.canOpenClazz.value).toBe(false);
    expect(access.canUpdateClazz.value).toBe(false);
    expect(access.canCloseClazz.value).toBe(false);
  });

  it('拿不到权限清单时同样拒绝，不因为读不到清单而放行或抛错', () => {
    // 未登录 / 尚未下发 / 被持久化恢复成非数组——三种都按"没有码"处理
    for (const missing of [undefined, null, 'org:clazz:read']) {
      accessState.accessCodes = missing;
      const access = useClazzAccess();

      expect(access.canReadClazz.value).toBe(false);
      expect(access.canOpenClazz.value).toBe(false);
      expect(access.accessCodes.value).toEqual([]);
    }
  });

  it('fail-closed 真值表：只有持码才放行', () => {
    expect(evaluateClazzAccess(false, false)).toBe(false);
    expect(evaluateClazzAccess(true, false)).toBe(true);
    // 显式 fail-open 仍可表达（保留给单测与将来需求），但生产常量已关闭
    expect(evaluateClazzAccess(false, true)).toBe(true);
    expect(evaluateClazzAccess(true, true)).toBe(true);
  });

  it('failOpen 已翻为 false：后端接线后缺码即拒绝', () => {
    expect(CLAZZ_ACCESS_CONTROL.failOpen).toBe(false);
  });

  it('校区下拉的读码引用校区模块的登记处，不在本文件复制字面量', () => {
    // 同一个码两处登记迟早漂移：班级侧只引用校区模块登记的那一个常量
    expect(CLAZZ_CAMPUS_READ_CODE).toBe('org:node:read');
    expect(CLAZZ_CAMPUS_READ_CODE).toBe(CAMPUS_ACCESS_CODES.readCampus);
  });

  it('持读码时三个读入口全部放行：学期 / 班级 / 校区下拉', () => {
    accessState.accessCodes = [
      CLAZZ_ACCESS_CODES.readTerm,
      CLAZZ_ACCESS_CODES.readClazz,
      CLAZZ_CAMPUS_READ_CODE,
    ];
    const access = useClazzAccess();

    // 「有没有码 → 能不能做」：三个读请求（T1/T2、T7/T8、T5）都可以发
    expect(access.canReadTerm.value).toBe(true);
    expect(access.canReadClazz.value).toBe(true);
    expect(access.canReadCampus.value).toBe(true);
    // 读码不隐含任何写权限
    expect(access.canManageTerm.value).toBe(false);
    expect(access.canOpenClazz.value).toBe(false);
    expect(access.canUpdateClazz.value).toBe(false);
    expect(access.canCloseClazz.value).toBe(false);
  });

  it('缺哪个读码就拒绝哪个读入口，逐码判定不互相放行', () => {
    // 只有班级读码：学期下拉（T1）与校区下拉（T5）都必须拒绝，否则会各自吃一次 403
    accessState.accessCodes = [CLAZZ_ACCESS_CODES.readClazz];
    let access = useClazzAccess();
    expect(access.canReadClazz.value).toBe(true);
    expect(access.canReadTerm.value).toBe(false);
    expect(access.canReadCampus.value).toBe(false);

    // 只有学期读码：班级列表（T7/T8）与校区下拉（T5）必须拒绝
    accessState.accessCodes = [CLAZZ_ACCESS_CODES.readTerm];
    access = useClazzAccess();
    expect(access.canReadTerm.value).toBe(true);
    expect(access.canReadClazz.value).toBe(false);
    expect(access.canReadCampus.value).toBe(false);

    // 只有校区读码：学期与班级的读入口都必须拒绝
    accessState.accessCodes = [CLAZZ_CAMPUS_READ_CODE];
    access = useClazzAccess();
    expect(access.canReadCampus.value).toBe(true);
    expect(access.canReadTerm.value).toBe(false);
    expect(access.canReadClazz.value).toBe(false);
  });

  it('拿不到权限清单时三个读入口同样拒绝（fail-closed）', () => {
    // 未登录 / 尚未下发 / 持久化恢复成非数组——三种都按"没有码"处理，不放行也不抛错
    for (const missing of [undefined, null, 'org:clazz:read']) {
      accessState.accessCodes = missing;
      const access = useClazzAccess();

      expect(access.canReadTerm.value).toBe(false);
      expect(access.canReadClazz.value).toBe(false);
      expect(access.canReadCampus.value).toBe(false);
    }
  });
});
