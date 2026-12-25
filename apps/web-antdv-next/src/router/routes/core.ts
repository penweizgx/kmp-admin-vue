import type { RouteRecordRaw } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';

import { $t } from '#/locales';

const BasicLayout = () => import('#/layouts/basic.vue');
const AuthPageLayout = () => import('#/layouts/auth.vue');

/**
 * 租户（工作空间）选择页路径
 *
 * 后端登录响应里的 `workspaces` 决定"能进哪些租户"：**一个直接进，多个让用户选**。
 * 该页挂在认证布局下、且属于核心路由（不走权限守卫）——
 * 此时用户已认证，但还没有租户上下文。
 */
const SELECT_TENANT_PATH = '/auth/select-tenant';

/** 全局404页面 */
const fallbackNotFoundRoute: RouteRecordRaw = {
  component: () => import('#/views/_core/fallback/not-found.vue'),
  meta: {
    hideInBreadcrumb: true,
    hideInMenu: true,
    hideInTab: true,
    title: '404',
  },
  name: 'FallbackNotFound',
  path: '/:path(.*)*',
};

/** 基本路由，这些路由是必须存在的 */
const coreRoutes: RouteRecordRaw[] = [
  /**
   * 根路由
   * 使用基础布局，作为所有页面的父级容器，子级就不必配置BasicLayout。
   * 此路由必须存在，且不应修改
   */
  {
    component: BasicLayout,
    meta: {
      hideInBreadcrumb: true,
      title: 'Root',
    },
    name: 'Root',
    path: '/',
    redirect: preferences.app.defaultHomePath,
    children: [],
  },
  {
    component: AuthPageLayout,
    meta: {
      hideInTab: true,
      title: 'Authentication',
    },
    name: 'Authentication',
    path: '/auth',
    redirect: LOGIN_PATH,
    children: [
      {
        name: 'Login',
        path: 'login',
        component: () => import('#/views/_core/authentication/login.vue'),
        meta: {
          title: $t('page.auth.login'),
        },
      },
      {
        name: 'SelectTenant',
        path: 'select-tenant',
        component: () =>
          import('#/views/_core/authentication/select-tenant.vue'),
        meta: {
          title: $t('page.auth.selectTenant'),
        },
      },
    ],
  },
];

export { coreRoutes, fallbackNotFoundRoute, SELECT_TENANT_PATH };
