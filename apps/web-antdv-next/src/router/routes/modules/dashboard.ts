import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

import { WORKSPACE_PATH } from '../../workspace-paths';

const routes: RouteRecordRaw[] = [
  {
    meta: {
      icon: 'lucide:layout-dashboard',
      order: -1,
      title: $t('page.dashboard.title'),
    },
    name: 'Dashboard',
    path: '/dashboard',
    redirect: WORKSPACE_PATH,
    children: [
      {
        name: 'Workspace',
        path: 'workspace',
        component: () => import('#/views/dashboard/workspace/index.vue'),
        meta: {
          affixTab: true,
          icon: 'carbon:workspace',
          keepAlive: true,
          title: $t('page.dashboard.workspace'),
        },
      },
      {
        name: 'Analytics',
        path: 'analytics',
        redirect: WORKSPACE_PATH,
        meta: {
          hideInMenu: true,
          hideInTab: true,
          title: $t('page.dashboard.analytics'),
        },
      },
    ],
  },
];

export default routes;
