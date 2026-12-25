import { computed } from 'vue';

import { useAccessStore } from '@vben/stores';

/** 角色权限统一声明；读取与写入权限分别判断，缺码即拒绝。 */
export const ROLE_ACCESS_CODES = {
  manageRole: 'identity:role:manage',
  readRole: 'identity:role:read',
} as const;

export const ROLE_ACCESS_CONTROL = {
  /** 后端已接线，见上面的说明；拿不到码就是真的不能做。 */
  failOpen: false,
} as const;

export type RoleAccessCode =
  (typeof ROLE_ACCESS_CODES)[keyof typeof ROLE_ACCESS_CODES];

/** 纯判定入口，便于单测覆盖 fail-open / fail-closed 两种口径。 */
export function evaluateRoleAccess(
  hasCode: boolean,
  failOpen: boolean = ROLE_ACCESS_CONTROL.failOpen,
): boolean {
  return failOpen || hasCode;
}

/**
 * 权限码 → 布尔。
 *
 * **不做菜单级过滤**：后端动态菜单未接入，路由仍静态注册。
 */
export function useRoleAccess() {
  const accessStore = useAccessStore();

  const accessCodes = computed(() => accessStore.accessCodes);

  function granted(code: RoleAccessCode): boolean {
    return evaluateRoleAccess(accessCodes.value.includes(code));
  }

  const canReadRole = computed(() => granted(ROLE_ACCESS_CODES.readRole));
  const canManageRole = computed(() => granted(ROLE_ACCESS_CODES.manageRole));

  return { accessCodes, canManageRole, canReadRole };
}
