import { describe, expect, it, vi } from 'vitest';

import { getWorkspaceShortcuts, setupSteps } from './workspace-shortcuts';

vi.mock('../../../features/clazz/useClazzAccess', () => ({
  CLAZZ_ACCESS_CODES: {
    readClazz: 'org:clazz:read',
    readTerm: 'org:term:read',
  },
}));
vi.mock('../../../features/staffing/useEmployeeAccess', () => ({
  EMPLOYEE_ACCESS_CODES: { list: 'staff:employee:list' },
}));

describe('工作台授权入口', () => {
  it('以当前租户和对应读权限筛选学生、家长与平台入口', () => {
    const access = {
      accessCodes: ['enroll:student:read'],
      currentTenantId: 'tenant',
      getMenuByPath: (path: string) => ({ name: path }),
      platformAccessCodes: ['platform:tenant:list'],
      platformAdmin: false,
    };
    expect(getWorkspaceShortcuts(access).map(({ path }) => path)).toEqual([
      '/enrollment/student',
    ]);
    expect(getWorkspaceShortcuts({ ...access, currentTenantId: null })).toEqual(
      [],
    );
    expect(
      getWorkspaceShortcuts({
        ...access,
        accessCodes: ['enroll:guardian:read'],
      }).map(({ path }) => path),
    ).toEqual(['/enrollment/guardian']);
  });

  it('只显示已注册且可见的平台菜单', () => {
    const shortcuts = getWorkspaceShortcuts({
      accessCodes: [],
      currentTenantId: null,
      getMenuByPath: (path) =>
        ({
          '/platform/calendar': { name: '节日安排', disabled: true },
          '/platform/resources': { name: '权限资源', show: false },
          '/platform/tenants': { name: '租户清单' },
        })[path as '/platform/tenants'],
      platformAccessCodes: ['platform:tenant:list', 'platform:calendar:read'],
      platformAdmin: true,
    });
    expect(shortcuts).toEqual([
      { group: 'platform', name: '租户清单', path: '/platform/tenants' },
    ]);
  });
});

it('按任务分组展示招生、日历和授权的收费入口', () => {
  const access = {
    accessCodes: [
      'enroll:admission:read',
      'org:calendar:logs',
      'billing:record:read',
      'billing:settings:write',
    ],
    currentTenantId: 'tenant',
    getMenuByPath: (path: string) => ({ name: path }),
    platformAccessCodes: [],
    platformAdmin: false,
  };
  expect(getWorkspaceShortcuts(access)).toEqual(
    [
      ['teaching', '/enrollment/admissions'],
      ['teaching', '/org/calendar'],
      ['billing', '/billing/records'],
      ['administration', '/billing/settings'],
    ].map(([group, path]) => ({ group, name: path, path })),
  );
  expect(getWorkspaceShortcuts({ ...access, currentTenantId: null })).toEqual(
    [],
  );
});

it('机构指引保留可见顺序，平台及单独的教务入口不触发指引', () => {
  const lessons = { name: 'term', group: 'teaching', path: '/clazz/term' };
  const platform = {
    name: 'platform',
    group: 'platform',
    path: '/platform/resources',
  };
  const campus = {
    name: 'campus',
    group: 'administration',
    path: '/org/campus',
  };
  expect(setupSteps([lessons, platform])).toEqual([]);
  expect(setupSteps([lessons, platform, campus])).toEqual([campus, lessons]);
});
