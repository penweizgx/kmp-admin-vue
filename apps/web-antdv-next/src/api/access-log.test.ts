import { describe, expect, it } from 'vitest';

import {
  ACCESS_LOG_PERMISSIONS,
  buildAccessLogQueryParams,
  calculateErrorRate,
  canViewAccessLogOverview,
  formatBytes,
  formatClientTypeLabel,
  formatRegionText,
  normalizeAccessLogOverview,
  normalizeAccessLogPage,
  normalizeApiMetricItem,
  normalizeSecurityAlertsSummary,
  resolvePresetTimeRange,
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

  it('determines overview visibility by platform and tenant scope permissions', () => {
    expect(
      canViewAccessLogOverview('platform', [], [ACCESS_LOG_PERMISSIONS.PLATFORM_READ]),
    ).toBe(true);
    expect(canViewAccessLogOverview('platform', [], [])).toBe(false);
    expect(
      canViewAccessLogOverview('tenant', [
        ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ,
        ACCESS_LOG_PERMISSIONS.SCOPE_TENANT,
      ]),
    ).toBe(true);
    expect(
      canViewAccessLogOverview('tenant', [
        ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ,
        ACCESS_LOG_PERMISSIONS.SCOPE_CAMPUS,
      ]),
    ).toBe(true);
    expect(
      canViewAccessLogOverview('tenant', [
        ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ,
      ]),
    ).toBe(false);
  });

  it('normalizes stringified Long fields in overview, api metrics, and security alerts', () => {
    const overview = normalizeAccessLogOverview({
      activeTenants: '5',
      avgDurationMs: '42',
      clientTypes: [{ clientType: 'WEB', count: '120' }],
      error4xxCount: '3',
      error5xxCount: '1',
      hourlyTrend: [
        {
          avgDurationMs: '38',
          errorRequests: '2',
          hourBucket: '2026-12-29 10:00',
          slowRequests: '1',
          totalRequests: '60',
        },
      ],
      maxDurationMs: '1200',
      slowCount: '4',
      topRegions: [{ city: '南京市', count: '80', province: '江苏省' }],
      totalRequests: '200',
      uniqueAccounts: '18',
      uniqueIps: '25',
    });
    expect(overview.totalRequests).toBe(200);
    expect(overview.activeTenants).toBe(5);
    expect(overview.hourlyTrend[0]?.totalRequests).toBe(60);
    expect(overview.topRegions[0]?.count).toBe(80);

    const metric = normalizeApiMetricItem({
      avgDurationMs: '150',
      avgResponseBytes: '2048',
      error4xxCount: '2',
      error5xxCount: '1',
      httpMethod: 'GET',
      maxDurationMs: '980',
      routePattern: '/api/enrollment/students',
      slowCount: '3',
      totalRequests: '100',
    });
    expect(metric.avgResponseBytes).toBe(2048);
    expect(calculateErrorRate(metric.error4xxCount, metric.error5xxCount, metric.totalRequests)).toBe(3);

    const alerts = normalizeSecurityAlertsSummary({
      crossTenantProbeCount: '7',
      overseasRequestCount: '2',
      status401Count: '10',
      status403Count: '4',
      status404Count: '15',
      topSuspiciousIps: [
        {
          city: 'Los Angeles',
          clientIp: '1.2.3.4',
          country: 'US',
          distinctRequestedTenants: '3',
          province: 'CA',
          status401Count: '10',
          status403Count: '4',
          status404Count: '0',
          status5xxCount: '0',
          totalRequests: '14',
        },
      ],
      totalSuspiciousRequests: '29',
    });
    expect(alerts.totalSuspiciousRequests).toBe(29);
    expect(alerts.topSuspiciousIps[0]?.distinctRequestedTenants).toBe(3);
  });

  it('formats bytes, client type labels, and preset time ranges', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatClientTypeLabel('MOBILE_H5')).toBe('移动 H5');
    expect(formatClientTypeLabel('WECHAT_MINI')).toBe('微信小程序');

    const now = new Date('2026-12-29T14:30:00.000Z');
    const [start24h, end24h] = resolvePresetTimeRange('24h', now);
    expect(end24h.getTime() - start24h.getTime()).toBe(24 * 60 * 60 * 1000);
  });
});
