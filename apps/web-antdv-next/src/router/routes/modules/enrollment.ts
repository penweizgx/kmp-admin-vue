import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

/**
 * 学生档案（enrollment）静态路由：禁止设置 `meta.authority`（页内走 `useEnrollmentAccess` fail-closed）。
 * 详情为独立路由页（`activePath` 指回列表）；第一版不开 `meta.keepAlive` 以确保返回即重取。
 * 详见 docs/frontend/design-notes.md#router-enrollment
 */
const routes: RouteRecordRaw[] = [
  {
    meta: {
      icon: 'lucide:contact-round',
      order: 12,
      title: $t('page.enrollment.title'),
    },
    name: 'Enrollment',
    path: '/enrollment',
    children: [
      {
        component: () => import('#/views/enrollment/admissions/index.vue'),
        meta: { order: 3, title: $t('admissions.title') },
        name: 'EnrollmentAdmissions',
        path: 'admissions',
      },
      {
        component: () => import('#/views/enrollment/student/index.vue'),
        meta: {
          order: 1,
          title: $t('page.enrollment.route.studentList'),
        },
        name: 'EnrollmentStudentList',
        path: 'student',
      },
      {
        component: () => import('#/views/enrollment/student/detail.vue'),
        meta: {
          activePath: '/enrollment/student',
          hideInMenu: true,
          title: $t('page.enrollment.route.studentDetail'),
        },
        name: 'EnrollmentStudentDetail',
        path: 'student/:studentId',
      },
      {
        component: () => import('#/views/enrollment/guardian/index.vue'),
        meta: {
          order: 2,
          title: $t('page.enrollment.route.guardianSearch'),
        },
        name: 'EnrollmentGuardianSearch',
        path: 'guardian',
      },
    ],
  },
];

export default routes;
