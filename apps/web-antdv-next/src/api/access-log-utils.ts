/** 访问日志权限码常量（与后端 AccessLogPermissions 一致） */
export const ACCESS_LOG_PERMISSIONS = {
  PLATFORM_ISSUE_CREATE: 'platform:access-log:issue-create',
  PLATFORM_READ: 'platform:access-log:read',
  SCOPE_CAMPUS: 'access-log:scope:campus',
  SCOPE_TENANT: 'access-log:scope:tenant',
  TENANT_RECORD_READ: 'access-log:record:read',
} as const;

export type AccessLogScope = 'ANONYMOUS' | 'CAMPUS' | 'PLATFORM' | 'TENANT';
export type AccessLogClientType =
  | 'BOT'
  | 'MOBILE_H5'
  | 'OTHER'
  | 'WEB'
  | 'WECHAT_MINI';

export type TenantAccessLogViewMode = 'campus' | 'none' | 'self' | 'tenant';

export interface AccessLogItem {
  accountId: null | string;
  accessScope: AccessLogScope;
  campusId: null | string;
  city: null | string;
  clientIp: string;
  clientType: AccessLogClientType;
  country: null | string;
  durationMs: number;
  employeeId: null | string;
  employeeName: null | string;
  errorCode: null | string;
  exceptionClass: null | string;
  exceptionMessage?: null | string;
  exceptionStack?: null | string;
  host: null | string;
  httpMethod: string;
  httpStatus: number;
  id: string;
  isSlow: boolean;
  isp: null | string;
  occurredAt: string;
  platformAdmin: boolean;
  province: null | string;
  queryParams: null | string;
  referer: null | string;
  requestBody: null | string;
  requestBytes: number | string;
  requestId: string;
  requestUri: string;
  requestedTenantId: null | string;
  resolvedTenantId: null | string;
  responseBytes: number | string;
  routePattern: null | string;
  userAgent: null | string;
}

export interface AccessLogPageResponse {
  items: AccessLogItem[];
  page: number;
  size: number;
  total: number | string;
}

export interface NormalizedAccessLogPage {
  items: AccessLogItem[];
  page: number;
  size: number;
  total: number;
}

export interface AccessLogQueryParams {
  accessScope?: AccessLogScope;
  accountId?: string;
  campusId?: string;
  city?: string;
  clientIp?: string;
  endTime?: string;
  errorCode?: string;
  httpStatus?: number;
  isSlow?: boolean;
  onlySuspicious?: boolean;
  page?: number;
  province?: string;
  routePattern?: string;
  size?: number;
  startTime?: string;
  tenantId?: string;
}

/**
 * 依据当前用户在租户内的权限码，判定前端访问日志查询页面的视角层级：
 * - `tenant`：总部全租户（可按校区筛选）
 * - `campus`：本校区（需顶部选中校区并携带 `X-Campus-Id`）
 * - `self`：仅本人访问记录
 * - `none`：无入口权
 */
export function resolveTenantAccessLogViewMode(
  accessCodes: readonly string[] = [],
): TenantAccessLogViewMode {
  if (!accessCodes.includes(ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ)) {
    return 'none';
  }
  if (accessCodes.includes(ACCESS_LOG_PERMISSIONS.SCOPE_TENANT)) {
    return 'tenant';
  }
  if (accessCodes.includes(ACCESS_LOG_PERMISSIONS.SCOPE_CAMPUS)) {
    return 'campus';
  }
  return 'self';
}

export function normalizeAccessLogPage(
  raw: AccessLogPageResponse,
): NormalizedAccessLogPage {
  const totalNumber =
    typeof raw.total === 'number'
      ? raw.total
      : Number.parseInt(String(raw.total ?? '0'), 10);
  return {
    items: raw.items ?? [],
    page: raw.page ?? 1,
    size: raw.size ?? 20,
    total: Number.isNaN(totalNumber) ? 0 : totalNumber,
  };
}

/** 清理空字符串查询条件，避免向后端传无效空参。 */
export function buildAccessLogQueryParams(
  params: object,
): Record<string, boolean | number | string> {
  const out: Record<string, boolean | number | string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        out[key] = trimmed;
      }
    } else if (typeof value === 'boolean' || typeof value === 'number') {
      out[key] = value;
    }
  }
  return out;
}

export type IssueSourceType = 'ACCESS_LOG' | 'MANUAL';
export type IssueState = 'CLOSED' | 'OPEN';
export type LogIssueActionMode = 'COMMENT_EXISTING' | 'CREATE_NEW';

export interface GitHubIssueFeatureConfig {
  allowedRepos: string[];
  defaultRepo: string;
  enabled: boolean;
}

export interface AccessLogIssueItem {
  accessLogId: null | string;
  createdAt: string;
  createdByAccountId: null | string;
  fingerprint: null | string;
  id: string;
  issueNumber: number;
  issueState: IssueState;
  issueTitle: string;
  issueType: string;
  issueUrl: string;
  labels: string[];
  lastSyncedAt: null | string;
  occurrenceCount: number;
  priority: null | string;
  repoFullName: string;
  requestId: null | string;
  sourceType: IssueSourceType;
  updatedAt: string;
}

export interface AccessLogIssuePageResponse {
  items: AccessLogIssueItem[];
  page: number;
  size: number;
  total: number | string;
}

export interface AccessLogIssueMatch {
  accessLogId: string;
  existingOpenIssue: AccessLogIssueItem | null;
  fingerprint: string;
  logBoundIssue: AccessLogIssueItem | null;
  suggestedTitle: string;
}

export interface CreateIssueFromLogPayload {
  actionMode: LogIssueActionMode;
  issueType?: string;
  labels?: string[];
  note?: string;
  priority?: string;
  repoFullName?: string;
  targetIssueRecordId?: string;
  title?: string;
}

export interface CreateManualIssuePayload {
  description: string;
  issueType: string;
  labels?: string[];
  priority?: string;
  repoFullName: string;
  requestId?: string;
  title: string;
}

export function normalizeIssueTotal(total: number | string | undefined): number {
  if (typeof total === 'number') return total;
  const parsed = Number.parseInt(String(total ?? '0'), 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** 格式化 IP 地理区域展示文本。 */
export function formatRegionText(
  item: Pick<AccessLogItem, 'city' | 'country' | 'isp' | 'province'>,
): string {
  if (item.country === '内网IP' || item.province === '内网IP') {
    return '内网IP';
  }
  const geo = [item.country, item.province, item.city]
    .filter((v): v is string => Boolean(v && v.trim()))
    .filter((v, idx, arr) => idx === 0 || arr[idx - 1] !== v);
  if (geo.length === 0) {
    return '未知';
  }
  return item.isp ? `${geo.join(' · ')} (${item.isp})` : geo.join(' · ');
}

export type AccessLogTimePreset = '1h' | '7d' | '24h' | 'today';
export type ApiMetricSortBy =
  | 'AVG_DURATION'
  | 'COUNT'
  | 'ERROR_RATE'
  | 'SLOW_COUNT';

export interface AccessLogOverviewParams {
  campusId?: string;
  endTime?: string;
  startTime?: string;
  tenantId?: string;
}

export interface ApiMetricsParams {
  endTime?: string;
  limit?: number;
  sortBy?: ApiMetricSortBy;
  startTime?: string;
  tenantId?: string;
}

export interface SecurityAlertsParams {
  endTime?: string;
  limit?: number;
  startTime?: string;
}

export interface RegionCountItemRaw {
  city: null | string;
  count: number | string;
  province: string;
}

export interface RegionCountItem {
  city: null | string;
  count: number;
  province: string;
}

export interface ClientTypeCountItemRaw {
  clientType: string;
  count: number | string;
}

export interface ClientTypeCountItem {
  clientType: string;
  count: number;
}

export interface HourlyTrendItemRaw {
  avgDurationMs: number | string;
  errorRequests: number | string;
  hourBucket: string;
  slowRequests: number | string;
  totalRequests: number | string;
}

export interface HourlyTrendItem {
  avgDurationMs: number;
  errorRequests: number;
  hourBucket: string;
  slowRequests: number;
  totalRequests: number;
}

export interface AccessLogOverviewRaw {
  activeTenants: number | string;
  avgDurationMs: number | string;
  clientTypes: ClientTypeCountItemRaw[];
  error4xxCount: number | string;
  error5xxCount: number | string;
  hourlyTrend: HourlyTrendItemRaw[];
  maxDurationMs: number | string;
  slowCount: number | string;
  topRegions: RegionCountItemRaw[];
  totalRequests: number | string;
  uniqueAccounts: number | string;
  uniqueIps: number | string;
}

export interface AccessLogOverview {
  activeTenants: number;
  avgDurationMs: number;
  clientTypes: ClientTypeCountItem[];
  error4xxCount: number;
  error5xxCount: number;
  hourlyTrend: HourlyTrendItem[];
  maxDurationMs: number;
  slowCount: number;
  topRegions: RegionCountItem[];
  totalRequests: number;
  uniqueAccounts: number;
  uniqueIps: number;
}

export interface ApiMetricItemRaw {
  avgDurationMs: number | string;
  avgResponseBytes: number | string;
  error4xxCount: number | string;
  error5xxCount: number | string;
  httpMethod: string;
  maxDurationMs: number | string;
  routePattern: string;
  slowCount: number | string;
  totalRequests: number | string;
}

export interface ApiMetricItem {
  avgDurationMs: number;
  avgResponseBytes: number;
  error4xxCount: number;
  error5xxCount: number;
  httpMethod: string;
  maxDurationMs: number;
  routePattern: string;
  slowCount: number;
  totalRequests: number;
}

export interface SuspiciousIpItemRaw {
  city: null | string;
  clientIp: string;
  country: null | string;
  distinctRequestedTenants: number | string;
  province: null | string;
  status401Count: number | string;
  status403Count: number | string;
  status404Count: number | string;
  status5xxCount: number | string;
  totalRequests: number | string;
}

export interface SuspiciousIpItem {
  city: null | string;
  clientIp: string;
  country: null | string;
  distinctRequestedTenants: number;
  province: null | string;
  status401Count: number;
  status403Count: number;
  status404Count: number;
  status5xxCount: number;
  totalRequests: number;
}

export interface SecurityAlertsSummaryRaw {
  crossTenantProbeCount: number | string;
  overseasRequestCount: number | string;
  status401Count: number | string;
  status403Count: number | string;
  status404Count: number | string;
  topSuspiciousIps: SuspiciousIpItemRaw[];
  totalSuspiciousRequests: number | string;
}

export interface SecurityAlertsSummary {
  crossTenantProbeCount: number;
  overseasRequestCount: number;
  status401Count: number;
  status403Count: number;
  status404Count: number;
  topSuspiciousIps: SuspiciousIpItem[];
  totalSuspiciousRequests: number;
}

export interface AccessLogDrilldownFilter {
  campusId?: string;
  clientIp?: string;
  endTime?: string;
  httpStatus?: number;
  isSlow?: boolean;
  onlySuspicious?: boolean;
  routePattern?: string;
  startTime?: string;
  tenantId?: string;
  /** 用于触发同条件重复下钻的递增标记 */
  token: number;
}

export function toSafeNumber(value: null | number | string | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** 判定当前用户是否有权查看统计概览（个人视角返回 false，避免触发 403）。 */
export function canViewAccessLogOverview(
  mode: 'platform' | 'tenant',
  accessCodes: readonly string[] = [],
  platformAccessCodes: readonly string[] = [],
): boolean {
  if (mode === 'platform') {
    return (
      platformAccessCodes.includes(ACCESS_LOG_PERMISSIONS.PLATFORM_READ) ||
      accessCodes.includes(ACCESS_LOG_PERMISSIONS.PLATFORM_READ)
    );
  }
  const viewMode = resolveTenantAccessLogViewMode(accessCodes);
  return viewMode === 'tenant' || viewMode === 'campus';
}

export function normalizeAccessLogOverview(
  raw: AccessLogOverviewRaw,
): AccessLogOverview {
  return {
    activeTenants: toSafeNumber(raw.activeTenants),
    avgDurationMs: toSafeNumber(raw.avgDurationMs),
    clientTypes: (raw.clientTypes ?? []).map((item) => ({
      clientType: item.clientType,
      count: toSafeNumber(item.count),
    })),
    error4xxCount: toSafeNumber(raw.error4xxCount),
    error5xxCount: toSafeNumber(raw.error5xxCount),
    hourlyTrend: (raw.hourlyTrend ?? []).map((item) => ({
      avgDurationMs: toSafeNumber(item.avgDurationMs),
      errorRequests: toSafeNumber(item.errorRequests),
      hourBucket: item.hourBucket,
      slowRequests: toSafeNumber(item.slowRequests),
      totalRequests: toSafeNumber(item.totalRequests),
    })),
    maxDurationMs: toSafeNumber(raw.maxDurationMs),
    slowCount: toSafeNumber(raw.slowCount),
    topRegions: (raw.topRegions ?? []).map((item) => ({
      city: item.city ?? null,
      count: toSafeNumber(item.count),
      province: item.province,
    })),
    totalRequests: toSafeNumber(raw.totalRequests),
    uniqueAccounts: toSafeNumber(raw.uniqueAccounts),
    uniqueIps: toSafeNumber(raw.uniqueIps),
  };
}

export function normalizeApiMetricItem(raw: ApiMetricItemRaw): ApiMetricItem {
  return {
    avgDurationMs: toSafeNumber(raw.avgDurationMs),
    avgResponseBytes: toSafeNumber(raw.avgResponseBytes),
    error4xxCount: toSafeNumber(raw.error4xxCount),
    error5xxCount: toSafeNumber(raw.error5xxCount),
    httpMethod: raw.httpMethod,
    maxDurationMs: toSafeNumber(raw.maxDurationMs),
    routePattern: raw.routePattern,
    slowCount: toSafeNumber(raw.slowCount),
    totalRequests: toSafeNumber(raw.totalRequests),
  };
}

export function normalizeSecurityAlertsSummary(
  raw: SecurityAlertsSummaryRaw,
): SecurityAlertsSummary {
  return {
    crossTenantProbeCount: toSafeNumber(raw.crossTenantProbeCount),
    overseasRequestCount: toSafeNumber(raw.overseasRequestCount),
    status401Count: toSafeNumber(raw.status401Count),
    status403Count: toSafeNumber(raw.status403Count),
    status404Count: toSafeNumber(raw.status404Count),
    topSuspiciousIps: (raw.topSuspiciousIps ?? []).map((item) => ({
      city: item.city ?? null,
      clientIp: item.clientIp,
      country: item.country ?? null,
      distinctRequestedTenants: toSafeNumber(item.distinctRequestedTenants),
      province: item.province ?? null,
      status401Count: toSafeNumber(item.status401Count),
      status403Count: toSafeNumber(item.status403Count),
      status404Count: toSafeNumber(item.status404Count),
      status5xxCount: toSafeNumber(item.status5xxCount),
      totalRequests: toSafeNumber(item.totalRequests),
    })),
    totalSuspiciousRequests: toSafeNumber(raw.totalSuspiciousRequests),
  };
}

/** 计算错误率百分比（保留 1 位小数，0~100）。 */
export function calculateErrorRate(
  error4xxCount: number,
  error5xxCount: number,
  totalRequests: number,
): number {
  if (totalRequests <= 0) {
    return 0;
  }
  const rate = ((error4xxCount + error5xxCount) / totalRequests) * 100;
  return Math.round(rate * 10) / 10;
}

/** 格式化响应体字节数。 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 格式化客户端类型中文标签。 */
export function formatClientTypeLabel(clientType: string): string {
  switch (clientType) {
    case 'BOT': {
      return '爬虫 / 脚本';
    }
    case 'MOBILE_H5': {
      return '移动 H5';
    }
    case 'OTHER': {
      return '其他';
    }
    case 'WEB': {
      return 'Web 浏览器';
    }
    case 'WECHAT_MINI': {
      return '微信小程序';
    }
    default: {
      return clientType || '未知';
    }
  }
}

/** 根据快捷时间段生成 `[start, end]` 时间范围。 */
export function resolvePresetTimeRange(
  preset: AccessLogTimePreset,
  now: Date = new Date(),
): [Date, Date] {
  const end = new Date(now);
  const start = new Date(now);
  switch (preset) {
    case '1h': {
      start.setTime(end.getTime() - 60 * 60 * 1000);
      break;
    }
    case '7d': {
      start.setTime(end.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    }
    case '24h': {
      start.setTime(end.getTime() - 24 * 60 * 60 * 1000);
      break;
    }
    case 'today': {
      start.setHours(0, 0, 0, 0);
      break;
    }
  }
  return [start, end];
}
