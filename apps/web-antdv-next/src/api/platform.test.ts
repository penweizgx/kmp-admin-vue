import { beforeEach, describe, expect, it, vi } from 'vitest';

import enPage from '../locales/langs/en-US/page.json';
import zhPage from '../locales/langs/zh-CN/page.json';
import {
  evaluatePlatformAccess,
  PLATFORM_ACCESS_CODES,
  PLATFORM_ACCESS_CONTROL,
  shouldRequestTenantList,
  usePlatformAccess,
} from '../views/platform/tenants/composables/usePlatformAccess';
import {
  countOnboardingSteps,
  isOnboardingReady,
  resolveOnboardingStepStateColor,
  resolveOnboardingStepStateKey,
  resolveOnboardingStepStates,
  resolveTenantStatusColor,
  resolveTenantStatusKey,
  UNKNOWN_TENANT_STATUS_KEY,
} from './platform-utils';

/**
 * 权限清单从这里读：**故意放宽成 `unknown`**，要覆盖"拿不到清单"（非数组）这一分支。
 * 用 `vi.hoisted` 是因为 `vi.mock` 的工厂会被提升到 import 之前。
 */
const accessState = vi.hoisted(() => ({
  accessCodes: [] as unknown,
  platformAccessCodes: [] as unknown,
}));

vi.mock('@vben/stores', () => ({
  useAccessStore: () => accessState,
}));

const ALL_CODES = Object.values(PLATFORM_ACCESS_CODES);

/**
 * 读 i18n 文案，按完整键（`page.platform.xxx`）取节点（缺失即 undefined）
 *
 * ⚠️ 两点都要注意：
 * - 直接 import JSON 而不是读文件：用例要能在任意工作目录下跑；
 * - 文件名就是顶层命名空间（`loadLocalesMapFromDir` 把 `page.json` 挂在 `page` 下），
 *   所以**第一段要丢掉**，从 `platform` 开始找。
 */
function localeNode(lang: 'en-US' | 'zh-CN', key: string): unknown {
  let node: unknown = lang === 'zh-CN' ? zhPage : enPage;
  // 第一段是文件名（`page`），从第二段（`platform`）开始逐层往下找
  for (const part of key.split('.').slice(1)) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

describe('租户状态 → 文案键与标签颜色', () => {
  it('四种状态各有自己的文案键，两两不同', () => {
    const keys = ['ACTIVE', 'ONBOARDING', 'SUSPENDED', 'CLOSED'].map((status) =>
      resolveTenantStatusKey(status),
    );

    expect(keys).toEqual([
      'page.platform.statusActive',
      'page.platform.statusOnboarding',
      'page.platform.statusSuspended',
      'page.platform.statusClosed',
    ]);
    expect(new Set(keys).size).toBe(4);
  });

  it('状态到颜色的映射把四种状态区分开，且不用红色冒充故障', () => {
    expect(resolveTenantStatusColor('ACTIVE')).toBe('green');
    expect(resolveTenantStatusColor('ONBOARDING')).toBe('blue');
    expect(resolveTenantStatusColor('SUSPENDED')).toBe('orange');
    expect(resolveTenantStatusColor('CLOSED')).toBe('default');

    const colors = ['ACTIVE', 'ONBOARDING', 'SUSPENDED', 'CLOSED'].map(
      (status) => resolveTenantStatusColor(status),
    );
    expect(new Set(colors).size).toBe(4);
    expect(colors).not.toContain('red');
  });

  it('未知 / 缺省取值回落到"未知状态"，不冒充任何一个已知状态', () => {
    for (const value of [undefined, null, '', 'SOMETHING_NEW']) {
      expect(resolveTenantStatusKey(value)).toBe(UNKNOWN_TENANT_STATUS_KEY);
      // CLOSED 也是 default，因此只断言"不占用已知状态的绿色 / 蓝色 / 橙色"
      expect(resolveTenantStatusColor(value)).toBe('default');
    }
  });

  it('状态文案键在中英文案里都存在（不是只加了一边）', () => {
    for (const status of [
      'ACTIVE',
      'ONBOARDING',
      'SUSPENDED',
      'CLOSED',
      'UNKNOWN',
    ]) {
      const key =
        status === 'UNKNOWN'
          ? UNKNOWN_TENANT_STATUS_KEY
          : resolveTenantStatusKey(status);
      expect(typeof localeNode('zh-CN', key)).toBe('string');
      expect(typeof localeNode('en-US', key)).toBe('string');
    }
  });

  it('步骤状态的文案键在中英文案里都存在', () => {
    for (const state of ['failed', 'pending', 'succeeded'] as const) {
      const key = resolveOnboardingStepStateKey(state);
      expect(key).toBe(
        `page.platform.${state === 'succeeded' ? 'reported' : state}`,
      );
      expect(typeof localeNode('zh-CN', key)).toBe('string');
      expect(typeof localeNode('en-US', key)).toBe('string');
    }
  });

  it('步骤状态到颜色的映射：失败红、待办灰、成功绿', () => {
    expect(resolveOnboardingStepStateColor('failed')).toBe('red');
    expect(resolveOnboardingStepStateColor('pending')).toBe('default');
    expect(resolveOnboardingStepStateColor('succeeded')).toBe('green');
  });
});

describe('入驻步骤状态合并', () => {
  it('顺序以必备清单为准，没回报过的是待办', () => {
    const states = resolveOnboardingStepStates({
      reports: [{ ok: true, reportedAt: '2026-10-05T01:00:00Z', step: 'db' }],
      requiredSteps: ['db', 'tables', 'seed'],
    });

    expect(states.map((item) => item.step)).toEqual(['db', 'tables', 'seed']);
    expect(states.map((item) => item.state)).toEqual([
      'succeeded',
      'pending',
      'pending',
    ]);
    expect(states[0]?.reportedAt).toBe('2026-10-05T01:00:00Z');
    expect(states[1]?.reportedAt).toBeNull();
  });

  it('同一步回报多次时以最后一条为准（重试成功后不再显示失败）', () => {
    const states = resolveOnboardingStepStates({
      reports: [
        { message: '连接超时', ok: false, step: 'db' },
        { message: null, ok: true, step: 'db' },
      ],
      requiredSteps: ['db'],
    });

    expect(states[0]?.state).toBe('succeeded');
    expect(states[0]?.message).toBeNull();
  });

  it('回报里不属于必备清单的步骤被忽略，不影响判定', () => {
    const states = resolveOnboardingStepStates({
      reports: [
        { ok: true, step: 'db' },
        { ok: false, message: '无关步骤', step: 'legacy-step' },
      ],
      requiredSteps: ['db'],
    });

    expect(states).toHaveLength(1);
    expect(states[0]?.state).toBe('succeeded');
  });

  it('缺 reports / requiredSteps 时不抛错，只给空结果或全待办', () => {
    expect(resolveOnboardingStepStates({})).toEqual([]);
    expect(
      resolveOnboardingStepStates({ requiredSteps: ['db'] })[0]?.state,
    ).toBe('pending');
  });

  it('每一步都成功才算就绪；有失败或待办都不算', () => {
    const ready = resolveOnboardingStepStates({
      reports: [
        { ok: true, step: 'a' },
        { ok: true, step: 'b' },
      ],
      requiredSteps: ['a', 'b'],
    });
    const failed = resolveOnboardingStepStates({
      reports: [
        { ok: true, step: 'a' },
        { message: '建表失败', ok: false, step: 'b' },
      ],
      requiredSteps: ['a', 'b'],
    });

    expect(isOnboardingReady(ready)).toBe(true);
    expect(isOnboardingReady(failed)).toBe(false);
  });

  it('必备清单为空不算就绪：那是"没拿到清单"，不是"没有步骤要做"', () => {
    expect(isOnboardingReady([])).toBe(false);
  });

  it('统计成功 / 待办 / 失败三态数量', () => {
    const states = resolveOnboardingStepStates({
      reports: [
        { ok: true, step: 'a' },
        { message: '失败', ok: false, step: 'b' },
      ],
      requiredSteps: ['a', 'b', 'c'],
    });

    expect(countOnboardingSteps(states)).toEqual({
      failed: 1,
      pending: 1,
      succeeded: 1,
    });
    expect(countOnboardingSteps([])).toEqual({
      failed: 0,
      pending: 0,
      succeeded: 0,
    });
  });
});

describe('平台权限判定', () => {
  beforeEach(() => {
    accessState.accessCodes = [];
    accessState.platformAccessCodes = [];
  });

  it('登记处只含 6 个真实 platform: 码，与端点一一对应', () => {
    expect([...ALL_CODES].toSorted()).toEqual([
      'platform:onboarding:activate',
      'platform:onboarding:create',
      'platform:onboarding:read',
      'platform:onboarding:report',
      'platform:tenant:detail',
      'platform:tenant:list',
    ]);
  });

  it('持码放行、缺码拒绝，逐码判定不互相放行', () => {
    accessState.platformAccessCodes = [
      PLATFORM_ACCESS_CODES.listTenants,
      PLATFORM_ACCESS_CODES.createOnboarding,
    ];
    const access = usePlatformAccess();

    expect(access.canListTenants.value).toBe(true);
    expect(access.canCreateOnboarding.value).toBe(true);
    // 读清单的码不隐含详情、进度与写操作
    expect(access.canReadTenantDetail.value).toBe(false);
    expect(access.canReadOnboarding.value).toBe(false);
    expect(access.canActivateOnboarding.value).toBe(false);
    expect(access.canReportOnboarding.value).toBe(false);
  });

  it('一个码都没有时全部拒绝（fail-closed：403 不该变成"点了才知道"）', () => {
    const access = usePlatformAccess();

    expect(access.canListTenants.value).toBe(false);
    expect(access.canReadOnboarding.value).toBe(false);
    expect(access.canCreateOnboarding.value).toBe(false);
  });

  it('拿不到权限清单时同样拒绝，不因为读不到清单而放行或抛错', () => {
    for (const missing of [undefined, null, 'platform:tenant:list']) {
      accessState.platformAccessCodes = missing;
      const access = usePlatformAccess();

      expect(access.canListTenants.value).toBe(false);
      expect(access.accessCodes.value).toEqual([]);
    }
  });

  it('平台页只认 platformAccessCodes，不复用租户上下文的 accessCodes', () => {
    // 租户上下文的码里即使混进了平台层码字面量，也不能凭它放行：
    // 两套口径是分开取的（后者来自不带 X-Tenant-Id 的 /identity/me）
    accessState.accessCodes = [PLATFORM_ACCESS_CODES.listTenants];
    accessState.platformAccessCodes = [];
    expect(usePlatformAccess().canListTenants.value).toBe(false);

    accessState.accessCodes = [];
    accessState.platformAccessCodes = [PLATFORM_ACCESS_CODES.listTenants];
    expect(usePlatformAccess().canListTenants.value).toBe(true);
  });

  it('无 platform:tenant:list 时不该发租户清单请求（否则 403 会被读成"没有租户"）', () => {
    expect(shouldRequestTenantList(false)).toBe(false);
    expect(shouldRequestTenantList(true)).toBe(true);
  });

  it('fail-closed 真值表：只有持码才放行；failOpen 从建起就是 false', () => {
    expect(evaluatePlatformAccess(false, false)).toBe(false);
    expect(evaluatePlatformAccess(true, false)).toBe(true);
    // 显式 fail-open 仍可表达，但生产常量必须是关闭的
    expect(evaluatePlatformAccess(false, true)).toBe(true);
    expect(PLATFORM_ACCESS_CONTROL.failOpen).toBe(false);
  });
});
