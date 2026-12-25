import { computed } from 'vue';

import { useAccessStore } from '@vben/stores';

/**
 * 平台管理（租户清单 / 开通入驻）权限码唯一登记处（fail-closed）。
 * 仅读取 `accessStore.platformAccessCodes`（不带租户头的 `/api/identity/me` 下发），与路由 `meta.authority` 分工配合。
 * 详见 docs/frontend/design-notes.md#access-platform
 */
export const PLATFORM_ACCESS_CODES = {
  activateOnboarding: 'platform:onboarding:activate',
  createOnboarding: 'platform:onboarding:create',
  detailTenant: 'platform:tenant:detail',
  listTenants: 'platform:tenant:list',
  readOnboarding: 'platform:onboarding:read',
  reportOnboarding: 'platform:onboarding:report',
} as const;

export const PLATFORM_ACCESS_CONTROL = {
  /** 后端已接线：拿不到码就是真的不能做（见上方说明）。 */
  failOpen: false,
} as const;

export type PlatformAccessCode =
  (typeof PLATFORM_ACCESS_CODES)[keyof typeof PLATFORM_ACCESS_CODES];

/**
 * 纯判定入口，便于单测覆盖 fail-open / fail-closed 两种口径。
 *
 * 语义：`failOpen = false` 时**必须**持有该码；`failOpen = true` 时一律放行
 * （用于后端尚未接线的过渡期，"能拿到码就据此控制，拿不到就不拦"）。
 */
export function evaluatePlatformAccess(
  hasCode: boolean,
  failOpen: boolean = PLATFORM_ACCESS_CONTROL.failOpen,
): boolean {
  return failOpen || hasCode;
}

/**
 * 是否该发"租户清单"请求
 *
 * 单独抽成纯函数，是因为这条判据同时决定两件事：发不发请求、显示"无权限"还是"没有数据"。
 * 写成 `v-if` 里的内联表达式时两个分支很容易走散。
 */
export function shouldRequestTenantList(hasListCode: boolean): boolean {
  return evaluatePlatformAccess(hasListCode);
}

/**
 * 权限清单归一成空数组
 *
 * 来源是**不带 `X-Tenant-Id`** 的 `/api/identity/me` 的 `authorities`
 * （`store/auth.ts` → `accessStore.platformAccessCodes`）——注意**不是**
 * `accessCodes`：后者是"当前租户里的码"，平台管理员进租户后它里面永远没有
 * `platform:*`（租户角色也绑不上平台层码，后端 10015）。
 * 未登录、尚未下发、被恢复成非数组时一律按"一个码都没有"处理：
 * **既不能因为读不到清单而放行，也不能因此抛错**（与 `useCampusAccess.ts` 同口径）。
 */
function toAccessCodes(source: unknown): string[] {
  return Array.isArray(source) ? (source as string[]) : [];
}

/** 权限码 → 布尔；组件只问语义，不出现权限码字面量。 */
export function usePlatformAccess() {
  const accessStore = useAccessStore();

  // 平台层码有独立口径：**不能**读 accessCodes（见文件头与 toAccessCodes 说明）
  const accessCodes = computed(() =>
    toAccessCodes(accessStore.platformAccessCodes),
  );

  function granted(code: PlatformAccessCode): boolean {
    return evaluatePlatformAccess(accessCodes.value.includes(code));
  }

  const canListTenants = computed(() =>
    granted(PLATFORM_ACCESS_CODES.listTenants),
  );
  const canReadTenantDetail = computed(() =>
    granted(PLATFORM_ACCESS_CODES.detailTenant),
  );
  const canCreateOnboarding = computed(() =>
    granted(PLATFORM_ACCESS_CODES.createOnboarding),
  );
  const canReadOnboarding = computed(() =>
    granted(PLATFORM_ACCESS_CODES.readOnboarding),
  );
  const canReportOnboarding = computed(() =>
    granted(PLATFORM_ACCESS_CODES.reportOnboarding),
  );
  const canActivateOnboarding = computed(() =>
    granted(PLATFORM_ACCESS_CODES.activateOnboarding),
  );

  return {
    accessCodes,
    canActivateOnboarding,
    canCreateOnboarding,
    canListTenants,
    canReadOnboarding,
    canReadTenantDetail,
    canReportOnboarding,
  };
}
