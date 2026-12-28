import type { RouteRecordRaw } from 'vue-router';

import { mergeRouteModules } from '@vben/utils';

/**
 * 动态路由模块（仅在已登录进入权限守卫时按需加载）。
 *
 * 排除测试文件兜底：避免误放 `*.test.ts` 在 `./modules/` 下时被浏览器执行。
 */
const dynamicRouteFiles = import.meta.glob(
  ['./modules/**/*.ts', '!./modules/**/*.test.ts'],
  {
    eager: true,
  },
);

const dynamicRoutes: RouteRecordRaw[] = mergeRouteModules(dynamicRouteFiles);
const staticRoutes: RouteRecordRaw[] = [];

/** 有权限校验的路由列表，包含动态路由和静态路由 */
const accessRoutes: RouteRecordRaw[] = [...dynamicRoutes, ...staticRoutes];

export { accessRoutes };
