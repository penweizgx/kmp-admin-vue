/**
 * 角色模板与租户角色（`/api/identity/role-templates`、`/api/identity/roles`）
 *
 * 契约依据：`kmp3/docs/API.md` §2 端点表 6h~6o 与 §5.7「角色的三态与"有效权限码"」
 * （2026-10-03 新增 S2）；响应字段逐字取自后端 `RoleController.kt` 的两个响应 DTO
 * （2026-10-04 用 8081 临时实例实测核对）。
 *
 * ## 四条口径
 *
 * 1. **租户级端点**：都带 `X-Tenant-Id`（由请求拦截器按 `./tenant` 的判定附加），
 *    端点自身**不接收 `tenantId`**——把租户放进请求体等于让调用方选择写进哪个租户。
 * 2. **HTTP 只有 GET / POST**，动作语义放在路径里
 *    （`/{roleId}/template/restore` 而不是 `POST /roles/{id}` + 请求体里的 action）。
 * 3. **`roleId` / `adoptedRoleId` 是 `Long`，JSON 里是字符串**（平台层挂了
 *    `ToStringSerializer`，见 `docs/API-CONTRACT.md` 的字段类型表）⇒ 类型声明成 `string`，
 *    不要 `Number()` 转换。
 * 4. **判断"角色有哪些权限"永远用 `effectiveResourceCodes`**：引用态角色的权限不落库，
 *    `localResourceCodes` 可能是空集（也可能是一份迁移留下的历史快照，见 `./role-utils`）。
 */
import type {
  RoleAuthoritySource,
  RoleResourceDiff,
  RoleResourceOrigin,
  RoleStatus,
  RoleTemplateAdoption,
  RoleTemplateCodeSetKind,
  RoleTemplateCodeSetSource,
  RoleTemplateStatus,
} from './role-utils';

import { requestClient } from '#/api/request';

export type {
  RoleAuthoritySource,
  RoleResourceDiff,
  RoleResourceOrigin,
  RoleStatus,
  RoleTemplateAdoption,
  RoleTemplateCodeSetKind,
  RoleTemplateCodeSetSource,
  RoleTemplateStatus,
};

/** 权限码的展示信息（后端 `ResourceDisplay`：码 → 功能名 / 分组 / 路径）。 */
export interface RoleResourceDisplay {
  /** 权限码（`ctx:resource:action`）。 */
  permissionCode: string;
  /** 从顶层到本节点的路径；`p_resource` 里查不到时为 `null`。 */
  nodePath: null | string;
  /** 节点名；查不到时后端回退为权限码本身。 */
  nodeName: string;
  /** 顶层节点名（分组显示用）。 */
  groupName: null | string;
  /** 该码在 `p_resource` 里查不到（已退役 / 未登记）⇒ 界面要标出来。 */
  missingInCatalog: boolean;
}

/**
 * RM3：本租户可见的角色模板（`GET /api/identity/role-templates`，权限码 `identity:role:read`）。
 *
 * 只列 `tier = TENANT` 且 `tenantUsable` 的模板；例外是**本租户已引用**的模板——
 * 即使它已退役（`templateRetired = true`）也会出现，否则界面看不到"在用角色从哪来"。
 */
export interface RoleTemplateView {
  /** 模板标识（`tpl.*`）。 */
  templateCode: string;
  /** 采用后会建出的角色 code。 */
  roleCode: string;
  name: string;
  description: null | string;
  /** 是否允许租户定制（false 的角色任何路径都改不了权限码）。 */
  tenantCustomizable: boolean;
  /** 是否可手工授予（false = 由任教关系派生）。 */
  isAssignable: boolean;
  codeSetKind: RoleTemplateCodeSetKind;
  codeSetSource: RoleTemplateCodeSetSource;
  /**
   * 码集合来源文案，**必须原样展示**。
   *
   * `ALL_TENANT_CODES_FROM_CATALOG` 时是「全部租户层码（随目录变化）」——
   * 这是一份**明天会变**的清单，不显示它，租户会以为"总控给了我 30 个码"是固定的。
   */
  codeSetSourceNote: string;
  /** 模板当前的码清单（查询期现算）。 */
  permissions: RoleResourceDisplay[];
  adoption: RoleTemplateAdoption;
  /** 已采用时的角色 id（`Long` ⇒ 字符串）；未采用为 `null`。 */
  adoptedRoleId: null | string;
  /**
   * 后端认为"可采用"。
   *
   * ⚠️ **已采用的模板这里仍是 `true`**（重复采用是幂等命中，不是错误）——
   * 界面判断按钮态要用 `adoption`，见 `./role-utils` 的 `evaluateAdoptAction`。
   */
  adoptable: boolean;
  /** AD-3 冲突：本租户已有同 code 的**异来源**角色。 */
  conflictRoleCode: null | string;
  /** 被阻断的可读原因（**原样展示**，不要自己编）。 */
  adoptBlockedReason: null | string;
  /** 模板已退役：不能再新采用，已引用的租户不受影响。 */
  templateRetired: boolean;
}

/**
 * RM4：本租户角色目录的一行（`GET /api/identity/roles`，权限码 `identity:role:read`）。
 *
 * 不含分页：本租户角色数预计 < 50，后端一次全量返回。
 */
export interface RoleView {
  /** 角色 id（`Long` ⇒ 字符串）。 */
  roleId: string;
  roleCode: string;
  name: string;
  status: RoleStatus;
  /** 内置：**角色本体**不可退役 / 不可改 code（不等于"不可改权限"）。 */
  builtin: boolean;
  /** 是否允许定制（界面按钮可用性由它 + `status` 决定）。 */
  customizable: boolean;
  /** 是否可手工授予。 */
  isAssignable: boolean;
  /** 来源态（三态之一）——**本页的核心概念**。 */
  resourceOrigin: RoleResourceOrigin;
  /** 引用的模板；自建角色为 `null`。 */
  templateCode: null | string;
  /** 模板在架状态；`null` 有两种含义，由 `templateMissing` 区分。 */
  templateStatus: null | RoleTemplateStatus;
  /** 引用的模板行**不存在**（fail-closed：该角色当前解析出空权限集）。 */
  templateMissing: boolean;
  /** **有效**权限码（鉴权判定用的就是这一套）。 */
  effectiveResourceCodes: string[];
  effectiveCodeSource: RoleAuthoritySource;
  /** 有效码来源文案（规则式全集时含"全部租户层码（随目录变化）"）。 */
  effectiveCodeSourceNote: string;
  /** 本地码（引用态下通常为空集；**必须**与有效码同时展示）。 */
  localResourceCodes: string[];
  /** 与模板的差异（仅定制态非空）。 */
  templateDiff: RoleResourceDiff;
  /** 退役提示（退役角色非空）。 */
  retiredNote: null | string;
  /** 有效码的展示信息。 */
  permissions: RoleResourceDisplay[];
}

/** 采用模板的请求：只带模板标识（租户来自请求头）。 */
export interface AdoptRoleTemplateParams {
  templateCode: string;
}

/** 采用模板的响应。 */
export interface AdoptRoleTemplateResult {
  roleId: string;
  roleCode: string;
  /** 本次是否**新建**（`false` = 幂等命中既有角色，不是错误）。 */
  adopted: boolean;
}

/** 变更角色权限的请求（**全量替换本地码**）。 */
export interface ChangeRoleResourcesParams {
  /** 替换后的**全量**本地权限码清单。 */
  localResourceCodes: string[];
  /**
   * 确认"这次改动让角色从引用态转为定制态（不再跟随模板）"。
   *
   * **引用态角色不带它会被拒绝**（`400 + 90008`，fail-closed）——因为改引用态角色的权限码
   * 等于把它从模板上摘下来，是一次**状态迁移**而不是普通改动。定制态 / 自建态不需要它。
   */
  confirmDetachFromTemplate?: boolean;
}

/** 写端点的成功载荷：后端 `ApiResponse.ok()` ⇒ `data` 为 `null`。 */
export type RoleWriteResult = null;

/** RM3. 本租户可见的角色模板清单 + 采用情况 */
export async function listRoleTemplatesApi() {
  return requestClient.get<RoleTemplateView[]>('/identity/role-templates');
}

/** RM4. 本租户角色目录（含来源态、有效权限、与模板的差异） */
export async function listRolesApi() {
  return requestClient.get<RoleView[]>('/identity/roles');
}

/** RM4. 单个角色详情（不存在 ⇒ `400 + 10011`） */
export async function getRoleApi(roleId: string) {
  return requestClient.get<RoleView>(
    `/identity/roles/${encodeURIComponent(roleId)}`,
  );
}

/**
 * TC1. 采用模板建**引用态**角色（`identity:role:manage`）
 *
 * **幂等**：同一模板重复采用返回既有角色（`adopted = false`），不新建、不报错；
 * 同 code 的**异来源**角色存在则 `400 + 10012`；模板不存在 `400 + 10020`。
 */
export async function adoptRoleTemplateApi(data: AdoptRoleTemplateParams) {
  return requestClient.post<AdoptRoleTemplateResult>(
    '/identity/roles/adopt-template',
    data,
  );
}

/**
 * TC3. 全量替换角色的**本地**权限码（`identity:role:manage`）
 *
 * 引用态角色必须带 `confirmDetachFromTemplate: true`，否则 `400 + 90008`。
 */
export async function changeRoleResourcesApi(
  roleId: string,
  data: ChangeRoleResourcesParams,
) {
  return requestClient.post<RoleWriteResult>(
    `/identity/roles/${encodeURIComponent(roleId)}/resources/change`,
    data,
  );
}

/**
 * PC5（租户侧）. 恢复为总控默认：定制态 ⇒ 引用态（`identity:role:manage`）
 *
 * **会丢弃本地定制**（本地码清空、`customized` 回到 false），此后权限只增不减地跟随模板。
 * 自建角色 / 已是引用态 ⇒ `400 + 90008`。
 */
export async function restoreRoleTemplateApi(roleId: string) {
  return requestClient.post<RoleWriteResult>(
    `/identity/roles/${encodeURIComponent(roleId)}/template/restore`,
  );
}

/**
 * TC4. 退役角色（`identity:role:manage`）
 *
 * 前置：非内置 ∧ `ACTIVE` ∧ **生效授予数为 0**。三条都由后端把关，
 * 失败原因在 `400 + 90008` 的 `msg` 里（要原样展示，不要吞掉）。
 */
export async function retireRoleApi(roleId: string) {
  return requestClient.post<RoleWriteResult>(
    `/identity/roles/${encodeURIComponent(roleId)}/retire`,
  );
}

/**
 * TC5. 重启角色（`identity:role:manage`）
 *
 * **不恢复已撤销的授予关系**：误退役的正确恢复路径是"重启角色 + 重新授予"。
 */
export async function reviveRoleApi(roleId: string) {
  return requestClient.post<RoleWriteResult>(
    `/identity/roles/${encodeURIComponent(roleId)}/revive`,
  );
}
