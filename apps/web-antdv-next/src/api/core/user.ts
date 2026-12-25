import type { UserInfo } from '@vben/types';

import type { AuthApi } from '#/api/core/auth';

import { preferences } from '@vben/preferences';

import { getAccountInfoApi } from '#/api/core/auth';

/**
 * 把后端账号信息映射成前端的 `UserInfo`
 *
 * 后端对"人"有两层区分要注意：**账号只解决登录认证**，租户里的"人"是**员工**。
 * 因此显示名优先取当前租户内的员工姓名（`currentTenant.employeeName`），
 * 未选租户时回落到手机号。
 */
function accountToUserInfo(account: AuthApi.AccountInfo): UserInfo {
  const { currentTenant } = account;

  return {
    avatar: preferences.app.defaultAvatar,
    desc: account.email || account.phone,
    homePath: preferences.app.defaultHomePath,
    realName: currentTenant?.employeeName || account.phone,
    // 后端没有"前端路由用的角色"这套概念，权限一律由权限码（accessCodes）驱动。
    // **一处有意的例外**：平台管理员映射成一个角色 `platform-admin`，
    // 因为 `accessMode: 'frontend'` 的路由过滤只看 `roles`（`meta.authority` 用 roles 匹配），
    // 那是"菜单/路由是否静态生成"的开关，**不是安全边界**——
    // 真正的边界始终是后端每个平台级端点上的 `@PreAuthorize`（非平台管理员拿到 403）。
    roles: account.platformAdmin ? ['platform-admin'] : [],
    token: '',
    userId: account.accountId,
    username: account.phone,
  };
}

/**
 * 获取用户信息（账号信息 + 工作空间 + 本租户身份与权限码）
 */
export async function getUserInfoApi() {
  return accountToUserInfo(await getAccountInfoApi());
}

export { accountToUserInfo };
