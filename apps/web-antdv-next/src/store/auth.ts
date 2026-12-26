import type { Recordable, UserInfo } from '@vben/types';

import type { AuthApi } from '#/api';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';
import {
  resetAllStores,
  useAccessStore,
  useTabbarStore,
  useUserStore,
} from '@vben/stores';

import { notification } from 'antdv-next';
import { defineStore } from 'pinia';

import {
  accountToUserInfo,
  getAccountInfoApi,
  getPlatformAccountInfoApi,
  loginApi,
  logoutApi,
} from '#/api';
import {
  resolveDomainTenantId,
  shouldFetchPlatformScope,
} from '#/api/tenant';
import { $t } from '#/locales';
import { SELECT_TENANT_PATH } from '#/router/routes/core';
import { PLATFORM_TENANT_LIST_PATH } from '#/router/routes/modules/platform';
import { WORKSPACE_PATH } from '#/router/workspace-paths';

/**
 * 认证与租户（工作空间）上下文
 *
 * 后端（kmp3）的认证模型有三条口径决定了这里的流程：
 *  1. **登录是平台级的**：`POST /api/auth/login` 请求体里没有租户，返回的 `workspaces`
 *     是该账号全部有效员工关系——空数组 = 还进不了任何租户，一条 = 直接进，多条 = 让用户选；
 *  2. **租户不在令牌里**：选定后由请求拦截器统一附加 `X-Tenant-Id`，所以**切换租户不需要重新登录**；
 *  3. **权限每请求现算**：`authorities` 来自员工持有的角色，撤角色/离职立刻生效，不等令牌过期。
 */
export const useAuthStore = defineStore('auth', () => {
  const accessStore = useAccessStore();
  const userStore = useUserStore();
  const tabbarStore = useTabbarStore();
  const router = useRouter();

  const loginLoading = ref(false);
  const switchingTenant = ref(false);
  const failedTenantId = ref<null | string>(null);
  const openInstitutionPicker = ref(false);

  /**
   * 同步**平台层**权限码（平台管理页专用口径）
   *
   * `/api/identity/me` 的 `authorities` 随 `X-Tenant-Id` 变化：
   * 带租户头 ⇒ 租户层码；不带租户头 ⇒ 平台层码（只有平台管理员有）。
   * 平台管理员一旦进了租户，上面那次 `loadAccountInfo()` 请求带的是租户头，
   * `accessCodes` 里就只剩租户码——平台管理页若复用它，会误判"缺
   * `platform:tenant:list`"（租户角色本来就绑不上平台层码，见 10015）。
   *
   * 所以这里再补一次**不带租户头**的请求，把平台层码单独存进
   * `accessStore.platformAccessCodes`。没有租户上下文时那次请求本身就是平台口径，
   * 直接复用，省一次往返。
   *
   * 取不到时按"没有平台层码"处理（fail-closed，平台管理页显示无权限），
   * 但**不抛出**：不能因为平台层码取不到，把登录 / 切租户整个流程带崩。
   */
  async function syncPlatformAccessCodes(account: AuthApi.AccountInfo) {
    const platformAdmin = account.platformAdmin === true;
    if (!shouldFetchPlatformScope(platformAdmin, accessStore.currentTenantId)) {
      // 非平台管理员没有平台层码；无租户上下文时主请求本身就是平台口径，直接复用
      accessStore.setPlatformAccessCodes(
        platformAdmin ? (account.authorities ?? []) : [],
      );
      return;
    }
    try {
      const platformAccount = await getPlatformAccountInfoApi();
      accessStore.setPlatformAccessCodes(platformAccount.authorities ?? []);
    } catch {
      accessStore.setPlatformAccessCodes([]);
    }
  }

  /**
   * 拉取账号信息并落库
   *
   * 一次 `/api/identity/me` 同时回答四件事——能进哪些租户（`workspaces`）、
   * 我在当前租户里是谁（`currentTenant`）、我能做什么（`authorities`）、
   * 我是不是平台管理员（`platformAdmin`），所以这里只发一次请求，而不是分四个接口取。
   *
   * `platformAdmin` **每次都要重写**（包括写回 false）：身份与权限都是后端每请求现算的，
   * 取消管理员身份后不该还留着上一轮的 true。
   */
  async function loadAccountInfo(): Promise<UserInfo> {
    const account = await getAccountInfoApi();
    accessStore.setWorkspaces(account.workspaces ?? []);
    accessStore.setAccessCodes(account.authorities ?? []);
    accessStore.setPlatformAdmin(account.platformAdmin === true);
    await syncPlatformAccessCodes(account);
    const userInfo = accountToUserInfo(account);
    userStore.setUserInfo(userInfo);
    return userInfo;
  }

  /** 清空本地会话（令牌、租户上下文、用户信息、平台管理员身份） */
  function clearSession() {
    accessStore.setAccessToken(null);
    accessStore.setRefreshToken(null);
    accessStore.clearTenantContext();
    accessStore.setWorkspaces([]);
    accessStore.setAccessCodes([]);
    // 平台管理员身份同样要复位：留下 true 会让下一个（普通）账号继续看到平台入口
    accessStore.setPlatformAdmin(false);
    accessStore.setPlatformAccessCodes([]);
    accessStore.setIsAccessChecked(false);
    userStore.setUserInfo(null);
  }

  /** 当前路由上待跳转的目标（守卫跳登录页时会带上 redirect） */
  function currentRedirect(): string | undefined {
    const redirect = router.currentRoute.value.query?.redirect;
    if (typeof redirect !== 'string' || !redirect) {
      return undefined;
    }
    return decodeURIComponent(redirect);
  }

  /**
   * 进入某个租户
   *
   * 设置租户 → 重新拉取"我在这个租户里是谁、能做什么" → 跳转。
   * 因为权限与菜单都随租户变化，必须把 `isAccessChecked` 置回 false 让守卫重建动态路由。
   */
  async function enterTenant(tenantId: string, redirect?: string) {
    accessStore.setCurrentTenantId(tenantId);
    accessStore.setIsAccessChecked(false);
    const userInfo = await loadAccountInfo();
    const target =
      redirect || userInfo.homePath || preferences.app.defaultHomePath;
    await router.replace(target);
  }

  /**
   * 异步处理登录操作
   * Asynchronously handle the login process
   * @param params 登录表单数据
   */
  async function authLogin(
    params: Recordable<any>,
    onSuccess?: () => Promise<void> | void,
  ) {
    try {
      loginLoading.value = true;
      const result = await loginApi({
        password: params.password,
        phone: params.phone,
      });

      accessStore.setAccessToken(result.accessToken);
      accessStore.setRefreshToken(result.refreshToken);
      const workspaces = result.workspaces ?? [];
      accessStore.setWorkspaces(workspaces);
      // 登录响应里就带 `platformAdmin`（恒有值）。先落库再分支：无租户的平台管理员
      // 要在守卫跑起来之前就有这个标记，否则会被当成"进不了任何租户"踢回登录页。
      const platformAdmin = result.platformAdmin === true;
      accessStore.setPlatformAdmin(platformAdmin);
      const [onlyWorkspace] = workspaces;
      const domainTenantId = resolveDomainTenantId();

      // 域名锁定租户：当前域名已识别到固定租户且账号有权限进入时，跳过选租户页直接进入
      if (
        domainTenantId &&
        workspaces.some((item) => item.tenantId === domainTenantId)
      ) {
        accessStore.setCurrentTenantId(domainTenantId);
        accessStore.setIsAccessChecked(false);
        const userInfo = await loadAccountInfo();
        if (onSuccess) {
          await onSuccess();
        } else {
          const target =
            currentRedirect() ||
            userInfo.homePath ||
            preferences.app.defaultHomePath;
          await router.replace(target);
        }
        return { userInfo };
      }

      // 多个租户：先让用户选，选完再拉身份与权限
      if (workspaces.length > 1) {
        accessStore.setCurrentTenantId(null);
        accessStore.setIsAccessChecked(false);
        const redirect = currentRedirect();
        await router.push({
          path: SELECT_TENANT_PATH,
          query: redirect ? { redirect: encodeURIComponent(redirect) } : {},
        });
        return { userInfo: null };
      }

      // 一个租户都进不了。
      // **平台管理员是例外**：他的工作空间是"全部非 CLOSED 租户"，清单为空只说明
      // 平台里还没有可进租户，而他依然能工作——平台级端点（租户清单、开通入驻）本来就
      // **不带租户头**，权限码也只在无租户上下文时下发。把他登出会让"开通第一个租户"
      // 这件事永远没人能做。
      if (!onlyWorkspace) {
        if (platformAdmin) {
          accessStore.setCurrentTenantId(null);
          accessStore.setIsAccessChecked(false);
          const userInfo = await loadAccountInfo();
          // 刻意**不消费 redirect**：登录前想去的通常是租户级页面，此时还没有租户上下文，
          // 落上去只会满屏 90007（TENANT_CONTEXT_MISSING）；平台管理页才是此刻正确的位置。
          await router.push(PLATFORM_TENANT_LIST_PATH);
          return { userInfo };
        }

        // 普通账号：账号本身是有效的，只是还没被任何租户的管理员关联成员工。
        // 后端口径是"提示联系管理员"，而不是报错；这里给提示并**不进入系统**，
        // 避免留下"已登录但任何租户数据都取不到"的半登录状态。
        clearSession();
        notification.warning({
          description: $t('authentication.noWorkspaceDesc'),
          duration: 5,
          title: $t('authentication.noWorkspace'),
        });
        return { userInfo: null };
      }

      // 唯一租户：直接进入
      accessStore.setCurrentTenantId(onlyWorkspace.tenantId);
      accessStore.setIsAccessChecked(false);
      const userInfo = await loadAccountInfo();

      if (accessStore.loginExpired) {
        accessStore.setLoginExpired(false);
      } else if (onSuccess) {
        await onSuccess();
      } else {
        await router.push(
          currentRedirect() ||
            userInfo.homePath ||
            preferences.app.defaultHomePath,
        );
      }

      if (userInfo?.realName) {
        notification.success({
          description: `${$t('authentication.loginSuccessDesc')}:${userInfo.realName}`,
          duration: 3,
          title: $t('authentication.loginSuccess'),
        });
      }

      return { userInfo };
    } catch {
      // 登录失败（口令错 10003、账号禁用、服务端故障…）时**清干净**：
      // 提示文案已由请求层的错误码分支给出，这里只保证不留下半登录状态。
      clearSession();
      return { userInfo: null };
    } finally {
      loginLoading.value = false;
    }
  }

  /**
   * 在租户选择页选定租户后进入系统
   */
  async function selectTenant(tenantId: string, redirect?: string) {
    await enterTenant(tenantId, redirect);
  }

  async function switchTenant(tenantId: string) {
    if (
      switchingTenant.value ||
      (tenantId === accessStore.currentTenantId && !failedTenantId.value)
    ) {
      return;
    }

    switchingTenant.value = true;
    try {
      // 先离开业务页，允许已有离开守卫阻止切换。
      if (router.currentRoute.value.path !== WORKSPACE_PATH) {
        const failure = await router.replace(WORKSPACE_PATH);
        if (failure) return;
      }
      await tabbarStore.closeAllTabs(router);

      accessStore.setCurrentTenantId(tenantId);
      accessStore.setIsAccessChecked(false);
      accessStore.setAccessCodes([]);
      accessStore.setPlatformAccessCodes([]);
      accessStore.setAccessMenus([]);
      userStore.setUserInfo(null);

      await loadAccountInfo();
      // 工作台地址相同，也要重新执行守卫以生成新机构的菜单。
      await router.replace({ path: WORKSPACE_PATH, force: true });
      failedTenantId.value = null;
    } catch {
      if (accessStore.currentTenantId === tenantId && accessStore.accessToken) {
        failedTenantId.value = tenantId;
      }
    } finally {
      switchingTenant.value = false;
    }
  }

  /**
   * 租户关系已失效（403 + code 10005）时的收尾
   *
   * 员工离职或被移出组织后，当前租户立刻不可用。正确动作是**重选租户**，
   * 而不是把用户踢回登录页——令牌本身仍然有效。
   */
  async function handleTenantInvalid() {
    accessStore.clearTenantContext();
    accessStore.setIsAccessChecked(false);
    try {
      // 账号级请求（不带租户头）重新取一次还能进哪些租户
      const account = await getAccountInfoApi();
      accessStore.setWorkspaces(account.workspaces ?? []);
    } catch {
      // 取不到清单就退化成"让用户自己选"，不做额外提示
    }

    const workspaces = accessStore.workspaces;
    const [onlyWorkspace] = workspaces;
    if (workspaces.length === 1 && onlyWorkspace) {
      await enterTenant(onlyWorkspace.tenantId);
      return;
    }
    await router.replace(SELECT_TENANT_PATH);
  }

  async function logout(redirect: boolean = true) {
    try {
      // 后端要求把 refreshToken 放在请求体里以**吊销**它；接口幂等
      await logoutApi(accessStore.refreshToken);
    } catch {
      // 不做任何处理：即使吊销失败也要清本地，否则用户被困在"看起来已登录"的状态
    }
    const currentPath = router.currentRoute.value.fullPath;
    resetAllStores();
    accessStore.setLoginExpired(false);

    // 回登录页带上当前路由地址
    await router.replace({
      path: LOGIN_PATH,
      query: redirect
        ? {
            redirect: encodeURIComponent(currentPath),
          }
        : {},
    });
  }

  async function fetchUserInfo() {
    return await loadAccountInfo();
  }

  function $reset() {
    loginLoading.value = false;
    failedTenantId.value = null;
    openInstitutionPicker.value = false;
  }

  return {
    $reset,
    authLogin,
    failedTenantId,
    fetchUserInfo,
    handleTenantInvalid,
    loginLoading,
    logout,
    openInstitutionPicker,
    selectTenant,
    switchingTenant,
    switchTenant,
  };
});
