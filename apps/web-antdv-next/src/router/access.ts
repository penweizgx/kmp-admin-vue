import type {
  ComponentRecordType,
  GenerateMenuAndRoutesOptions,
} from '@vben/types';

import { markRaw } from 'vue';

import { generateAccessible } from '@vben/access';
import { preferences } from '@vben/preferences';
import { useAccessStore } from '@vben/stores';

import { message } from 'antdv-next';

import { getAllMenusApi } from '#/api';
import { canOpenBillingPage, isBillingPage } from '#/features/billing/access';
import { BasicLayout, IFrameView } from '#/layouts';
import PlatformMenuIcon from '#/layouts/PlatformMenuIcon.vue';
import { $t } from '#/locales';
import { ENROLLMENT_ACCESS_CODES } from '#/views/enrollment/composables/useEnrollmentAccess';

import {
  buildBusinessMenus,
  BUSINESS_MENU_GROUP_PREFIX,
  getLegacyMenuRedirect,
} from './business-menu';
import { availableBusinessPaths } from './business-menu-access';
import { WORKSPACE_PATH } from './workspace-paths';

const forbiddenComponent = () => import('#/views/_core/fallback/forbidden.vue');

async function generateAccess(options: GenerateMenuAndRoutesOptions) {
  const pageMap: ComponentRecordType = import.meta.glob('../views/**/*.vue');
  const access = useAccessStore();
  const { accessCodes } = access;
  const routes = options.routes.map((route) => {
    if (route.name === 'Enrollment' && route.children) {
      return {
        ...route,
        children: route.children.map((child) =>
          child.name === 'EnrollmentAdmissions' &&
          !accessCodes?.includes(ENROLLMENT_ACCESS_CODES.readAdmission)
            ? { ...child, meta: { ...child.meta, hideInMenu: true } }
            : child,
        ),
      } as typeof route;
    }
    if (route.name !== 'Billing' || !route.children) return route;
    const children = route.children.map((child) => {
      if (
        !child.meta ||
        !isBillingPage(child.name) ||
        canOpenBillingPage(child.name, accessCodes)
      ) {
        return child;
      }
      return { ...child, meta: { ...child.meta, hideInMenu: true } };
    });
    return Object.assign({}, route, {
      children,
      meta: {
        title: '',
        ...route.meta,
        hideInMenu: children.every((child) => child.meta?.hideInMenu),
      },
    });
  });

  const layoutMap: ComponentRecordType = {
    BasicLayout,
    IFrameView,
  };

  const result = await generateAccessible(preferences.app.accessMode, {
    ...options,
    routes,
    fetchMenuListAsync: async () => {
      message.loading({
        content: `${$t('common.loadingMenu')}...`,
        duration: 1.5,
      });
      return await getAllMenusApi();
    },
    // 可以指定没有权限跳转403页面
    forbiddenComponent,
    // 如果 route.meta.menuVisibleWithForbidden = true
    layoutMap,
    pageMap,
  });

  const allowedPaths = new Set<string>([WORKSPACE_PATH]);
  for (const paths of Object.values(availableBusinessPaths(access))) {
    for (const path of paths) {
      if (path) allowedPaths.add(path);
    }
  }

  for (const route of options.router.getRoutes()) {
    if (
      route.children.length === 0 ||
      !routes.some(({ path }) => path === route.path)
    ) {
      continue;
    }
    route.redirect = getLegacyMenuRedirect(
      route.path,
      result.accessibleMenus,
      allowedPaths,
    );
  }

  const accessibleMenus = buildBusinessMenus(
    result.accessibleMenus,
    allowedPaths,
  );
  const platform = accessibleMenus.find(
    ({ path }) => path === `${BUSINESS_MENU_GROUP_PREFIX}platform`,
  );
  const hasTenantMenus = accessibleMenus.some(
    (menu) => menu !== platform && menu.path !== WORKSPACE_PATH,
  );
  if (platform && hasTenantMenus) platform.icon = markRaw(PlatformMenuIcon);

  return { ...result, accessibleMenus };
}

export { generateAccess };
