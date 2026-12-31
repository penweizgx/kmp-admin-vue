import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

/**
 * 平台管理路由（租户、入驻、权限资源、基础角色）：唯一必须加 `meta.authority: ['platform-admin']` 的模块。
 * 页内按钮门控走 `usePlatformAccess`（基础角色按 SD-3 无权限码，仅靠后端平台身份校验）。
 * 详见 docs/frontend/design-notes.md#router-platform
 */
export { PLATFORM_TENANT_LIST_PATH } from '#/router/workspace-paths';
/** 权限资源（原 `/permission/resources`，2026-11 随菜单归并迁到这里）。 */
export const PLATFORM_RESOURCES_PATH = '/platform/resources';
/** 基础角色（平台定义的角色模板）。 */
export const PLATFORM_ROLE_TEMPLATES_PATH = '/platform/role-templates';

const routes: RouteRecordRaw[] = [
  {
    name: 'Platform',
    path: '/platform',
    meta: {
      authority: ['platform-admin'],
      icon: 'lucide:building',
      order: 20,
      title: $t('page.platform.title'),
    },
    children: [
      {
        name: 'PlatformTenants',
        path: 'tenants',
        component: () => import('#/views/platform/tenants/index.vue'),
        meta: {
          authority: ['platform-admin'],
          // 平台级页面**不带租户头**（`/tenants`、`/onboarding` 已登记在
          // `api/tenant.ts` 的 `PLATFORM_PATH_PREFIXES`），因此它不依赖"当前租户"，
          // 无租户上下文的平台管理员也能停留在这里。
          order: 1,
          title: $t('page.platform.tenants'),
        },
      },
      {
        name: 'PlatformResources',
        path: 'resources',
        component: () => import('#/views/platform/resources/index.vue'),
        meta: {
          authority: ['platform-admin'],
          // 平台级端点（`/permission-resources` 已登记在 `PLATFORM_PATH_PREFIXES`），
          // 维护的是全平台共用的资源目录，与"当前租户"无关。
          order: 2,
          title: $t('page.platform.resources'),
        },
      },
      {
        name: 'PlatformRoleTemplates',
        path: 'role-templates',
        component: () => import('#/views/platform/role-templates/index.vue'),
        meta: {
          authority: ['platform-admin'],
          // 平台身份端点（`/identity/platform/**` 已登记在 `PLATFORM_PATH_PREFIXES`），
          // 定义的是平台级角色模板，同样不依赖当前租户。
          order: 3,
          title: $t('page.platform.roleTemplates.title'),
        },
      },
      {
        name: 'PlatformNationalCalendar',
        path: 'calendar',
        component: () => import('#/views/platform/calendar/index.vue'),
        meta: {
          authority: ['platform-admin'],
          order: 4,
          title: $t('page.platform.calendar.title'),
        },
      },
      {
        name: 'PlatformDictionaries',
        path: 'dictionaries',
        component: () => import('#/views/platform/dictionary/index.vue'),
        meta: {
          authority: ['platform-admin'],
          order: 5,
          title: $t('page.dictionary.platformTitle'),
        },
      },
      {
        name: 'PlatformAccessLogs',
        path: 'access-logs',
        component: () => import('#/views/platform/access-logs/index.vue'),
        meta: {
          authority: ['platform-admin'],
          order: 6,
          title: $t('page.platform.accessLogs'),
        },
      },
      {
        name: 'PlatformIssues',
        path: 'issues',
        component: () => import('#/views/platform/issues/index.vue'),
        meta: {
          authority: ['platform-admin'],
          order: 7,
          title: $t('page.platform.issues'),
        },
      },
    ],
  },
];

export default routes;
