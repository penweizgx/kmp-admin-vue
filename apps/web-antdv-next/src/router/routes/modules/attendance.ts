import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

// 静态菜单遵循现行路由机制，页面及服务端分别核验动作权限和对象范围。
const routes: RouteRecordRaw[] = [
  {
    path: '/attendance',
    name: 'Attendance',
    meta: {
      icon: 'lucide:calendar-check',
      order: 13,
      title: $t('attendance.page.menu'),
    },
    children: [
      {
        path: 'daily',
        name: 'AttendanceDaily',
        component: () => import('#/views/attendance/daily.vue'),
        meta: { title: $t('attendance.page.title') },
      },
      {
        path: 'leave',
        name: 'AttendanceLeave',
        component: () => import('#/views/attendance/leave.vue'),
        meta: { title: $t('attendance.leave.title') },
      },
      {
        path: 'monthly',
        name: 'AttendanceMonthly',
        component: () => import('#/views/attendance/monthly.vue'),
        meta: { title: $t('attendance.monthly.title') },
      },
    ],
  },
];
export default routes;
