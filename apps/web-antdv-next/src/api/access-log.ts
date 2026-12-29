import type {
  AccessLogItem,
  AccessLogOverview,
  AccessLogOverviewParams,
  AccessLogOverviewRaw,
  AccessLogPageResponse,
  AccessLogQueryParams,
  ApiMetricItem,
  ApiMetricItemRaw,
  ApiMetricsParams,
  NormalizedAccessLogPage,
  SecurityAlertsParams,
  SecurityAlertsSummary,
  SecurityAlertsSummaryRaw,
} from './access-log-utils';

import {
  buildAccessLogQueryParams,
  normalizeAccessLogOverview,
  normalizeAccessLogPage,
  normalizeApiMetricItem,
  normalizeSecurityAlertsSummary,
} from './access-log-utils';
import { requestClient } from './request';

export * from './access-log-utils';

/** 运营平台：分页查询全量访问日志（不带 X-Tenant-Id） */
export async function listPlatformAccessLogsApi(
  params: AccessLogQueryParams,
): Promise<NormalizedAccessLogPage> {
  const res = await requestClient.get<AccessLogPageResponse>(
    '/platform/access-logs',
    { params: buildAccessLogQueryParams(params) },
  );
  return normalizeAccessLogPage(res);
}

/** 运营平台：单条访问日志详情 */
export async function getPlatformAccessLogDetailApi(
  id: string,
): Promise<AccessLogItem> {
  return requestClient.get<AccessLogItem>(`/platform/access-logs/${id}`);
}

/** 租户端：分页查询访问日志（带 X-Tenant-Id，校区视角另带 X-Campus-Id） */
export async function listTenantAccessLogsApi(
  params: AccessLogQueryParams,
  campusHeaderId?: null | string,
): Promise<NormalizedAccessLogPage> {
  const headers = campusHeaderId ? { 'X-Campus-Id': campusHeaderId } : undefined;
  const res = await requestClient.get<AccessLogPageResponse>('/access-logs', {
    headers,
    params: buildAccessLogQueryParams(params),
  });
  return normalizeAccessLogPage(res);
}

/** 租户端：单条访问日志详情 */
export async function getTenantAccessLogDetailApi(
  id: string,
  campusHeaderId?: null | string,
): Promise<AccessLogItem> {
  const headers = campusHeaderId ? { 'X-Campus-Id': campusHeaderId } : undefined;
  return requestClient.get<AccessLogItem>(`/access-logs/${id}`, { headers });
}

/** 运营平台：全局访问概览（不带 X-Tenant-Id） */
export async function getPlatformAccessLogOverviewApi(
  params: AccessLogOverviewParams = {},
): Promise<AccessLogOverview> {
  const res = await requestClient.get<AccessLogOverviewRaw>(
    '/platform/access-logs/overview',
    { params: buildAccessLogQueryParams(params) },
  );
  return normalizeAccessLogOverview(res);
}

/** 运营平台：API 性能与错误排行（不带 X-Tenant-Id） */
export async function getPlatformApiMetricsApi(
  params: ApiMetricsParams = {},
): Promise<ApiMetricItem[]> {
  const res = await requestClient.get<ApiMetricItemRaw[]>(
    '/platform/access-logs/api-metrics',
    { params: buildAccessLogQueryParams(params) },
  );
  return (res ?? []).map((item) => normalizeApiMetricItem(item));
}

/** 运营平台：疑似攻击与安全异常聚合（不带 X-Tenant-Id） */
export async function getPlatformSecurityAlertsApi(
  params: SecurityAlertsParams = {},
): Promise<SecurityAlertsSummary> {
  const res = await requestClient.get<SecurityAlertsSummaryRaw>(
    '/platform/access-logs/security-alerts',
    { params: buildAccessLogQueryParams(params) },
  );
  return normalizeSecurityAlertsSummary(res);
}

/** 租户端：访问概览（总部或校区视角，个人视角无权调用） */
export async function getTenantAccessLogOverviewApi(
  params: AccessLogOverviewParams = {},
  campusHeaderId?: null | string,
): Promise<AccessLogOverview> {
  const headers = campusHeaderId ? { 'X-Campus-Id': campusHeaderId } : undefined;
  const res = await requestClient.get<AccessLogOverviewRaw>(
    '/access-logs/overview',
    {
      headers,
      params: buildAccessLogQueryParams(params),
    },
  );
  return normalizeAccessLogOverview(res);
}
