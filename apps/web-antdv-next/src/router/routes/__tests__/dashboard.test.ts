import { createMemoryHistory, createRouter } from 'vue-router';

import { expect, it, vi } from 'vitest';

import dashboardRoutes from '../modules/dashboard';

vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('#/views/dashboard/workspace/index.vue', () => ({ default: {} }));

it('概览和旧分析地址进入同一个工作台', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: dashboardRoutes,
  });
  for (const url of ['/dashboard', '/dashboard/analytics']) {
    await router.push(url);
    expect(router.currentRoute.value.path).toBe('/dashboard/workspace');
  }
  expect(
    router
      .getRoutes()
      .filter((route) => route.meta.affixTab)
      .map(({ name }) => name),
  ).toEqual(['Workspace']);
  expect(router.resolve('/dashboard/analytics').meta.hideInMenu).toBe(true);
});
