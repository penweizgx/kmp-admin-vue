import { describe, expect, it } from 'vitest';

import {
  ACCESS_LOG_PERMISSIONS,
  buildAccessLogQueryParams,
  formatRegionText,
  normalizeAccessLogPage,
  resolveTenantAccessLogViewMode,
} from './access-log-utils';

describe('access-log api helpers', () => {
  it('resolves tenant access log view mode by permission codes', () => {
    expect(resolveTenantAccessLogViewMode([])).toBe('none');
    expect(
      resolveTenantAccessLogViewMode([ACCESS_LOG_PERMISSIONS.SCOPE_TENANT]),
    ).toBe('none');
    expect(
      resolveTenantAccessLogViewMode([
        ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ,
      ]),
    ).toBe('self');
    expect(
      resolveTenantAccessLogViewMode([
        ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ,
        ACCESS_LOG_PERMISSIONS.SCOPE_CAMPUS,
      ]),
    ).toBe('campus');
    expect(
      resolveTenantAccessLogViewMode([
        ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ,
        ACCESS_LOG_PERMISSIONS.SCOPE_CAMPUS,
        ACCESS_LOG_PERMISSIONS.SCOPE_TENANT,
      ]),
    ).toBe('tenant');
  });

  it('normalizes string total from backend Long serialization', () => {
    const normalized = normalizeAccessLogPage({
      items: [],
      page: 2,
      size: 20,
      total: '128',
    });
    expect(normalized.total).toBe(128);
    expect(normalized.page).toBe(2);
  });

  it('strips blank query parameters before request', () => {
    const query = buildAccessLogQueryParams({
      clientIp: ' 114.114.114.114 ',
      httpStatus: 403,
      isSlow: true,
      page: 1,
      province: '   ',
      routePattern: '',
      size: 20,
    });
    expect(query).toEqual({
      clientIp: '114.114.114.114',
      httpStatus: 403,
      isSlow: true,
      page: 1,
      size: 20,
    });
  });

  it('formats ip region text cleanly', () => {
    expect(
      formatRegionText({
        city: '南京市',
        country: '中国',
        isp: '电信',
        province: '江苏省',
      }),
    ).toBe('中国 · 江苏省 · 南京市 (电信)');
    expect(
      formatRegionText({
        city: '内网IP',
        country: '内网IP',
        isp: '内网IP',
        province: '内网IP',
      }),
    ).toBe('内网IP');
    expect(
      formatRegionText({
        city: null,
        country: null,
        isp: null,
        province: null,
      }),
    ).toBe('未知');
  });
});
