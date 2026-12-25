import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

const routes: RouteRecordRaw[] = [
  {
    name: 'SystemDictionary',
    path: '/system',
    meta: {
      icon: 'lucide:book-open',
      order: 85,
      title: $t('page.businessMenu.settings'),
    },
    children: [
      {
        name: 'TenantDictionaries',
        path: 'dictionaries',
        component: () => import('#/views/system/dictionary/index.vue'),
        meta: {
          order: 2,
          title: $t('page.dictionary.tenantTitle'),
        },
      },
    ],
  },
];

export default routes;
