import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

/**
 * 员工管理（staffing）静态路由：禁止设置 `meta.authority`（页内走 `useEmployeeAccess` fail-closed）。
 * 详情为独立路由页（不开 keepAlive）；仅列表开启 `meta.keepAlive` 并配合 `useActivatedRefresh` 刷新。
 * 详见 docs/frontend/design-notes.md#router-staffing
 */
const routes: RouteRecordRaw[] = [
  {
    meta: {
      icon: 'lucide:users',
      order: 11,
      title: $t('page.staffing.title'),
    },
    name: 'Staffing',
    path: '/staffing',
    children: [
      {
        component: () => import('#/views/staffing/employee/index.vue'),
        meta: {
          // 见文件头「为什么只有列表开了 keepAlive」：作用于 `cachedTabs` → `<KeepAlive>`
          keepAlive: true,
          order: 1,
          title: $t('page.staffing.route.list'),
        },
        name: 'StaffingEmployeeList',
        path: 'employee',
      },
      {
        component: () => import('#/views/staffing/employee/detail.vue'),
        meta: {
          activePath: '/staffing/employee',
          hideInMenu: true,
          title: $t('page.staffing.route.detail'),
        },
        name: 'StaffingEmployeeDetail',
        path: 'employee/:employeeId',
      },
    ],
  },
];

export default routes;
