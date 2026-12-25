import { createMemoryHistory, createRouter } from 'vue-router';

import { expect, it, vi } from 'vitest';

import {
  billingSettingsFromCampus,
  billingSettingsReturnRoute,
} from '../../../features/billing/settings-navigation';
import billingRoutes from '../modules/billing';

vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('#/views/billing/settings.vue', () => ({ default: {} }));

it('收费设置以固定路径显示在收费管理最后一项', () => {
  const children = billingRoutes[0]?.children ?? [];
  const settings = children.findLast((route) => !route.meta?.hideInMenu);

  expect(settings?.name).toBe('BillingSettings');
  expect(settings?.path).toBe('settings');
  expect(settings?.meta?.activePath).toBeUndefined();
  expect(
    children.find((route) => route.name === 'BillingSettingsLegacy')?.meta
      ?.hideInMenu,
  ).toBe(true);
});

it('旧校区路径跳转到同一页面并保留校区、查询和定位', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: billingRoutes,
  });
  const campus = '90071992547409931';
  await router.push(`/billing/settings/${campus}?tab=catalog#rate`);

  expect(router.currentRoute.value).toMatchObject({
    hash: '#rate',
    name: 'BillingSettings',
    path: '/billing/settings',
    query: { campus, tab: 'catalog' },
  });
  expect(
    billingSettingsReturnRoute(router.currentRoute.value.query, campus),
  ).toBeUndefined();
});

it('仅保留从校区配置进入的原校区作为返回目标', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: billingRoutes,
  });
  const origin = '90071992547409931';
  const destination = '90071992547409932';
  await router.push(billingSettingsFromCampus(origin));
  expect(
    billingSettingsReturnRoute(router.currentRoute.value.query, destination),
  ).toBeUndefined();
  expect(
    billingSettingsReturnRoute(
      { campus: origin, fromCampusConfig: destination },
      origin,
    ),
  ).toBeUndefined();
  expect(
    billingSettingsReturnRoute(router.currentRoute.value.query, origin),
  ).toEqual({
    name: 'CampusConfig',
    params: { campusId: origin },
  });

  await router.push('/billing/settings');
  expect(
    billingSettingsReturnRoute(router.currentRoute.value.query, origin),
  ).toBeUndefined();
  await router.push({ name: 'BillingSettings', query: { campus: origin } });
  expect(
    billingSettingsReturnRoute(router.currentRoute.value.query, origin),
  ).toBeUndefined();
});

it('预收与收费流水在切换原笔时分别复用同一页，避免叠加详情抽屉', () => {
  const routes = billingRoutes[0]?.children ?? [];
  for (const name of ['BillingDeposits', 'BillingRecords']) {
    expect(routes.find((route) => route.name === name)?.meta?.fullPathKey).toBe(
      false,
    );
  }
});
