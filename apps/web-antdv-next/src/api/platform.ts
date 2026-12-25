/**
 * 平台级端点 HTTP 契约：P1~P6（租户与入驻）及 P7~P11（平台角色模板，无权限码，仅平台身份）。
 * 不带 `X-Tenant-Id`（由拦截器跳过），`Long` 为字符串，非平台管理员一律 `403 + code 403`，`POST /onboarding` 201 走成功分支。
 * 详见 docs/frontend/contracts/platform.md 与 docs/frontend/design-notes.md#api-platform
 */
import type { TenantStatus } from './platform-utils';

import { requestClient } from '#/api/request';

// `TenantStatus` 定义在纯逻辑模块里，这里只做转出：页面从一个入口（`#/api/platform`）
// 就能同时拿到类型与调用函数，不必再记住"状态类型在平台工具模块里"。
export type { TenantStatus } from './platform-utils';

/** 租户清单行（P1）/ 租户详情（P2）。 */
export interface PlatformTenant {
  /** 激活时间；未激活（如仍在入驻中）时为 null */
  activatedAt: null | string;
  address: null | string;
  /**
   * 分校区数：后端 `Int` ⇒ **JSON 数字**（不是字符串）。
   *
   * 后端只把 `Long` 序列化成字符串；`campusCount` 是计数、不是 id，保持数字。
   * 口径 = 该租户 `CAMPUS` 类型且未逻辑删除的组织节点数（总部与部门不计）。
   */
  campusCount: number;
  name: string;
  registeredAt: string;
  status: TenantStatus;
  /** 后端 `Long` ⇒ 字符串 */
  tenantId: string;
}

/** P3 开通租户请求体：`name` 必填，`address` 可选（不填显式传 null）。 */
export interface StartOnboardingRequest {
  address: null | string;
  name: string;
}

/** P3 响应：入驻案件受理回执（**不是**租户快照，最新状态要走 P2 / P4 回读）。 */
export interface OnboardingStartResult {
  /** 入驻案件 id（后续 P4/P5/P6 都用它定位） */
  caseId: string;
  /** 本次实际建出的表名，便于排障 */
  createdTables: string[];
  /** 后端要求的必备步骤；步骤名由后端定义，前端只负责按顺序回报 */
  requiredSteps: string[];
  tenantId: string;
}

/** P4 里的一步回报记录。 */
export interface OnboardingStepReport {
  /** 后端给的失败/说明信息；无内容时为 null */
  message: null | string;
  /** 该步是否成功 */
  ok: boolean;
  reportedAt: string;
  step: string;
}

/** P4 入驻进度。 */
export interface OnboardingProgress {
  caseId: string;
  /** 全部步骤都完成且成功时为 true */
  finalizedAt: null | string;
  /** 失败的步骤（`reports` 里 ok = false 的步骤） */
  failedSteps: string[];
  /** 尚未回报的步骤 */
  pendingSteps: string[];
  /** 可以激活（`pendingSteps` 与 `failedSteps` 都为空） */
  ready: boolean;
  reports: OnboardingStepReport[];
  requiredSteps: string[];
  tenantId: string;
  tenantStatus: TenantStatus;
}

/** P5 回报一步的结果（请求体）。 */
export interface ReportOnboardingStepRequest {
  message: null | string;
  ok: boolean;
  step: string;
}

/** P1 租户清单（**不分页，`data` 是裸数组**）。 */
export async function listTenantsApi() {
  return requestClient.get<PlatformTenant[]>('/tenants');
}

/** P2 单个租户。 */
export async function getTenantApi(tenantId: string) {
  return requestClient.get<PlatformTenant>(`/tenants/${tenantId}`);
}

/** P3 开通租户：成功是 **201**，但外壳仍是 `{code:0,data:…}`。 */
export async function startOnboardingApi(data: StartOnboardingRequest) {
  return requestClient.post<OnboardingStartResult>('/onboarding', data);
}

/** P4 入驻进度（`requiredSteps` 的回报情况由它回答，前端不自行推导）。 */
export async function onboardingProgressApi(caseId: string) {
  return requestClient.get<OnboardingProgress>(`/onboarding/${caseId}`);
}

/** P5 回报一步。 */
export async function reportOnboardingStepApi(
  caseId: string,
  data: ReportOnboardingStepRequest,
) {
  return requestClient.post<null>(`/onboarding/${caseId}/steps`, data);
}

/** P6 激活租户（入驻完成后才可用；`ready = false` 时后端会拒绝）。 */
export async function activateTenantApi(caseId: string) {
  return requestClient.post<null>(`/onboarding/${caseId}/activate`);
}

// ────────────────────────────────────────────────────────────────────────────
// 基础角色（平台定义的角色模板，P7~P11）
// ────────────────────────────────────────────────────────────────────────────

/** 模板层级：`TENANT` = 租户层角色模板，`PLATFORM` = 平台层角色模板。 */
export type PlatformRoleTemplateTier = 'PLATFORM' | 'TENANT';
/** 模板来源：`BUILTIN` = 随平台内置，`MANUAL` = 平台管理员手工定义。 */
export type PlatformRoleTemplateSource = 'BUILTIN' | 'MANUAL';
/** 模板状态：退役后租户不再能采用，但既有引用不自动失效（与租户侧同口径）。 */
export type PlatformRoleTemplateStatus = 'ACTIVE' | 'RETIRED';
/**
 * 码集合形态：
 * - `EXPLICIT`：固定清单，可改；
 * - `ALL_TENANT_CODES`：判决式全集（租户层码全部），**不可改**。
 */
export type PlatformRoleTemplateCodeSetKind =
  | 'ALL_TENANT_CODES'
  | 'EXPLICIT';
/** 码集合来源：`DECLARED` = 模板自己声明的清单，`ALL_TENANT_CODES_FROM_CATALOG` = 由目录推导。 */
export type PlatformRoleTemplateCodeSetSource =
  | 'ALL_TENANT_CODES_FROM_CATALOG'
  | 'DECLARED';

/** 模板声明的单个权限码（用于列表展示；`nodePath` 是给人看的位置文案）。 */
export interface PlatformRoleTemplatePermission {
  /** 该码在资源目录里查不到（已退役 / 未登记）——界面必须标出来 */
  missingInCatalog: boolean;
  nodeName: string;
  /** 如「身份与访问 / 角色管理」；后端给不出时为 null */
  nodePath: null | string;
  /** 顶层分组名；后端给不出时为 null */
  groupName: null | string;
  permissionCode: string;
}

/** P7 列表行。 */
export interface PlatformRoleTemplateView {
  /** 码集合来源说明（「显式声明」「全部租户层码（随目录变化）」等），原样展示 */
  codeSetSourceNote: string;
  codeSetKind: PlatformRoleTemplateCodeSetKind;
  codeSetSource: PlatformRoleTemplateCodeSetSource;
  description: null | string;
  /** 是否可授予（false = 由其它关系派生，不单独授予） */
  isAssignable: boolean;
  name: string;
  permissions: PlatformRoleTemplatePermission[];
  /** 采用该模板后租户侧生成的默认角色 code（与 `templateCode` 不必相同） */
  roleCode: string;
  source: PlatformRoleTemplateSource;
  status: PlatformRoleTemplateStatus;
  /** 模板标识，P8/P9/P10/P11 都用它定位 */
  templateCode: string;
  /** 是否允许租户定制（采用后可改权限码） */
  tenantCustomizable: boolean;
  /** 是否对租户可见/可用 */
  tenantUsable: boolean;
  tier: PlatformRoleTemplateTier;
}

/**
 * P8 定义模板请求体。
 *
 * `retainedCodes` 是「退役码保留清单」：本仓库当前不暴露该 UI（复杂度高、需求未验收），
 * 统一传空数组；要保留历史码时应由后续增量补 UI，而不是静默丢码。
 */
export interface DefinePlatformRoleTemplateRequest {
  description?: null | string;
  isAssignable: boolean;
  name: string;
  resourceCodes: string[];
  retainedCodes?: string[];
  roleCode: string;
  tenantCustomizable: boolean;
  tenantUsable: boolean;
  templateCode: string;
  tier: PlatformRoleTemplateTier;
}

/**
 * P9 修订模板请求体。
 *
 * `resourceCodes` / `retainedCodes` 为 `null`/省略表示**不改**（后端保留原值）。
 * `tier` 不可改：层级变了就是另一个模板，必须重新定义。
 */
export interface RevisePlatformRoleTemplateRequest {
  description?: null | string;
  isAssignable: boolean;
  name: string;
  retainedCodes?: null | string[];
  resourceCodes?: null | string[];
  tenantCustomizable: boolean;
  tenantUsable: boolean;
  templateCode: string;
}

/** P10 / P11 的请求体：只按模板标识操作。 */
export interface PlatformRoleTemplateCodeRequest {
  templateCode: string;
}

/** P7 平台角色模板清单（**不分页，`data` 是裸数组**）。 */
export async function listPlatformRoleTemplatesApi() {
  return requestClient.get<PlatformRoleTemplateView[]>(
    '/identity/platform/role-templates',
  );
}

/**
 * P8 定义模板。
 *
 * 响应形状后端未在契约里固定 ⇒ 按 `unknown` 处理：页面操作成功后**统一回读 P7**，
 * 不依赖返回值。手工定义的模板后端只允许 `source = MANUAL`、`codeSetKind = EXPLICIT`。
 */
export async function definePlatformRoleTemplateApi(
  data: DefinePlatformRoleTemplateRequest,
) {
  return requestClient.post<unknown>(
    '/identity/platform/role-templates/define',
    data,
  );
}

/**
 * P9 修订模板。
 *
 * 同样回读 P7 拿最新状态；`BUILTIN` 或 `ALL_TENANT_CODES` 模板的码集合不可改
 * （后端拒绝，前端置灰并说明原因）。
 */
export async function revisePlatformRoleTemplateApi(
  data: RevisePlatformRoleTemplateRequest,
) {
  return requestClient.post<unknown>(
    '/identity/platform/role-templates/revise',
    data,
  );
}

/** P10 退役模板（租户不再能采用；既有引用是否失效由后端裁决）。 */
export async function retirePlatformRoleTemplateApi(templateCode: string) {
  return requestClient.post<null>('/identity/platform/role-templates/retire', {
    templateCode,
  } satisfies PlatformRoleTemplateCodeRequest);
}

/** P11 重启模板（`RETIRED` → `ACTIVE`）。 */
export async function revivePlatformRoleTemplateApi(templateCode: string) {
  return requestClient.post<null>('/identity/platform/role-templates/revive', {
    templateCode,
  } satisfies PlatformRoleTemplateCodeRequest);
}
