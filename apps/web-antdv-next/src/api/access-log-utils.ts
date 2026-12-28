/** 访问日志权限码常量（与后端 AccessLogPermissions 一致） */
export const ACCESS_LOG_PERMISSIONS = {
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
  params: AccessLogQueryParams,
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
    } else {
      out[key] = value;
    }
  }
  return out;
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
