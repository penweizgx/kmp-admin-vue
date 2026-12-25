import type { TabDefinition } from '@vben/types';

import { useTabbarStore } from '@vben/stores';

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import staffingRoutes from '../modules/staffing';

/**
 * 员工列表 `meta.keepAlive` 的登记链条用例。
 *
 * 「列表 → 详情 → 返回列表」能保住页码 / 每页条数 / 筛选 / 排序 / 关键字，靠的是三环相扣，
 * 断任何一环都会**静默**退回"重新挂载 ⇒ 状态全丢"（不报错、控制台也没有痕迹）：
 *
 * 1. 路由 `meta.keepAlive` 为真（本文件第一条用例）；
 * 2. `tabbarStore.addTab` 把 `route.meta` 搬进页签，`updateCacheTabs()` 只把带 `keepAlive`
 *    的页签名放进 `cachedTabs`——它就是 `<KeepAlive :include>` 的实参（本文件第二、三条用例）；
 * 3. `@vben/access` 把懒加载组件重包一层、包装组件 `name` 取**路由名**（`<KeepAlive>` 的
 *    `include` 比的是组件名，页面自己的 `EmployeeListPage` 不参与匹配）——这一环的用例在
 *    `packages/effects/access/src/__tests__/accessible.test.ts`，本仓 vitest 直接 import
 *    `@vben/access` 会撞上 `@v-c/picker` → dayjs 插件路径解析问题，故不在这里重复。
 */
function findRoute(name: string) {
  for (const route of staffingRoutes) {
    const found = route.children?.find((child) => child.name === name);
    if (found) return found;
  }
  return undefined;
}

/** 造一个与真实页签同形的对象：`meta` 直接用路由上的那份（`routeToTab` 也是原样搬）。 */
function tabOf(routeName: string, path: string): TabDefinition {
  const route = findRoute(routeName);
  return {
    fullPath: path,
    key: path,
    meta: route?.meta ?? {},
    name: routeName,
    path,
  } as TabDefinition;
}

describe('员工路由的 keepAlive 登记', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('列表路由开 keepAlive，详情路由不开', () => {
    const list = findRoute('StaffingEmployeeList');
    const detail = findRoute('StaffingEmployeeDetail');

    expect(list?.meta?.keepAlive).toBe(true);
    // 列表的既有配置不能被顺手改掉（order 决定菜单位次）
    expect(list?.meta?.order).toBe(1);
    expect(typeof list?.meta?.title).toBe('string');

    // 详情：状态就是 URL 里的 :employeeId，缓存只会先闪一下上一个人的数据
    expect(detail?.meta?.keepAlive).toBeUndefined();
    expect(detail?.meta).toMatchObject({
      activePath: '/staffing/employee',
      hideInMenu: true,
    });
  });

  it('列表页签被登记进 cachedTabs（KeepAlive include 的来源）', () => {
    const store = useTabbarStore();
    store.addTab(tabOf('StaffingEmployeeList', '/staffing/employee'));

    expect(store.getCachedTabs).toEqual(['StaffingEmployeeList']);
  });

  it('详情页签不进 cachedTabs', () => {
    const store = useTabbarStore();
    store.addTab(tabOf('StaffingEmployeeDetail', '/staffing/employee/9001'));

    expect(store.getCachedTabs).toEqual([]);
  });
});
