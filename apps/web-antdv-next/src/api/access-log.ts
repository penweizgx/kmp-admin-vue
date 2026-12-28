import type {
  AccessLogItem,
  AccessLogPageResponse,
  AccessLogQueryParams,
  NormalizedAccessLogPage,
} from './access-log-utils';

import {
  buildAccessLogQueryParams,
  normalizeAccessLogPage,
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
