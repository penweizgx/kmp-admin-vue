import type { PermissionResource } from '#/api/permission-utils';
/**
 * 基础角色（平台角色模板）的**纯逻辑**（无组件、无请求依赖，可直接用例化）
 *
 * 契约来源：2026-11 平台角色模板端点（`kmp3` 平台身份判定、SD-3 无权限码），
 * 前端摘要见 `docs/API-CONTRACT.md`「平台角色模板」一节。
 *
 * ## 三条写死在纯函数里的判定
 *
 * 1. **码集合只能同层**：`TENANT` 模板只能选租户层码、`PLATFORM` 模板只能选平台层码，
 *    跨层会被后端拒绝（租户侧 `10015 PERMISSION_TIER_MISMATCH` 同族规则）。
 *    因此选项构造按模板 `tier` 过滤，切换层级时页面必须清空已选码。
 * 2. **码集合不是永远可改**：`BUILTIN` 模板（平台内置）与 `ALL_TENANT_CODES`
 *    （判决式全集，随目录变化）的码集合由平台统一维护，修订时只读。
 * 3. **修订时"没动"就不传**：`resourceCodes`/`retainedCodes` 为 `null` 表示不改，
 *    传空数组会被后端当成"把码全删了"——正是全量替换语义下最容易误删权限的地方。
 *
 * 另外 `retainedCodes`（退役码保留清单）当前**没有 UI**（需求未验收、复杂度另算）：
 * 定义时传空数组，修订时传 `null` 保留后端原值。这条限制写在页面头注释里，
 * 不允许用"猜一个清单"的方式糊过去。
 */
import type {
  DefinePlatformRoleTemplateRequest,
  PlatformRoleTemplateCodeSetKind,
  PlatformRoleTemplateSource,
  PlatformRoleTemplateStatus,
  PlatformRoleTemplateTier,
  PlatformRoleTemplateView,
  RevisePlatformRoleTemplateRequest,
} from '#/api/platform';

import { UNGROUPED_CODE_GROUP, UNKNOWN_CODE_GROUP } from '#/api/role-utils';
import { ErrorCode, pickApiResponse, resolveErrorMessage } from '#/api/types';

// ── 标签与颜色映射（列表 / 弹窗 / 用例共用）────────────────────────────────

export function resolveTierLabel(tier: PlatformRoleTemplateTier): string {
  return tier === 'PLATFORM' ? '平台层' : '租户层';
}

export function resolveTierColor(tier: PlatformRoleTemplateTier) {
  return tier === 'PLATFORM' ? 'purple' : 'blue';
}

export function resolveStatusLabel(status: PlatformRoleTemplateStatus): string {
  return status === 'ACTIVE' ? '启用' : '已退役';
}

export function resolveStatusColor(status: PlatformRoleTemplateStatus) {
  return status === 'ACTIVE' ? 'green' : 'default';
}

export function resolveSourceLabel(source: PlatformRoleTemplateSource): string {
  return source === 'BUILTIN' ? '内置' : '手工定义';
}

export function resolveSourceColor(source: PlatformRoleTemplateSource) {
  return source === 'BUILTIN' ? 'geekblue' : 'default';
}

export function resolveCodeSetKindLabel(
  kind: PlatformRoleTemplateCodeSetKind,
): string {
  return kind === 'ALL_TENANT_CODES' ? '全部租户层码' : '显式清单';
}

// ── 可选权限码（按模板层级过滤 + 按顶层目录分组）────────────────────────────

/** 一个可勾选的权限码（`code` 是 `permissionCode`，即写进 `resourceCodes` 的值）。 */
export interface RoleTemplateCodeOption {
  code: string;
  /** 展示名（目录节点名；查不到时回落为码本身） */
  label: string;
  /** 顶层目录名（与后端 `ResourceDisplay.groupName` 同口径） */
  group: string;
  /** 不在资源目录里（历史码 / 已退役码），只可能出现在"已选"回显中 */
  missingInCatalog: boolean;
}

/** 取资源节点的**最顶层祖先**名字作为分组名（目录里没有分组时兜底「其它」）。 */
function topLevelGroupName(
  resource: PermissionResource,
  byCode: Map<string, PermissionResource>,
): string {
  let current = resource;
  const seen = new Set<string>();
  while (current.parentCode) {
    if (seen.has(current.code)) break;
    seen.add(current.code);
    const parent = byCode.get(current.parentCode);
    if (!parent) break;
    current = parent;
  }
  return current.name?.trim() || UNGROUPED_CODE_GROUP;
}

/**
 * 构造"该层级可绑定的权限码"清单。
 *
 * - 只收 `tier` 与模板层级一致的节点（老数据没有 `tier` 时按 `TENANT` 处理，
 *   与 `permission-utils` 的现状一致）；
 * - 只收有 `permissionCode` 的节点（`DIRECTORY` 节点不承载权限码）；
 * - `selected` 里出现但目录里查不到的码**照样列出来**并标 `missingInCatalog`：
 *   修订场景下如果不列，用户看不出这个模板还绑着一批历史码；
 * - 输出按分组、展示名、码排序，便于用例断言与用户定位。
 */
export function buildTierCodeOptions(
  resources: PermissionResource[],
  tier: PlatformRoleTemplateTier,
  selected: string[] = [],
): RoleTemplateCodeOption[] {
  const byCode = new Map<string, PermissionResource>();
  for (const resource of resources) {
    if (resource.code) byCode.set(resource.code, resource);
  }

  const options = new Map<string, RoleTemplateCodeOption>();
  for (const resource of resources) {
    const permissionCode = resource.permissionCode?.trim();
    if (!permissionCode) continue;
    // 老节点没有 tier 时按租户层处理（与 `api/permission-utils` 的展示口径一致）
    const resourceTier = resource.tier ?? 'TENANT';
    if (resourceTier !== tier) continue;
    if (options.has(permissionCode)) continue;
    options.set(permissionCode, {
      code: permissionCode,
      group: topLevelGroupName(resource, byCode),
      label: resource.name?.trim() || permissionCode,
      missingInCatalog: false,
    });
  }

  for (const raw of selected) {
    const code = raw?.trim();
    if (!code || options.has(code)) continue;
    options.set(code, {
      code,
      group: UNKNOWN_CODE_GROUP,
      label: code,
      missingInCatalog: true,
    });
  }

  return [...options.values()].toSorted(
    (a, b) =>
      a.group.localeCompare(b.group, 'zh-Hans-CN') ||
      a.label.localeCompare(b.label, 'zh-Hans-CN') ||
      a.code.localeCompare(b.code, 'zh-Hans-CN'),
  );
}

/** 勾选清单 → 按分组聚合（`CheckboxGroup` 分组渲染用）。 */
export function groupRoleTemplateCodeOptions(
  options: RoleTemplateCodeOption[],
): Array<{ group: string; options: RoleTemplateCodeOption[] }> {
  const groups = new Map<string, RoleTemplateCodeOption[]>();
  for (const option of options) {
    const list = groups.get(option.group) ?? [];
    list.push(option);
    groups.set(option.group, list);
  }
  return [...groups.entries()]
    .map(([group, list]) => ({ group, options: list }))
    .toSorted((a, b) => a.group.localeCompare(b.group, 'zh-Hans-CN'));
}

// ── 码集合可编辑性 / 操作可用性 ─────────────────────────────────────────────

/**
 * 修订时能否改码集合。
 *
 * 只有「手工定义 + 显式清单」的模板可以改：内置模板跟着平台发版走，
 * `ALL_TENANT_CODES` 是判决式全集（明天目录一变它就变），都不该由这个页面改。
 */
export function isCodeSetEditable(
  view: Pick<PlatformRoleTemplateView, 'codeSetKind' | 'source'>,
): boolean {
  return view.source === 'MANUAL' && view.codeSetKind === 'EXPLICIT';
}

export function canRetireRoleTemplate(
  view: Pick<PlatformRoleTemplateView, 'status'>,
): boolean {
  return view.status === 'ACTIVE';
}

export function canReviveRoleTemplate(
  view: Pick<PlatformRoleTemplateView, 'status'>,
): boolean {
  return view.status === 'RETIRED';
}

/** 两个码集合是否完全一致（忽略顺序与重复）——修订时据此判断"到底改没改"。 */
export function isSameCodeSet(a: string[], b: string[]): boolean {
  const left = [...new Set(a)].toSorted();
  const right = [...new Set(b)].toSorted();
  return (
    left.length === right.length && left.every((code, i) => code === right[i])
  );
}

// ── 表单状态与请求体 ────────────────────────────────────────────────────────

/** 定义 / 修订弹窗共用的表单状态。 */
export interface RoleTemplateFormState {
  description: string;
  isAssignable: boolean;
  name: string;
  /** 已勾选的权限码（`permissionCode`） */
  resourceCodes: string[];
  roleCode: string;
  tenantCustomizable: boolean;
  tenantUsable: boolean;
  templateCode: string;
  tier: PlatformRoleTemplateTier;
}

/** 新建表单初值（手工定义 ⇒ 层级默认租户层，三个开关按"租户可用、可定制、可授予"起步）。 */
export function createRoleTemplateFormState(
  tier: PlatformRoleTemplateTier = 'TENANT',
): RoleTemplateFormState {
  return {
    description: '',
    isAssignable: true,
    name: '',
    resourceCodes: [],
    roleCode: '',
    tenantCustomizable: true,
    tenantUsable: true,
    templateCode: '',
    tier,
  };
}

/** 修订表单初值：从列表行回填（`tier` / `templateCode` / `roleCode` 只读）。 */
export function createReviseFormState(
  view: PlatformRoleTemplateView,
): RoleTemplateFormState {
  return {
    description: view.description ?? '',
    isAssignable: view.isAssignable,
    name: view.name,
    resourceCodes: view.permissions.map((item) => item.permissionCode),
    roleCode: view.roleCode,
    tenantCustomizable: view.tenantCustomizable,
    tenantUsable: view.tenantUsable,
    templateCode: view.templateCode,
    tier: view.tier,
  };
}

/**
 * 定义请求体（P8）。
 *
 * `retainedCodes` 传空数组：本版本不提供"退役码保留清单"编辑入口，
 * 定义即"没有需要保留的历史码"；后续增量补 UI 时改这里。
 */
export function buildDefinePayload(
  form: RoleTemplateFormState,
): DefinePlatformRoleTemplateRequest {
  return {
    description: form.description.trim() || null,
    isAssignable: form.isAssignable,
    name: form.name.trim(),
    resourceCodes: [...new Set(form.resourceCodes)],
    retainedCodes: [],
    roleCode: form.roleCode.trim(),
    tenantCustomizable: form.tenantCustomizable,
    tenantUsable: form.tenantUsable,
    templateCode: form.templateCode.trim(),
    tier: form.tier,
  };
}

/**
 * 修订请求体（P9）。
 *
 * - `templateCode` 以**列表行**为准，不读表单（修订不允许改标识）；
 * - 码集合不可编辑或用户没改动时传 `null`（= 后端保留原值），**绝不传空数组**；
 * - `retainedCodes` 始终 `null`：本版本不提供编辑入口，必须保留后端原值。
 */
export function buildRevisePayload(
  view: Pick<PlatformRoleTemplateView, 'templateCode'>,
  form: RoleTemplateFormState,
  options: { codeSetChanged: boolean; codeSetEditable: boolean },
): RevisePlatformRoleTemplateRequest {
  return {
    description: form.description.trim() || null,
    isAssignable: form.isAssignable,
    name: form.name.trim(),
    retainedCodes: null,
    resourceCodes:
      options.codeSetEditable && options.codeSetChanged
        ? [...new Set(form.resourceCodes)]
        : null,
    templateCode: view.templateCode,
    tenantCustomizable: form.tenantCustomizable,
    tenantUsable: form.tenantUsable,
  };
}

// ── 错误归一 ────────────────────────────────────────────────────────────────

/** 错误种类：403（不是平台管理员）/ 网络层拿不到响应 / 其它业务失败。 */
export type RoleTemplateErrorKind = 'business' | 'forbidden' | 'network';

export interface RoleTemplateErrorInfo {
  code?: number;
  kind: RoleTemplateErrorKind;
  /** 后端 `msg`（业务失败时优先展示，原因只在 msg 里） */
  message: string;
}

/**
 * 归一错误，供页面决定"显示 403 提示"还是"显示后端原因"。
 *
 * 这些端点没有权限码（SD-3），因此 `403` 的唯一含义是**当前账号不是平台管理员**；
 * 把它显示成"没有数据"会让人以为平台上一个基础角色都没有。
 */
export function describeRoleTemplateError(
  error: unknown,
): RoleTemplateErrorInfo {
  const body = pickApiResponse(error);
  const code = body?.code;
  if (code === undefined) {
    return {
      kind: 'network',
      message: '网络异常或后端无响应，请稍后重试',
    };
  }
  if (code === ErrorCode.ACCESS_DENIED) {
    return {
      code,
      kind: 'forbidden',
      message: '当前账号不是平台管理员',
    };
  }
  return {
    code,
    kind: 'business',
    message: resolveErrorMessage(code, body?.msg, `请求失败（业务码 ${code}）`),
  };
}
