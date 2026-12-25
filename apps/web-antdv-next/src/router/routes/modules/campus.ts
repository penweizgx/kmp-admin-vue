import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

/**
 * 校区管理与校区扩展配置路由。
 *
 * 后端动态菜单尚未接入，且前端权限模式会用空 roles 过滤 `meta.authority`；
 * 因此这里不加 authority，避免菜单被整体滤掉。页面内按钮的权限码等后端
 * Phase 4.1 接线后再启用。
 */
const routes: RouteRecordRaw[] = [
  {
    meta: {
      icon: 'lucide:building-2',
      order: 10,
      title: $t('page.campus.title'),
    },
    name: 'Campus',
    path: '/org',
    children: [
      {
        component: () => import('#/views/campus/index.vue'),
        meta: {
          order: 1,
          title: $t('page.campus.route.list'),
        },
        name: 'CampusList',
        path: 'campus',
      },
      {
        component: () => import('#/views/calendar/index.vue'),
        meta: {
          order: 2,
          title: $t('campusCalendar.title'),
        },
        name: 'CampusCalendar',
        path: 'calendar',
      },
      {
        component: () => import('#/views/campus/config.vue'),
        meta: {
          activePath: '/org/campus',
          hideInMenu: true,
          title: $t('page.campus.route.config'),
        },
        name: 'CampusConfig',
        path: 'campus/:campusId/config',
      },
    ],
  },
];

export default routes;
