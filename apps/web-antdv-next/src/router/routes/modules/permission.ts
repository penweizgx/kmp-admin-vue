import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

/**
 * 权限管理（角色管理）
 *
 * 静态注册（**不是**后端下发的动态菜单）——后端的 `/api/identity/menus` 尚未接入，
 * 因此这里照 `modules/dashboard.ts` 的写法手工挂菜单。
 *
 * 刻意**不加 `meta.authority`**：本仓库 `accessMode: 'frontend'`，
 * 该模式用 `roles` 过滤 `meta.authority`，而 `/me` 的 `roles` 恒为空数组
 * （后端对前端没有角色概念，权限以 `accessCodes` 承载），加了会把整组菜单滤掉。
 * 页面内的按钮级门控走 `accessCodes`（见 `views/permission/roles/composables/useRoleAccess.ts`）。
 *
 * 2026-10-04：由「单条扁平路由」改为分组路由（`/permission` + 子路由），
 * 与 `modules/campus.ts` / `modules/clazz.ts` 的组织方式一致。
 *
 * 2026-11：**「权限资源」已迁出本组**，移到【平台管理】（`/platform/resources`）。
 * 它维护的是平台级资源目录（`/permission-resources` 是平台级端点、不带租户头），
 * 放在普通业务分组里既不符合菜单语义，也让"平台管理员专属"这件事漏在分组外。
 * 本组因此只剩「角色管理」（`/permission/roles`，租户侧）。
 */
const routes: RouteRecordRaw[] = [
  {
    name: 'Permission',
    path: '/permission',
    meta: {
      icon: 'lucide:shield-check',
      order: 10,
      title: $t('page.permission.title'),
    },
    children: [
      {
        name: 'PermissionRoles',
        path: 'roles',
        component: () => import('#/views/permission/roles/index.vue'),
        meta: {
          order: 1,
          title: $t('page.permission.roles.title'),
        },
      },
      {
        name: 'PermissionAccessLogs',
        path: 'access-logs',
        component: () => import('#/views/permission/access-logs/index.vue'),
        meta: {
          order: 2,
          title: $t('page.permission.accessLogs'),
        },
      },
    ],
  },
];

export default routes;
