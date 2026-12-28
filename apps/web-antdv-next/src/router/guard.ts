import type { Router } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';
import { useAccessStore, useTabbarStore, useUserStore } from '@vben/stores';
import { startProgress, stopProgress } from '@vben/utils';

import { ensureAuthenticatedAppReady } from '#/bootstrap-authenticated';
import { coreRouteNames, SELECT_TENANT_PATH } from '#/router/routes';
import { useAuthStore, useDictStore } from '#/store';

import { generateAccess } from './access';
import { BUSINESS_MENU_GROUP_PREFIX } from './business-menu';
import { LEGACY_ANALYTICS_PATH } from './workspace-paths';

/**
 * 通用守卫配置
 * @param router
 */
function setupCommonGuard(router: Router) {
  // 记录已经加载的页面
  const loadedPaths = new Set<string>();

  router.beforeEach((to) => {
    to.meta.loaded = loadedPaths.has(to.path);

    // 页面加载进度条
    if (!to.meta.loaded && preferences.transition.progress) {
      startProgress();
    }
    return true;
  });

  router.afterEach((to) => {
    // 记录页面是否加载,如果已经加载，后续的页面切换动画等效果不在重复执行

    loadedPaths.add(to.path);

    // 关闭页面加载进度条
    if (preferences.transition.progress) {
      stopProgress();
    }
  });
}

/**
 * 权限访问守卫配置
 * @param router
 */
function setupAccessGuard(router: Router) {
  router.beforeEach(async (to, from) => {
    // 菜单分组只用于展开，即使启用了自动跳转也不进入虚拟地址。
    if (to.path.startsWith(BUSINESS_MENU_GROUP_PREFIX)) return false;

    const accessStore = useAccessStore();
    const userStore = useUserStore();
    const authStore = useAuthStore();

    // 基本路由，这些路由不需要进入权限拦截
    if (coreRouteNames.includes(to.name as string)) {
      if (to.path === LOGIN_PATH && accessStore.accessToken) {
        return decodeURIComponent(
          (to.query?.redirect as string) ||
            userStore.userInfo?.homePath ||
            preferences.app.defaultHomePath,
        );
      }
      return true;
    }

    // accessToken 检查
    if (!accessStore.accessToken) {
      // 明确声明忽略权限访问权限，则可以访问
      if (to.meta.ignoreAccess) {
        return true;
      }

      // 没有访问权限，跳转登录页面
      if (to.fullPath !== LOGIN_PATH) {
        return {
          path: LOGIN_PATH,
          // 如不需要，直接删除 query
          query:
            to.fullPath === preferences.app.defaultHomePath
              ? {}
              : { redirect: encodeURIComponent(to.fullPath) },
          // 携带当前跳转的页面，登录后重新跳转该页面
          replace: true,
        };
      }
      return to;
    }

    // 是否已经生成过动态路由
    if (accessStore.isAccessChecked) {
      return true;
    }

    // 租户上下文检查：令牌只回答"你是谁"，进哪个租户要单独选定
    // （租户不在令牌里，而是由请求拦截器统一附加 X-Tenant-Id）
    if (!accessStore.currentTenantId) {
      const workspaces = accessStore.workspaces;
      const [onlyWorkspace] = workspaces;
      if (workspaces.length === 1 && onlyWorkspace) {
        // 只有一个可进：自动选中，不打扰用户
        accessStore.setCurrentTenantId(onlyWorkspace.tenantId);
      } else if (workspaces.length > 1) {
        // 多个：让用户选，选完回到原本想去的页面
        return {
          path: SELECT_TENANT_PATH,
          query: { redirect: encodeURIComponent(to.fullPath) },
          replace: true,
        };
      } else if (!accessStore.platformAdmin) {
        // 一个都进不了：清掉会话回登录页，避免"看起来已登录、实际取不到任何数据"
        await authStore.logout(false);
        return false;
      }
      // 平台管理员在"清单为空 / 还没选租户"时**不登出**：平台级端点（`/tenants`、
      // `/onboarding`）不带租户头，他的权限码也只在无租户上下文时下发
      // ⇒ 继续往下生成路由，让他能进平台管理页（否则会被踢回登录页）。
    }

    // 登录后首次进入受保护路由时，并发拉取业务路由表、后台组件适配器与用户信息
    const [{ accessRoutes }, , userInfo] = await Promise.all([
      import('#/router/routes/access-routes'),
      ensureAuthenticatedAppReady(),
      userStore.userInfo
        ? Promise.resolve(userStore.userInfo)
        : authStore.fetchUserInfo(),
    ]);
    const userRoles = userInfo.roles ?? [];

    // 生成菜单和路由
    const { accessibleMenus, accessibleRoutes } = await generateAccess({
      roles: userRoles,
      router,
      // 则会在菜单中显示，但是访问会被重定向到403
      routes: accessRoutes,
    });

    // 保存菜单信息和路由信息
    accessStore.setAccessMenus(accessibleMenus);
    accessStore.setAccessRoutes(accessibleRoutes);
    accessStore.setIsAccessChecked(true);
    void useDictStore().ensureLoaded();
    const tabbarStore = useTabbarStore();
    // 旧版的固定分析页可能仍保存在当前会话。
    tabbarStore.tabs = tabbarStore.tabs.filter(
      (tab) => tab.path !== LEGACY_ANALYTICS_PATH,
    );
    const redirectPath = (from.query.redirect ??
      (to.path === preferences.app.defaultHomePath
        ? userInfo.homePath || preferences.app.defaultHomePath
        : to.fullPath)) as string;

    return {
      ...router.resolve(decodeURIComponent(redirectPath)),
      replace: true,
    };
  });
}

/**
 * 项目守卫配置
 * @param router
 */
function createRouterGuard(router: Router) {
  /** 通用 */
  setupCommonGuard(router);
  /** 权限访问 */
  setupAccessGuard(router);
}

export { createRouterGuard };
