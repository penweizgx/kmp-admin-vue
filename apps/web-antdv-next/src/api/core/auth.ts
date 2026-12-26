import type { RequestClientConfig } from '@vben/request';

import type { TenantScopeConfig } from '../tenant';
import type { ApiResponse } from '../types';

import { baseRequestClient, requestClient } from '#/api/request';

export namespace AuthApi {
  /**
   * 租户状态（平台管理员会在清单里看到非 `ACTIVE` 的租户）
   *
   * - 普通账号走"有效员工关系"路径：**恒为 `ACTIVE`**；
   * - 平台管理员拿到的是全部非 `CLOSED` 租户（含 `ONBOARDING` / `SUSPENDED`）；
   * - `CLOSED` 不会出现在任何清单里，这里保留它只是因为后端枚举里有这一个取值。
   */
  export type TenantStatus = 'ACTIVE' | 'CLOSED' | 'ONBOARDING' | 'SUSPENDED';

  /**
   * 账号可进入的工作空间（租户）
   *
   * 后端 `workspaces` 对普通账号是**全部有效员工关系**（空数组表示还进不了任何租户）；
   * 对**平台管理员**是全部非 `CLOSED` 租户——他可以在没有员工身份的租户里工作，
   * 因此 `employeeId` / `employeeName` / `unitName` 都允许为 `null`。
   */
  export interface Workspace {
    /** 员工 id（租户内身份）；平台管理员在该租户没有员工身份时为 null */
    employeeId: null | string;
    employeeName: null | string;
    tenantId: string;
    tenantName: string;
    /** 该工作空间是否以平台管理员身份进入 */
    platformAdmin: boolean;
    tenantStatus: TenantStatus;
    /** 所属单位名称（总部或校区）；平台管理员无员工身份时为 null */
    unitName: null | string;
  }

  /**
   * 登录接口参数
   *
   * 后端是**平台级**登录：请求体里**没有租户**（租户由后续请求的 `X-Tenant-Id` 头指定）。
   * 平台管理员与租户账号共用这一个入口，有没有管理员身份由响应里的 `platformAdmin` 回答。
   */
  export interface LoginParams {
    password: string;
    /** 11 位中国大陆手机号 */
    phone: string;
  }

  /**
   * 令牌响应（登录与刷新返回同一个形状）
   *
   * ⚠️ 令牌里**只有** `sub`/`jti`/`typ`/`iat`/`exp`——**没有租户、没有权限码**，
   * 前端不要解码 JWT 去取这两项（租户走请求头、权限走 `/api/identity/me`）。
   * **令牌里也没有"平台管理员"标记**：身份由后端每请求现算，前端只认响应里的布尔值。
   */
  export interface TokenResult {
    accessToken: string;
    /** 账号 id（平台级） */
    accountId: string;
    /** accessToken 有效期（秒），实测 900 = 15 分钟 */
    expiresIn: number;
    /** 本次登录的账号是不是平台管理员（恒有值，布尔） */
    platformAdmin: boolean;
    refreshExpiresIn: number;
    refreshToken: string;
    tokenType: string;
    workspaces: Workspace[];
  }

  /** 当前租户内的身份 */
  export interface CurrentTenant {
    /** 平台管理员在该租户没有员工关系时为 null */
    employeeId: null | string;
    employeeName: null | string;
    /** 当前是否以平台管理员身份在该租户工作 */
    platformAdmin: boolean;
    tenantId: string;
  }

  /** `GET /api/identity/me` 的响应载荷 */
  export interface AccountInfo {
    accountId: string;
    /** 本租户身份；不带 `X-Tenant-Id` 时为 null */
    currentTenant: CurrentTenant | null;
    disabled: boolean;
    email: null | string;
    phone: string;
    /** 本次请求的账号是不是平台管理员（恒有值，布尔） */
    platformAdmin: boolean;
    phoneVerified: boolean;
    registeredAt: string;
    /**
     * 权限码；**含义随请求头变化**：
     * 不带 `X-Tenant-Id` 时是**平台层**码（平台管理员才有，形如 `platform:tenant:list`）；
     * 带租户上下文时是租户内码。
     */
    authorities: string[];
    workspaces: Workspace[];
  }

  /** 演示环境快捷登录账号项（来自后端 `kmpc.demo.accounts`） */
  export interface DemoAccount {
    code: string;
    description?: null | string;
    employeeName: string;
    password: string;
    phone: string;
    roleName: string;
    scope?: null | string;
  }

  /** `GET /api/auth/demo-config` 响应载荷 */
  export interface DemoConfig {
    accounts: DemoAccount[];
    badge?: null | string;
    enabled: boolean;
    notice?: null | string;
    tenantName?: null | string;
    title?: null | string;
  }

  /** `GET /api/auth/tenant-config` 响应载荷（按域名提取 `X-Tenant-Id` 获取） */
  export interface TenantConfig {
    branding?: null | Record<string, unknown>;
    defaultLocale?: null | string;
    logoUrl?: null | string;
    tenantId: string;
    tenantName: string;
    welcomeSubtitle?: null | string;
    welcomeTitle?: null | string;
  }
}

/** 解包统一返回体：code 非 0 时抛出带 code 的错误 */
function unwrap<T>(response: ApiResponse<T>): T {
  if (response?.code !== 0) {
    throw Object.assign(new Error(response?.msg ?? '请求失败'), {
      code: response?.code,
      response,
    });
  }
  return response.data;
}

/**
 * `baseRequestClient` 用的是 `responseReturn: 'raw'`，拿到的是完整响应对象
 * （业务载荷在 `.data` 里，而业务载荷自己又有一层 `.data`）。
 * 这里用最小结构类型描述，避免让 app 直接依赖 axios 的类型。
 */
interface RawResponse<T> {
  data: T;
  status: number;
}

/**
 * 获取演示环境公开配置（公开、平台级、不带 `X-Tenant-Id`）
 *
 * 走 `baseRequestClient`（无错误弹窗拦截器）：旧后端未实现或网络异常时由调用方静默降级，
 * 不干扰正常登录流程。
 */
export async function getDemoConfigApi(): Promise<AuthApi.DemoConfig> {
  const response =
    await baseRequestClient.get<RawResponse<ApiResponse<AuthApi.DemoConfig>>>(
      '/auth/demo-config',
    );
  return unwrap(response.data);
}

/**
 * 获取当前域名对应租户的公开配置（公开、携带 `X-Tenant-Id`、不带令牌）
 *
 * 走 `baseRequestClient`（无错误弹窗拦截器）：获取不到、租户不存在或网络异常时
 * 由调用方静默降级为默认展示，不阻断正常登录流程。
 */
export async function getTenantConfigApi(
  tenantId: string,
): Promise<AuthApi.TenantConfig | null> {
  const response = await baseRequestClient.get<
    RawResponse<ApiResponse<AuthApi.TenantConfig | null>>
  >('/auth/tenant-config', {
    headers: {
      'X-Tenant-Id': tenantId,
    },
  });
  return unwrap(response.data);
}

/**
 * 登录（公开）
 *
 * 手机号 + 口令换令牌，同时拿到"能进哪些租户"。
 */
export async function loginApi(data: AuthApi.LoginParams) {
  return requestClient.post<AuthApi.TokenResult>('/auth/login', data);
}

/**
 * 刷新 accessToken（公开）
 *
 * 用 `baseRequestClient` 发：它是**无拦截器**的裸客户端，避免"刷新失败又去刷新"的递归。
 * 后端要求把 refreshToken 放在**请求体**里（不是 Cookie），并且**轮换**——
 * 旧刷新令牌立即失效，因此必须把新返回的 refreshToken 存回去。
 */
export async function refreshTokenApi(refreshToken: string) {
  const response = await baseRequestClient.post<
    RawResponse<ApiResponse<AuthApi.TokenResult>>
  >('/auth/refresh', { refreshToken });
  return unwrap(response.data);
}

/**
 * 退出登录（需令牌）
 *
 * 后端在 body 里收 refreshToken 以**吊销**它；接口幂等（重复登出不报错）。
 * 同样走裸客户端：登出不该触发续令牌逻辑。
 */
export async function logoutApi(refreshToken?: null | string) {
  const response = await baseRequestClient.post<RawResponse<ApiResponse<null>>>(
    '/auth/logout',
    { refreshToken },
  );
  return unwrap(response.data);
}

/**
 * 获取当前账号信息 + 工作空间 + 本租户身份与权限码
 *
 * 这是**登录之后第一个该调的接口**：`workspaces` 决定进哪个租户、
 * `currentTenant` 回答"我在这个租户里是谁"、`authorities` 回答"我能做什么"。
 * 有当前租户时拦截器会附加 `X-Tenant-Id`，返回的是**租户层**身份与权限码。
 * 要**平台层**权限码（`platform:tenant:list` 等）请用 `getPlatformAccountInfoApi`，
 * 两份不能混用。
 */
export async function getAccountInfoApi() {
  return requestClient.get<AuthApi.AccountInfo>('/identity/me');
}

/**
 * 获取**平台层**账号信息（强制不带 `X-Tenant-Id`）
 *
 * 同一个 `/api/identity/me`，`authorities` 的含义随请求头变化
 * （`kmp3/docs/API.md` §3.2）：
 * - 带租户头 → 当前租户的**租户层**码（租户管理员的码集合）；
 * - 不带租户头 → **平台层**码（只有平台管理员才有，形如 `platform:tenant:list`；
 *   普通账号是空集）。
 *
 * 平台管理员进了租户之后，租户口径的 `authorities` 里**永远没有**平台层码，
 * 而平台管理页（租户清单、开通入驻）恰恰要用平台层码判定。因此那几页必须用
 * 这一份，结果由 `store/auth.ts` 单独存进 `accessStore.platformAccessCodes`。
 */
export async function getPlatformAccountInfoApi() {
  // `skipTenantHeader` 是业务私有字段（`@vben/request` 的 config 类型不认识），
  // 用交叉断言传给请求拦截器；拦截器再从 config 上读它。
  return requestClient.get<AuthApi.AccountInfo>('/identity/me', {
    skipTenantHeader: true,
  } as RequestClientConfig<AuthApi.AccountInfo> & TenantScopeConfig);
}
