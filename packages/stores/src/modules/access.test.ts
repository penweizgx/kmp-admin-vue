import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAccessStore } from './access';

describe('useAccessStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('updates accessMenus state', () => {
    const store = useAccessStore();
    expect(store.accessMenus).toEqual([]);
    store.setAccessMenus([{ name: 'Dashboard', path: '/dashboard' }]);
    expect(store.accessMenus).toEqual([
      { name: 'Dashboard', path: '/dashboard' },
    ]);
  });

  it('updates accessToken state correctly', () => {
    const store = useAccessStore();
    expect(store.accessToken).toBeNull(); // 初始状态
    store.setAccessToken('abc123');
    expect(store.accessToken).toBe('abc123');
  });

  it('returns the correct accessToken', () => {
    const store = useAccessStore();
    store.setAccessToken('xyz789');
    expect(store.accessToken).toBe('xyz789');
  });

  // 测试设置空的访问菜单列表
  it('handles empty accessMenus correctly', () => {
    const store = useAccessStore();
    store.setAccessMenus([]);
    expect(store.accessMenus).toEqual([]);
  });

  // 测试设置空的访问路由列表
  it('handles empty accessRoutes correctly', () => {
    const store = useAccessStore();
    store.setAccessRoutes([]);
    expect(store.accessRoutes).toEqual([]);
  });
});

/**
 * 租户上下文
 *
 * 租户不在令牌里，而是每次请求带 `X-Tenant-Id`，因此"当前租户"是一份独立状态：
 * 它必须能被持久化、能按 id 查名字，并且**在租户消失时自动清空**——
 * 否则前端会带着一个已失效的租户继续请求，每个接口都拿到 403。
 */
describe('useAccessStore 租户上下文', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  const workspaces = [
    {
      employeeId: '100000100001',
      employeeName: 'admin',
      tenantId: '1000001',
      tenantName: '演示学校',
      unitName: '演示学校',
    },
    {
      employeeId: '100000200001',
      employeeName: '王校长',
      tenantId: '1000002',
      tenantName: '城北分校',
      unitName: '城北分校',
    },
  ];

  it('初始没有租户上下文', () => {
    const store = useAccessStore();
    expect(store.currentTenantId).toBeNull();
    expect(store.workspaces).toEqual([]);
  });

  it('可以设置与清空当前租户', () => {
    const store = useAccessStore();
    store.setCurrentTenantId('1000001');
    expect(store.currentTenantId).toBe('1000001');

    store.clearTenantContext();
    expect(store.currentTenantId).toBeNull();
  });

  it('按 tenantId 查到工作空间', () => {
    const store = useAccessStore();
    store.setWorkspaces(workspaces);
    expect(store.getWorkspace('1000002')?.tenantName).toBe('城北分校');
    expect(store.getWorkspace('9999999')).toBeUndefined();
  });

  it('租户仍在清单里时保留当前租户', () => {
    const store = useAccessStore();
    store.setWorkspaces(workspaces);
    store.setCurrentTenantId('1000002');
    store.setWorkspaces(workspaces);
    expect(store.currentTenantId).toBe('1000002');
  });

  it('租户已不在清单里时自动清空当前租户（被移出组织/离职）', () => {
    const store = useAccessStore();
    store.setWorkspaces(workspaces);
    store.setCurrentTenantId('1000002');

    // 刷新令牌后工作空间清单重算，只剩一个租户
    const [onlyWorkspace] = workspaces;
    store.setWorkspaces(onlyWorkspace ? [onlyWorkspace] : []);

    expect(store.currentTenantId).toBeNull();
    expect(store.workspaces).toHaveLength(1);
  });

  it('清单变空时同样清空当前租户', () => {
    const store = useAccessStore();
    store.setWorkspaces(workspaces);
    store.setCurrentTenantId('1000001');

    store.setWorkspaces([]);

    expect(store.currentTenantId).toBeNull();
  });
});

/**
 * 平台管理员身份
 *
 * 它来自 `/api/identity/me`（以及登录响应），决定两件在别处做不到的事：
 * **没有租户上下文时也能继续用**（平台级端点不带租户头），以及平台管理菜单/路由是否生成。
 * 因此它必须能被显式设置、并在登出路径上复位——残留一个 `true` 会让下一个普通账号
 * 继续看到平台入口。
 */
describe('useAccessStore 平台管理员身份', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('初始不是平台管理员', () => {
    const store = useAccessStore();

    expect(store.platformAdmin).toBe(false);
  });

  it('可以设置，也可以显式复位（每次 /me 都要重写一遍）', () => {
    const store = useAccessStore();

    store.setPlatformAdmin(true);
    expect(store.platformAdmin).toBe(true);

    // 后台取消管理员身份后，下一轮读取必须能把它写回 false
    store.setPlatformAdmin(false);
    expect(store.platformAdmin).toBe(false);
  });

  it('$reset（登出走的 resetAllStores）把它复位成 false', () => {
    const store = useAccessStore();
    store.setPlatformAdmin(true);

    store.$reset();

    expect(store.platformAdmin).toBe(false);
  });

  it('平台管理员身份与租户上下文互相独立：没有租户时也能是 true', () => {
    const store = useAccessStore();

    store.setPlatformAdmin(true);
    store.setCurrentTenantId(null);

    expect(store.platformAdmin).toBe(true);
    expect(store.currentTenantId).toBeNull();
  });
});
