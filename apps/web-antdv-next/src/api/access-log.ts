import type {
  AccessLogIssueItem,
  AccessLogIssueMatch,
  AccessLogIssuePageResponse,
  AccessLogItem,
  AccessLogOverview,
  AccessLogOverviewParams,
  AccessLogOverviewRaw,
  AccessLogPageResponse,
  AccessLogQueryParams,
  ApiMetricItem,
  ApiMetricItemRaw,
  ApiMetricsParams,
  CreateIssueFromLogPayload,
  CreateManualIssuePayload,
  GitHubIssueFeatureConfig,
  IssueSourceType,
  IssueState,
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
  normalizeIssueTotal,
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

/** 运营平台：获取 GitHub Issue 功能配置与可选仓库白名单 */
export async function getGitHubIssueConfigApi(): Promise<GitHubIssueFeatureConfig> {
  return requestClient.get<GitHubIssueFeatureConfig>('/platform/issues/config');
}

/** 运营平台：分页查询 Issue 台账 */
export async function listPlatformIssuesApi(params: {
  issueState?: IssueState;
  keyword?: string;
  page?: number;
  repoFullName?: string;
  size?: number;
  sourceType?: IssueSourceType;
}): Promise<{ items: AccessLogIssueItem[]; page: number; size: number; total: number }> {
  const cleanParams: Record<string, number | string> = {};
  if (params.sourceType) cleanParams.sourceType = params.sourceType;
  if (params.repoFullName?.trim()) cleanParams.repoFullName = params.repoFullName.trim();
  if (params.issueState) cleanParams.issueState = params.issueState;
  if (params.keyword?.trim()) cleanParams.keyword = params.keyword.trim();
  cleanParams.page = params.page ?? 1;
  cleanParams.size = params.size ?? 20;
  const res = await requestClient.get<AccessLogIssuePageResponse>(
    '/platform/issues',
    { params: cleanParams },
  );
  return {
    items: res.items ?? [],
    page: res.page ?? 1,
    size: res.size ?? 20,
    total: normalizeIssueTotal(res.total),
  };
}

/** 运营平台：查询单条异常日志指纹匹配到的已有 OPEN Issue */
export async function matchAccessLogIssueApi(
  accessLogId: string,
): Promise<AccessLogIssueMatch> {
  return requestClient.get<AccessLogIssueMatch>(
    `/platform/access-logs/${accessLogId}/issue-match`,
  );
}

/** 运营平台：从访问日志一键创建 Issue 或向已有 OPEN Issue 追加复现评论 */
export async function createIssueFromAccessLogApi(
  accessLogId: string,
  payload: CreateIssueFromLogPayload,
): Promise<AccessLogIssueItem> {
  return requestClient.post<AccessLogIssueItem>(
    `/platform/access-logs/${accessLogId}/issue`,
    payload,
  );
}

/** 运营平台：人工独立录入 Bug / 问题反馈到 GitHub Issue */
export async function createManualIssueApi(
  payload: CreateManualIssuePayload,
): Promise<AccessLogIssueItem> {
  return requestClient.post<AccessLogIssueItem>('/platform/issues', payload);
}

/** 运营平台：按需刷新指定 Issue 在 GitHub 上的最新状态 */
export async function syncPlatformIssueStateApi(
  recordId: string,
): Promise<AccessLogIssueItem> {
  return requestClient.post<AccessLogIssueItem>(
    `/platform/issues/${recordId}/sync`,
  );
}
