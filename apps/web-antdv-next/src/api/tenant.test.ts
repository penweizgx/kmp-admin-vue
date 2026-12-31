import { describe, expect, it } from 'vitest';

import {
  isPlatformRequest,
  PLATFORM_PATH_PREFIXES,
  resolveDomainTenantId,
  resolveEffectiveTenantId,
  shouldAttachTenantHeader,
  shouldFetchPlatformScope,
} from './tenant';

/**
 * `X-Tenant-Id` 附加规则
 *
 * 这条规则写错的现象是"某些接口偶发 400/403"，从业务代码里看不出来，
 * 所以把每个分支都钉在用例上。
 */
describe('isPlatformRequest（平台级端点不附加 X-Tenant-Id）', () => {
  it('认证端点是平台级：不带租户头', () => {
    expect(isPlatformRequest('/auth/login')).toBe(true);
    expect(isPlatformRequest('/auth/refresh')).toBe(true);
    expect(isPlatformRequest('/auth/logout')).toBe(true);
    expect(isPlatformRequest('/auth/verification-code')).toBe(true);
    expect(isPlatformRequest('/api/auth/login')).toBe(true);
  });

  it('入驻与租户端点是平台级：不带租户头', () => {
    expect(isPlatformRequest('/onboarding')).toBe(true);
    expect(isPlatformRequest('/onboarding/case-1/steps')).toBe(true);
    expect(isPlatformRequest('/tenants')).toBe(true);
    expect(isPlatformRequest('/tenants/1000001')).toBe(true);
  });

  it('权限资源维护端点是平台级：不带租户头（API.md §5.7）', () => {
    expect(isPlatformRequest('/permission-resources')).toBe(true);
    expect(isPlatformRequest('/permission-resources/identity.role')).toBe(true);
    expect(
      isPlatformRequest('/permission-resources/identity.role/update'),
    ).toBe(true);
  });

  it('平台角色模板端点是平台级：不带租户头（2026-11，SD-3）', () => {
    expect(isPlatformRequest('/identity/platform/role-templates')).toBe(true);
    expect(isPlatformRequest('/identity/platform/role-templates/define')).toBe(
      true,
    );
    expect(isPlatformRequest('/identity/platform/role-templates/revive')).toBe(
      true,
    );
    expect(isPlatformRequest('/api/identity/platform/role-templates')).toBe(
      true,
    );
  });

  it('/identity/me 不是平台级：必须带租户头才能拿到本租户身份与权限码', () => {
    expect(isPlatformRequest('/identity/me')).toBe(false);
    expect(isPlatformRequest('/api/identity/me')).toBe(false);
  });

  it('平台国家日历严格按路径边界识别并省略租户头', () => {
    const currentTenantId = '1000001';
    const routes = [
      '/platform/calendar/national/years/2026',
      '/api/platform/calendar/national/years/2026/draft',
      '/api/platform/calendar/national/years/2026/publication/confirm',
      '/api/platform/calendar/national/logs?year=2026',
      'https://example.com/api/platform/calendar/national/years/2026',
    ];
    for (const url of routes) {
      expect(shouldAttachTenantHeader({ currentTenantId, url })).toBe(false);
    }

    expect(isPlatformRequest('/platform/calendar-extra')).toBe(false);
    expect(isPlatformRequest('/org/platform/calendar')).toBe(false);
    expect(isPlatformRequest('/org/calendar?next=/platform/calendar')).toBe(
      false,
    );
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/org/calendar/v2/national/years/2026',
      }),
    ).toBe(true);
  });

  it('租户级端点是租户级：组织、员工、考勤都要带租户头', () => {
    expect(isPlatformRequest('/org/nodes/100000100002')).toBe(false);
    expect(isPlatformRequest('/staffing/employees')).toBe(false);
    expect(isPlatformRequest('/org/calendar/campuses/1/months/2026-09')).toBe(
      false,
    );
  });

  it('兼容完整 URL', () => {
    expect(isPlatformRequest('http://127.0.0.1:8080/api/auth/login')).toBe(
      true,
    );
    expect(isPlatformRequest('https://example.com/api/tenants')).toBe(true);
    expect(
      isPlatformRequest('http://127.0.0.1:8080/api/staffing/employees'),
    ).toBe(false);
  });

  it('取不到 url 时按"非平台级"处理，不抛错', () => {
    expect(isPlatformRequest(undefined)).toBe(false);
    expect(isPlatformRequest('')).toBe(false);
  });

  it('平台数据字典严格按路径边界识别并省略租户头', () => {
    const currentTenantId = '1000001';
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/platform/dictionaries',
      }),
    ).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/api/platform/dictionaries/gender/items',
      }),
    ).toBe(false);
    expect(isPlatformRequest('/platform/dictionaries-extra')).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/dictionaries/tenant',
      }),
    ).toBe(true);
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/dictionaries/snapshot',
      }),
    ).toBe(true);
  });

  it('平台访问日志严格按路径边界识别并省略租户头', () => {
    const currentTenantId = '1000001';
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/platform/access-logs',
      }),
    ).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/api/platform/access-logs/101',
      }),
    ).toBe(false);
    expect(isPlatformRequest('/platform/access-logs-extra')).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/api/platform/issues',
      }),
    ).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/api/platform/issues/1/sync',
      }),
    ).toBe(false);
    expect(isPlatformRequest('/platform/issues-extra')).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId,
        url: '/access-logs',
      }),
    ).toBe(true);
  });

  it('前缀清单与文档口径一致，改动必须是有意的', () => {
    expect(PLATFORM_PATH_PREFIXES).toEqual([
      '/auth/',
      '/onboarding',
      '/tenants',
      '/permission-resources',
      '/identity/platform',
      '/platform/calendar',
      '/platform/dictionaries',
      '/platform/access-logs',
      '/platform/issues',
    ]);
  });
});

/**
 * `shouldAttachTenantHeader` 是拦截器唯一的判定入口：把"有租户""平台级路径"
 * "调用方显式跳过"三个条件合在一起。写错的后果分别是串租户、进不了租户、以及
 * 平台管理页误报缺 `platform:tenant:list`，所以逐分支钉死。
 */
describe('shouldAttachTenantHeader（是否附加租户头）', () => {
  it('没有当前租户时一律不带', () => {
    expect(
      shouldAttachTenantHeader({
        currentTenantId: null,
        url: '/staffing/employees',
      }),
    ).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId: undefined,
        url: '/identity/me',
      }),
    ).toBe(false);
  });

  it('有租户 + 租户级端点：带', () => {
    expect(
      shouldAttachTenantHeader({
        currentTenantId: '1000001',
        url: '/staffing/employees',
      }),
    ).toBe(true);
    // 没有 url 时按"非平台级"处理，保守地带上
    expect(shouldAttachTenantHeader({ currentTenantId: '1000001' })).toBe(true);
  });

  it('有租户 + 平台级端点：不带（带上会被当作"要进这个租户"）', () => {
    expect(
      shouldAttachTenantHeader({ currentTenantId: '1000001', url: '/tenants' }),
    ).toBe(false);
    expect(
      shouldAttachTenantHeader({
        currentTenantId: '1000001',
        url: '/onboarding',
      }),
    ).toBe(false);
  });

  it('/identity/me 默认带；显式 skipTenantHeader 时不带（平台层权限码口径）', () => {
    expect(
      shouldAttachTenantHeader({
        currentTenantId: '1000001',
        url: '/identity/me',
      }),
    ).toBe(true);
    expect(
      shouldAttachTenantHeader({
        currentTenantId: '1000001',
        skipTenantHeader: true,
        url: '/identity/me',
      }),
    ).toBe(false);
  });
});

/**
 * `shouldFetchPlatformScope` 决定"平台管理员进租户后，要不要补一次不带租户头的
 * `/identity/me` 拿平台层权限码"。漏补 ⇒ 平台管理页误报缺 `platform:tenant:list`；
 * 多补 ⇒ 每次切租户都白跑一趟网络。
 */
describe('shouldFetchPlatformScope（是否补发平台口径请求）', () => {
  it('平台管理员 + 有租户上下文：补', () => {
    expect(shouldFetchPlatformScope(true, '1000001')).toBe(true);
  });

  it('平台管理员 + 无租户上下文：复用主请求，不补', () => {
    expect(shouldFetchPlatformScope(true, null)).toBe(false);
  });

  it('非平台管理员：没有平台层码，任何上下文都不补', () => {
    expect(shouldFetchPlatformScope(false, '1000001')).toBe(false);
    expect(shouldFetchPlatformScope(false, null)).toBe(false);
  });
});

describe('resolveDomainTenantId 与 resolveEffectiveTenantId（子域名租户动态提取）', () => {
  it('从 td<数字>.doixiao.com 动态提取租户 ID', () => {
    expect(resolveDomainTenantId('td1000001.doixiao.com')).toBe('1000001');
    expect(resolveDomainTenantId('TD1000002.DOIXIAO.COM')).toBe('1000002');
    expect(resolveDomainTenantId('td1000003.doixiao.com:443')).toBe('1000003');
    expect(resolveDomainTenantId('td9876543.doixiao.com')).toBe('9876543');
  });

  it('未匹配域名返回 null 并回退到页面选中租户', () => {
    expect(resolveDomainTenantId('demo.doixiao.com')).toBeNull();
    expect(resolveDomainTenantId('tdabc.doixiao.com')).toBeNull();
    expect(resolveDomainTenantId('td.doixiao.com')).toBeNull();
    expect(resolveDomainTenantId('localhost')).toBeNull();
    expect(resolveDomainTenantId('')).toBeNull();
    expect(resolveEffectiveTenantId('1000002', 'demo.doixiao.com')).toBe(
      '1000002',
    );
    expect(resolveEffectiveTenantId(null, 'demo.doixiao.com')).toBeNull();
  });

  it('已匹配域名强制覆盖页面选中租户', () => {
    expect(resolveEffectiveTenantId('1000003', 'td1000001.doixiao.com')).toBe(
      '1000001',
    );
    expect(resolveEffectiveTenantId(null, 'td1000002.doixiao.com')).toBe(
      '1000002',
    );
  });
});
