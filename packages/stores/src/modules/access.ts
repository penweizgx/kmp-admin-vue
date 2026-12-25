import type { RouteRecordRaw } from 'vue-router';

import type { MenuRecordRaw } from '@vben-core/typings';

import { acceptHMRUpdate, defineStore } from 'pinia';

type AccessToken = null | string;

/**
 * 账号可进入的工作空间（租户）
 *
 * 后端在登录/刷新令牌时返回该账号可进入的租户：普通账号是**全部有效员工关系**（一条即自动进入，
 * 多条则由用户选择）；**平台管理员**是全部非 CLOSED 租户——他可以在没有员工关系的租户里工作，
 * 因此员工字段都可能是 `undefined`/`null`。租户**不在令牌里**，而是每次请求通过
 * `X-Tenant-Id` 头携带。
 */
interface TenantWorkspace {
  /**
   * 员工 id（租户内身份）；平台管理员在某租户没有员工身份时缺省
   */
  employeeId?: null | string;
  /**
   * 员工姓名（租户内显示名）；平台管理员在该租户无员工身份时缺省
   */
  employeeName?: null | string;
  /**
   * 该工作空间是否以平台管理员身份进入
   */
  platformAdmin?: boolean;
  /**
   * 租户 id
   */
  tenantId: string;
  /**
   * 租户名称
   */
  tenantName?: string;
  /**
   * 租户状态（`ACTIVE` / `ONBOARDING` / `SUSPENDED` / `CLOSED`）；
   * 普通员工关系路径恒为 `ACTIVE`，平台管理员会拿到非 ACTIVE 的租户
   */
  tenantStatus?: string;
  /**
   * 所属单位名称（总部或校区）；平台管理员在该租户无员工身份时缺省
   */
  unitName?: null | string;
}

interface AccessState {
  /**
   * 权限码
   */
  accessCodes: string[];
  /**
   * 可访问的菜单列表
   */
  accessMenus: MenuRecordRaw[];
  /**
   * 可访问的路由列表
   */
  accessRoutes: RouteRecordRaw[];
  /**
   * 登录 accessToken
   */
  accessToken: AccessToken;
  /**
   * 当前选中的租户 id（请求头 `X-Tenant-Id` 的取值）
   */
  currentTenantId: AccessToken;
  /**
   * 是否已经检查过权限
   */
  isAccessChecked: boolean;
  /**
   * 是否锁屏状态
   */
  isLockScreen: boolean;
  /**
   * 锁屏密码
   */
  lockScreenPassword?: string;
  /**
   * 登录是否过期
   */
  loginExpired: boolean;
  /**
   * **平台层**权限码（只有平台管理员会有，形如 `platform:tenant:list`）
   *
   * 与 `accessCodes` 是两套口径，**不要混用**：
   * - `accessCodes` = "当前租户里能做什么"，来自**带** `X-Tenant-Id` 的 `/api/identity/me`；
   * - `platformAccessCodes` = "平台管理后台能做什么"，来自**不带**租户头的那一次
   *   `/api/identity/me`（平台管理员进租户后，租户口径里永远没有平台层码）。
   *
   * 每次 `loadAccountInfo()` 重取，**刻意不持久化**：身份是每请求现算的，
   * 持久化只会把上一个身份/上一次会话的码留在本地，制造"看起来还有权限"的假象。
   */
  platformAccessCodes: string[];
  /**
   * 本次登录的账号是不是**平台管理员**
   *
   * 它来自 `/api/identity/me`（以及登录响应）：平台管理员可以进入任意非 CLOSED 租户、
   * 且**可以在没有租户上下文时工作**（平台级页面的权限码也只在那种状态下下发），
   * 所以守卫与登录流程都必须能读到它——否则无租户的平台管理员会被当成"进不了任何租户"踢回登录页。
   */
  platformAdmin: boolean;
  /**
   * 登录 accessToken
   */
  refreshToken: AccessToken;
  /**
   * 账号可进入的工作空间（租户）清单
   */
  workspaces: TenantWorkspace[];
}

/**
 * @zh_CN 访问权限相关
 */
export const useAccessStore = defineStore('core-access', {
  actions: {
    /**
     * 清空租户上下文
     *
     * 用于"员工关系已失效"（403 + code 10005）或登出：清掉当前租户后重新让用户选择，
     * 而**不是**去重新登录——令牌本身仍然有效。
     */
    clearTenantContext() {
      this.currentTenantId = null;
    },
    getMenuByPath(path: string) {
      function findMenu(
        menus: MenuRecordRaw[],
        path: string,
      ): MenuRecordRaw | undefined {
        for (const menu of menus) {
          if (menu.path === path) {
            return menu;
          }
          if (menu.children) {
            const matched = findMenu(menu.children, path);
            if (matched) {
              return matched;
            }
          }
        }
      }
      return findMenu(this.accessMenus, path);
    },
    getWorkspace(tenantId: string) {
      return this.workspaces.find((item) => item.tenantId === tenantId);
    },
    lockScreen(password: string) {
      this.isLockScreen = true;
      this.lockScreenPassword = password;
    },
    setAccessCodes(codes: string[]) {
      this.accessCodes = codes;
    },
    setAccessMenus(menus: MenuRecordRaw[]) {
      this.accessMenus = menus;
    },
    setAccessRoutes(routes: RouteRecordRaw[]) {
      this.accessRoutes = routes;
    },
    setAccessToken(token: AccessToken) {
      this.accessToken = token;
    },
    setCurrentTenantId(tenantId: AccessToken) {
      this.currentTenantId = tenantId;
    },
    setIsAccessChecked(isAccessChecked: boolean) {
      this.isAccessChecked = isAccessChecked;
    },
    setLoginExpired(loginExpired: boolean) {
      this.loginExpired = loginExpired;
    },
    /**
     * 记录**平台层**权限码
     *
     * 只应由 `store/auth.ts` 的 `loadAccountInfo()` 写入；非平台管理员一律写空数组，
     * 避免平台管理员登出后把平台层码残留给下一个账号。
     */
    setPlatformAccessCodes(codes: string[]) {
      this.platformAccessCodes = codes;
    },
    /**
     * 记录"本次登录的账号是不是平台管理员"
     *
     * 每次 `loadAccountInfo()` 都要重写一遍（权限与身份都是**每请求现算**的：
     * 后台撤掉管理员身份后，下一次读取就该反映出来），登出/清会话时复位为 false。
     */
    setPlatformAdmin(value: boolean) {
      this.platformAdmin = value;
    },
    setRefreshToken(token: AccessToken) {
      this.refreshToken = token;
    },
    setWorkspaces(workspaces: TenantWorkspace[]) {
      this.workspaces = workspaces;
      // 当前租户已不在清单里（被移出组织/离职）时自动清空，避免带着失效租户继续请求
      if (
        this.currentTenantId &&
        !workspaces.some((item) => item.tenantId === this.currentTenantId)
      ) {
        this.currentTenantId = null;
      }
    },
    unlockScreen() {
      this.isLockScreen = false;
      this.lockScreenPassword = undefined;
    },
  },
  persist: {
    // 持久化
    pick: [
      'accessToken',
      'refreshToken',
      'accessCodes',
      'currentTenantId',
      'workspaces',
      'isLockScreen',
      'lockScreenPassword',
      // 平台管理员身份也要持久化：刷新页面时守卫可能在 `/me` 回来之前就跑起来了，
      // 少了它，无租户的平台管理员会在这一瞬间被当成"进不了任何租户"。
      'platformAdmin',
    ],
  },
  state: (): AccessState => ({
    accessCodes: [],
    accessMenus: [],
    accessRoutes: [],
    accessToken: null,
    currentTenantId: null,
    isAccessChecked: false,
    isLockScreen: false,
    lockScreenPassword: undefined,
    loginExpired: false,
    platformAccessCodes: [],
    platformAdmin: false,
    refreshToken: null,
    workspaces: [],
  }),
});

export type { TenantWorkspace };

// 解决热更新问题
const hot = import.meta.hot;
if (hot) {
  hot.accept(acceptHMRUpdate(useAccessStore, hot));
}
