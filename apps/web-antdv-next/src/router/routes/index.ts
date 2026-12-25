import type { RouteRecordRaw } from 'vue-router';

import { mergeRouteModules, traverseTreeValues } from '@vben/utils';

import { coreRoutes, fallbackNotFoundRoute } from './core';

export { SELECT_TENANT_PATH } from './core';

/**
 * 动态路由模块。
 *
 * ⚠️ **`eager: true` 意味着"匹配到的文件会在浏览器里直接执行"**——不是"只在构建期收集声明"。
 * 因此这个 glob **必须**排除测试文件：2026-10-05 曾把一个 `*.test.ts` 放在 `./modules/` 下，
 * 它顶层 `import { describe } from 'vitest'` 在浏览器里没有活跃 suite 可挂 ⇒ 抛
 * `TypeError: Cannot read properties of undefined (reading 'config')` ⇒ **Vue 挂载失败、整站白屏**；
 * 而**单测 / typecheck / oxlint 全都照常通过**（只有真把页面打开才暴露）。
 * 排除模式是**兜底**——测试文件仍应放在 `./modules/` **之外**（本仓惯例：同层 `./__tests__/`）。
 */
const dynamicRouteFiles = import.meta.glob(['./modules/**/*.ts', '!./modules/**/*.test.ts'], {
  eager: true,
});

// 有需要可以自行打开注释，并创建文件夹
// const externalRouteFiles = import.meta.glob('./external/**/*.ts', { eager: true });
// const staticRouteFiles = import.meta.glob('./static/**/*.ts', { eager: true });

/** 动态路由 */
const dynamicRoutes: RouteRecordRaw[] = mergeRouteModules(dynamicRouteFiles);

/** 外部路由列表，访问这些页面可以不需要Layout，可能用于内嵌在别的系统(不会显示在菜单中) */
// const externalRoutes: RouteRecordRaw[] = mergeRouteModules(externalRouteFiles);
// const staticRoutes: RouteRecordRaw[] = mergeRouteModules(staticRouteFiles);
const staticRoutes: RouteRecordRaw[] = [];
const externalRoutes: RouteRecordRaw[] = [];

/** 路由列表，由基本路由、外部路由和404兜底路由组成
 *  无需走权限验证（会一直显示在菜单中） */
const routes: RouteRecordRaw[] = [
  ...coreRoutes,
  ...externalRoutes,
  fallbackNotFoundRoute,
];

/** 基本路由列表，这些路由不需要进入权限拦截 */
const coreRouteNames = traverseTreeValues(coreRoutes, (route) => route.name);

/** 有权限校验的路由列表，包含动态路由和静态路由 */
const accessRoutes = [...dynamicRoutes, ...staticRoutes];
export { accessRoutes, coreRouteNames, routes };
