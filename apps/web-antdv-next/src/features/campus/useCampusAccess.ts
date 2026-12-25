import { computed } from 'vue';

import { useAccessStore } from '@vben/stores';

/** 校区及配置权限统一声明；共用组织读取权限的选择器引用这里的定义。 */

export const CAMPUS_ACCESS_CODES = {
  createCampus: 'org:node:create-campus',
  readCampus: 'org:node:read',
  readCampusConfig: 'org:node:config-read',
  updateCampus: 'org:node:update',
  updateCampusConfig: 'org:node:config-update',
} as const;

export const CAMPUS_ACCESS_CONTROL = {
  /**
   * 拿不到权限码时的兜底口径：`false` = **拒绝**（fail-closed），与 clazz 侧同口径。
   *
   * 后端已给全部 org 端点接上 `@PreAuthorize`（kmp3 `73c7968`）：没有对应码的账号调
   * 这些端点会拿到 **403**。fail-open 会给出"按钮可点、点了红 toast 403"的体验，
   * 因此这里从建起就是 `false`：缺码即禁用写入口、不发注定失败的请求。
   */
  failOpen: false,
} as const;

export type CampusAccessCode =
  (typeof CAMPUS_ACCESS_CODES)[keyof typeof CAMPUS_ACCESS_CODES];

/** 纯判定入口，便于单测覆盖 fail-open / fail-closed 两种口径。 */
export function evaluateCampusAccess(
  hasCode: boolean,
  failOpen: boolean = CAMPUS_ACCESS_CONTROL.failOpen,
): boolean {
  return failOpen || hasCode;
}

/**
 * 读取权限清单，并把"清单缺失"归一成空数组。
 *
 * 清单来源是 `/api/identity/me` 的 `authorities`（`store/auth.ts` →
 * `accessStore.accessCodes`）。未登录、尚未下发、被持久化恢复成非数组时一律按
 * "一个码都没有"处理：**既不能因为读不到清单而放行，也不能因此抛错**。
 */
function toAccessCodes(source: unknown): string[] {
  return Array.isArray(source) ? (source as string[]) : [];
}

/**
 * 权限码 → 布尔；组件只问语义（`canCreateCampus` 之类），**不出现权限码字面量**。
 *
 * **不做菜单级过滤**：后端动态菜单未接入，且本仓库 `accessMode` 为 `frontend`
 * （按 `roles` 过滤 `meta.authority`，而 `/api/identity/me` 的 `roles` 恒为空数组）
 * ⇒ 路由仍静态注册、不加 `meta.authority`，否则整组菜单会被滤空。
 */
export function useCampusAccess() {
  const accessStore = useAccessStore();

  const accessCodes = computed(() => toAccessCodes(accessStore.accessCodes));

  function granted(code: CampusAccessCode): boolean {
    return evaluateCampusAccess(accessCodes.value.includes(code));
  }

  /** 看校区列表：没有它连列表请求都不该发（发了就是 403）。 */
  const canReadCampus = computed(() => granted(CAMPUS_ACCESS_CODES.readCampus));
  const canCreateCampus = computed(() =>
    granted(CAMPUS_ACCESS_CODES.createCampus),
  );
  const canUpdateCampus = computed(() =>
    granted(CAMPUS_ACCESS_CODES.updateCampus),
  );
  const canReadCampusConfig = computed(() =>
    granted(CAMPUS_ACCESS_CODES.readCampusConfig),
  );
  const canUpdateCampusConfig = computed(() =>
    granted(CAMPUS_ACCESS_CODES.updateCampusConfig),
  );

  return {
    accessCodes,
    canCreateCampus,
    canReadCampus,
    canReadCampusConfig,
    canUpdateCampus,
    canUpdateCampusConfig,
  };
}
