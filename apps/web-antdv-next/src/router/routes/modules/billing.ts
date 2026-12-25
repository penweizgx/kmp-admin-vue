import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

const routes: RouteRecordRaw[] = [
  {
    path: '/billing',
    name: 'Billing',
    meta: {
      icon: 'lucide:receipt-text',
      order: 14,
      title: $t('billing.menu'),
    },
    children: [
      {
        path: 'charge',
        name: 'BillingCharge',
        component: () => import('#/views/billing/charge.vue'),
        meta: { title: $t('billing.charge'), keepAlive: true },
      },
      {
        path: 'batch',
        name: 'BillingBatch',
        component: () => import('#/views/billing/batch.vue'),
        meta: {
          activePath: '/billing/charge',
          hideInMenu: true,
          title: $t('billing.batch'),
        },
      },
      {
        path: 'students',
        name: 'BillingStudents',
        component: () => import('#/views/billing/students.vue'),
        meta: { title: $t('billing.students'), keepAlive: true },
      },
      {
        path: 'deposits',
        name: 'BillingDeposits',
        component: () => import('#/views/billing/deposits.vue'),
        meta: {
          title: $t('billing.deposits'),
          keepAlive: true,
          fullPathKey: false,
        },
      },
      {
        path: 'monthly',
        name: 'BillingMonthly',
        component: () => import('#/views/billing/monthly.vue'),
        meta: { title: $t('billing.monthly'), keepAlive: true },
      },
      {
        path: 'records',
        name: 'BillingRecords',
        component: () => import('#/views/billing/records.vue'),
        meta: {
          title: $t('billing.records'),
          keepAlive: true,
          fullPathKey: false,
        },
      },
      {
        path: 'settings/:campusId',
        name: 'BillingSettingsLegacy',
        redirect: ({ hash, params, query }) => ({
          name: 'BillingSettings',
          params: {},
          query: { ...query, campus: params.campusId },
          hash,
        }),
        meta: { hideInMenu: true, title: $t('billing.settings') },
      },
      {
        path: 'settings',
        name: 'BillingSettings',
        component: () => import('#/views/billing/settings.vue'),
        meta: { title: $t('billing.settings') },
      },
    ],
  },
];
export default routes;
