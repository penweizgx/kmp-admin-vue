import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CAMPUS_ACCESS_CODES,
  CAMPUS_ACCESS_CONTROL,
  evaluateCampusAccess,
  useCampusAccess,
} from './useCampusAccess';

const accessState = vi.hoisted(() => ({
  /** 故意放宽成 `unknown`：要覆盖"拿不到清单"（非数组）这一分支。 */
  accessCodes: [] as unknown,
}));

vi.mock('@vben/stores', () => ({
  useAccessStore: () => accessState,
}));

const ALL_CODES = Object.values(CAMPUS_ACCESS_CODES);

describe('校区权限判定', () => {
  beforeEach(() => {
    accessState.accessCodes = [];
  });

  it('权限码登记处只含 5 个真实 org:node 码，且与后端端点一致', () => {
    expect([...ALL_CODES].toSorted()).toEqual([
      'org:node:config-read',
      'org:node:config-update',
      'org:node:create-campus',
      'org:node:read',
      'org:node:update',
    ]);
    expect(ALL_CODES.every((code) => code.startsWith('org:node:'))).toBe(true);
  });

  it('持有码时对应操作被允许，没持有的码仍然拒绝', () => {
    accessState.accessCodes = [
      CAMPUS_ACCESS_CODES.readCampus,
      CAMPUS_ACCESS_CODES.createCampus,
      CAMPUS_ACCESS_CODES.readCampusConfig,
    ];
    const access = useCampusAccess();

    expect(access.canReadCampus.value).toBe(true);
    expect(access.canCreateCampus.value).toBe(true);
    expect(access.canReadCampusConfig.value).toBe(true);
    // 逐码判定：读配置的码不隐含写配置，读列表的码不隐含改学段
    expect(access.canUpdateCampus.value).toBe(false);
    expect(access.canUpdateCampusConfig.value).toBe(false);
    expect(access.accessCodes.value).toEqual(accessState.accessCodes);
  });

  it('一个码都没有时全部拒绝（fail-closed）', () => {
    const access = useCampusAccess();

    expect(access.canReadCampus.value).toBe(false);
    expect(access.canCreateCampus.value).toBe(false);
    expect(access.canUpdateCampus.value).toBe(false);
    expect(access.canReadCampusConfig.value).toBe(false);
    expect(access.canUpdateCampusConfig.value).toBe(false);
  });

  it('拿不到权限清单时同样拒绝，不因为读不到清单而放行或抛错', () => {
    // 未登录 / 尚未下发 / 被持久化恢复成非数组——三种都按"没有码"处理
    for (const missing of [undefined, null, 'org:node:read']) {
      accessState.accessCodes = missing;
      const access = useCampusAccess();

      expect(access.canReadCampus.value).toBe(false);
      expect(access.canCreateCampus.value).toBe(false);
      expect(access.canReadCampusConfig.value).toBe(false);
      expect(access.accessCodes.value).toEqual([]);
    }
  });

  it('fail-closed 真值表：只有持码才放行', () => {
    expect(evaluateCampusAccess(false, false)).toBe(false);
    expect(evaluateCampusAccess(true, false)).toBe(true);
    // 显式 fail-open 仍可表达（保留给单测与将来需求），但生产常量已关闭
    expect(evaluateCampusAccess(false, true)).toBe(true);
    expect(evaluateCampusAccess(true, true)).toBe(true);
  });

  it('failOpen 从建起就是 false：不给"能点但会 403"的按钮', () => {
    expect(CAMPUS_ACCESS_CONTROL.failOpen).toBe(false);
  });
});
