import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { needsCampus, useCampusStore } from './campus';

const rows = ['1', '2'].map((campusId) => ({
  campusId,
  name: `校区${campusId}`,
  stage: null,
}));
describe('顶部校区', () => {
  beforeEach(() => {
    sessionStorage.clear();
    setActivePinia(createPinia());
  });
  it('单校自动进入，多校首次不猜测，无权限清空', async () => {
    const store = useCampusStore();
    await store.load('u', 'a', async () => rows.slice(0, 1));
    expect(store.campusId).toBe('1');
    await store.load('u', 'a', async () => rows);
    expect(store.campusId).toBe('');
    await store.load('u', 'a', async () => []);
    expect(store.choices).toHaveLength(0);
  });
  it('取消、越权和重复切换不覆盖原选择，刷新按账号及租户恢复', async () => {
    const store = useCampusStore();
    const load = (u = 'u', t = 'a') => store.load(u, t, async () => rows);
    await load();
    const leave = vi.fn(async () => true);
    await store.choose('2', leave);
    await store.choose('1', async () => false);
    await store.choose('3', leave);
    await store.choose('2', leave);
    expect(leave).toHaveBeenCalledTimes(1);
    expect(store.campusId).toBe('2');
    await load('u', 'b');
    expect(store.campusId).toBe('');
    await load('v');
    expect(store.campusId).toBe('');
    await load();
    expect(store.campusId).toBe('2');
  });
  it('深链携带合法校区时在新标签页自动应用并记忆，非法校区忽略', async () => {
    const store = useCampusStore();
    await store.load('u', 'a', async () => rows, '2');
    expect(store.campusId).toBe('2');
    sessionStorage.clear();
    await store.load('u', 'a', async () => rows, '999');
    expect(store.campusId).toBe('');
  });
  it('旧机构响应及离开确认均不能覆盖新机构', async () => {
    const store = useCampusStore();
    const old = store.load('u', 'a', async () => rows);
    await store.load('u', 'b', async () => rows.slice(0, 1));
    await old;
    expect(store.campusId).toBe('1');
    await store.load('u', 'a', async () => rows);
    const switching = store.choose('2', async () => true);
    await store.load('u', 'b', async () => rows.slice(0, 1));
    await switching;
    expect(store.campusId).toBe('1');
  });
  it('限定校区业务请求，不影响机构与平台入口', () => {
    for (const url of [
      '/org/academic-terms',
      '/org/clazzes?x',
      '/enrollment/students',
      '/attendance/daily',
      '/staffing/employees',
      '/org/calendar/v2',
      '/billing/campuses',
    ])
      expect(needsCampus(url)).toBe(true);
    for (const url of [
      '/org/nodes',
      '/platform/calendar',
      '/identity/campuses',
      '/auth/login',
    ])
      expect(needsCampus(url)).toBe(false);
  });
});
