import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

/**
 * 学期与班级的静态路由（V4.4 单层班级模型）。
 *
 * 后端动态菜单尚未接入，且 frontend 权限模式会用空 roles 过滤
 * `meta.authority`；因此这里刻意不加 authority，避免整组菜单被滤掉。
 *
 * 菜单顺序：学期列表 → 班级列表（先有学期才能建班）。
 *
 * 班级详情**刻意嵌套在 `/clazz/list/:clazzId`**（`activePath` 指回列表），
 * 避免与同级的静态段 `/clazz/term` 形成动态段冲突。
 *
 * ⚠️ `list` / `listDetail` 的组件路径指向 `views/clazz/period/*.vue`——这两个文件由
 * **F4 原地改造**为班级列表页与班级详情页，路由目标本身已是终态。
 * **文件名保留 `period` 是 S16/D7 的定稿口径**（"文件越少越好"：能原地改造就不新建、不改名），
 * **不是待办**——不要再"顺手"把它规整成 `list` / `listDetail`。
 */
const routes: RouteRecordRaw[] = [
  {
    meta: {
      icon: 'lucide:graduation-cap',
      order: 9,
      title: $t('page.clazz.title'),
    },
    name: 'Clazz',
    path: '/clazz',
    children: [
      {
        component: () => import('#/views/clazz/term/index.vue'),
        meta: {
          order: 1,
          title: $t('page.clazz.route.term'),
        },
        name: 'ClazzTermList',
        path: 'term',
      },
      {
        component: () => import('#/views/clazz/term/detail.vue'),
        meta: {
          activePath: '/clazz/term',
          hideInMenu: true,
          title: $t('page.clazz.route.termDetail'),
        },
        name: 'ClazzTermDetail',
        path: 'term/:termId',
      },
      {
        component: () => import('#/views/clazz/period/index.vue'),
        meta: {
          order: 2,
          title: $t('page.clazz.route.list'),
        },
        name: 'ClazzList',
        path: 'list',
      },
      {
        component: () => import('#/views/clazz/period/detail.vue'),
        meta: {
          activePath: '/clazz/list',
          hideInMenu: true,
          title: $t('page.clazz.route.listDetail'),
        },
        name: 'ClazzListDetail',
        path: 'list/:clazzId',
      },
    ],
  },
];

export default routes;
