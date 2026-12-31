/**
 * 租户上下文（`X-Tenant-Id`）的附加规则
 *
 * 后端的租户模型是"**租户不在令牌里**，每个请求带一个租户头"，因此前端必须在请求
 * 拦截器里统一附加当前选中的租户。但**不是所有请求都该带**：
 *
 * - 平台级端点（`/api/auth/**`、`/api/onboarding*`、`/api/tenants*`、
 *   `/api/permission-resources*`、`/api/identity/platform/**`、`/api/platform/calendar/**`）**不能带**——
 *   它们操作的是账号与租户本身，带上租户头会被当作"要进这个租户"；
 * - `/api/identity/me` **默认要带**——带租户头时它回答"我在这个租户里是谁、能做什么"，
 *   `authorities` 是**租户层**权限码；同一个端点**不带租户头**时回答的是账号级信息，
 *   平台管理员的 `authorities` 是**平台层**权限码（`platform:tenant:list` 等）。
 *   平台管理页要判定平台层码，必须显式走"不带租户头"的那一次（见
 *   `shouldAttachTenantHeader` 的 `skipTenantHeader` 与 `api/core/auth.ts`）；
 * - 租户级端点（组织、员工、考勤）**要带**，否则会拿到 `400 + code 90007`
 *   （`TENANT_CONTEXT_MISSING`）。
 *
 * 这条规则单独成模块，是为了能脱离请求客户端直接测——
 * 它一旦写错，现象是"某些接口偶发 403/400"，很难从业务代码里看出来。
 */

const PLATFORM_CALENDAR_PATH = '/platform/calendar';
const PLATFORM_DICTIONARY_PATH = '/platform/dictionaries';
const PLATFORM_ACCESS_LOG_PATH = '/platform/access-logs';
const PLATFORM_ISSUE_PATH = '/platform/issues';

/** 平台级端点前缀：这些端点不能带 `X-Tenant-Id` */
export const PLATFORM_PATH_PREFIXES = [
  '/auth/',
  '/onboarding',
  '/tenants',
  // 权限资源维护（`kmp3/docs/API.md` §5.7）：操作平台级资源目录，
  // 带上租户头会被当作"要进这个租户"，语义错误。
  '/permission-resources',
  // 平台角色模板（2026-11，SD-3）：平台管理员定义的角色模板清单与
  // define/revise/retire/revive 全在 `/identity/platform/**` 下，判定的是
  // "调用者是不是平台管理员"，与当前租户无关 ⇒ 不能带租户头。
  '/identity/platform',
  PLATFORM_CALENDAR_PATH,
  PLATFORM_DICTIONARY_PATH,
  PLATFORM_ACCESS_LOG_PATH,
  PLATFORM_ISSUE_PATH,
];

/**
 * 判断某个请求路径是否是平台级端点（不应附加租户头）
 *
 * 兼容三种入参：相对路径（`/auth/login`）、带 baseURL 的相对路径（`/api/auth/login`）、
 * 以及完整 URL（`http://host/api/auth/login`）。
 */
export function isPlatformRequest(url?: string): boolean {
  if (!url) {
    return false;
  }
  let path = url;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      path = new URL(url).pathname;
    } catch {
      return false;
    }
  }
  const normalizedPath = path.split(/[?#]/, 1)[0]?.replace(/^\/api\//, '/');
  return PLATFORM_PATH_PREFIXES.some((prefix) =>
    prefix === PLATFORM_CALENDAR_PATH ||
    prefix === PLATFORM_DICTIONARY_PATH ||
    prefix === PLATFORM_ACCESS_LOG_PATH ||
    prefix === PLATFORM_ISSUE_PATH
      ? normalizedPath === prefix || normalizedPath?.startsWith(`${prefix}/`)
      : path.includes(prefix),
  );
}

/**
 * 请求配置里的**租户口径开关**（业务私有字段）
 *
 * `@vben/request` 的 `RequestClientConfig` 是 `AxiosRequestConfig & ExtendOptions`，
 * 不认识这个字段；调用点用交叉断言传入，拦截器再从 config 上读。
 * 只允许 `api/core/auth.ts` 的平台层 `/identity/me` 使用。
 */
export interface TenantScopeConfig {
  /**
   * 本次请求强制**不**带 `X-Tenant-Id`
   *
   * 给"处在租户上下文里、但要取平台层数据"的少数请求用：平台层权限码只在
   * 不带租户头的 `/api/identity/me` 上下发（见 `api/core/auth.ts` 的
   * `getPlatformAccountInfoApi`）。路径前缀判断覆盖不到这种情况。
   */
  skipTenantHeader?: boolean;
}

/**
 * 是否给本次请求附加 `X-Tenant-Id`
 *
 * 三个条件同时成立才带：有当前租户、端点不是平台级、调用方没有显式要求跳过。
 * 第三条是给"处在租户上下文里、但仍要取平台层数据"的少数请求用的：
 * `/api/identity/me` 的 `authorities` 随租户头变化（带 ⇒ 租户层码，不带 ⇒ 平台层码），
 * 而它又不是平台级路径，光靠 URL 前缀判断不出来，只能由调用方显式说明。
 */
export function shouldAttachTenantHeader(options: {
  /** 当前选中的租户；未选租户时为 `null` */
  currentTenantId?: null | string;
  /** 调用方显式要求"本次不带租户头"（如取平台层权限码） */
  skipTenantHeader?: boolean;
  /** 请求 URL（相对路径、带 baseURL 的相对路径或完整 URL 均可） */
  url?: string;
}): boolean {
  const { currentTenantId, skipTenantHeader, url } = options;
  if (!currentTenantId || skipTenantHeader) {
    return false;
  }
  return !isPlatformRequest(url);
}

/**
 * 是否需要补发一次"不带租户头"的 `/api/identity/me` 来取**平台层**权限码
 *
 * 平台层码（`platform:tenant:list` 等）只在没有租户上下文时下发。平台管理员进了租户
 * 之后，主请求带的是租户头、`authorities` 里只有租户层码，必须补一次平台口径请求；
 * 没有租户上下文时主请求本身就是平台口径（直接复用，省一次往返）；
 * 非平台管理员没有平台层码，不必补。
 */
/**
 * 租户独立子域名规则：`td<数字租户ID>.doixiao.com`（如 `td1000001.doixiao.com`）。
 *
 * 命中的子域名直接提取数字租户 ID 并在请求拦截器与登录入口强制锁定；
 * 未命中的域名（如 `demo.doixiao.com`、`localhost`）继续走原有页面控制逻辑。
 */
const TENANT_SUBDOMAIN_PATTERN = /^td(\d+)\.doixiao\.com$/i;

/**
 * 按主机名动态提取子域名中的数字租户 ID；未匹配时返回 `null`。
 */
export function resolveDomainTenantId(
  hostname: string | undefined = globalThis.location?.hostname,
): null | string {
  if (!hostname) {
    return null;
  }
  const normalized = hostname.trim().toLowerCase().split(':', 1)[0] ?? '';
  const match = TENANT_SUBDOMAIN_PATTERN.exec(normalized);
  return match?.[1] ?? null;
}

/**
 * 计算本次请求实际生效的租户 ID：域名识别到固定租户时强制优先，否则回退到页面选中租户。
 */
export function resolveEffectiveTenantId(
  currentTenantId?: null | string,
  hostname?: string,
): null | string {
  return resolveDomainTenantId(hostname) ?? currentTenantId ?? null;
}

export function shouldFetchPlatformScope(
  platformAdmin: boolean,
  currentTenantId: null | string,
): boolean {
  return platformAdmin && !!currentTenantId;
}
