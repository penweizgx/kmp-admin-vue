/**
 * 组织节点枚举（T17 `GET /api/org/nodes`）HTTP 契约：不分页，组织选择器唯一数据源（含总部/校区/部门，不含 `stage`）。
 * `nodeId`/`parentId` 为字符串，`nodeTypeName` 原样展示；与 T5（`/api/org/campuses`）分工并存。
 * 详见 docs/frontend/design-notes.md#api-org-node
 */
import { requestClient } from '#/api/request';

/** 组织节点类型（2026-09-18 起校区类型是 `CAMPUS`，旧口径的 `TENANT` 已废弃）。 */
export type OrgNodeType = 'CAMPUS' | 'DEPARTMENT' | 'HQ';

/** 组织节点枚举的一行（后端 `OrgNodeBriefResponse` / 读模型 RM5 `OrgNodeBriefView`）。 */
export interface OrgNodeBrief {
  /** 祖先链用 `/` 拼接；顶层单位就是它自己的名字。正常数据下恒非空。 */
  fullPath: null | string;
  name: string;
  /** `Long` ⇒ 字符串。 */
  nodeId: string;
  nodeType: OrgNodeType;
  /** 中文名（总部 / 校区 / 部门）——**原样展示，前端不复刻映射**。 */
  nodeTypeName: string;
  /** 顶层单位为 `null`。 */
  parentId: null | string;
}

/** T17 查询参数。 */
export interface OrgNodeListQuery {
  /**
   * 不传 = **顶层单位**（总部 + 全部校区，`parent_id IS NULL`）；
   * 传 = 该节点的**直接子节点**（本阶段即该单位下的部门；指向部门时合法但恒 `[]`）。
   *
   * 非法值（不存在 / 不属于本租户 / 已软删）⇒ `400 + 20001`。
   */
  parentId?: string;
  /**
   * 可选类型过滤（`HQ` / `CAMPUS` / `DEPARTMENT`）。与 `parentId` 是 **AND** 关系。
   *
   * ⚠️ **`CLAZZ` 不在取值域内**：班级不在 `t_org_node` 表里（班级清单是 T7），
   * 传它会 `400 + 90001 + data.fieldErrors.type`——不要试着用本端点拿班级。
   */
  type?: OrgNodeType;
}

/**
 * T17. 组织节点枚举（数组、不分页、按 `nodeId` 升序）。
 *
 * 权限码 **`org:node:read`**（与 UC-Q1 节点详情同一个码）。缺码时调用方**不该发这个请求**
 * （后端 `@PreAuthorize` 会回 403，只有红 toast），门控见
 * `views/staffing/employee/composables/useEmployeeAccess.ts`。
 */
export async function listOrgNodesApi(
  query: OrgNodeListQuery = {},
): Promise<OrgNodeBrief[]> {
  const search = new URLSearchParams();
  if (query.parentId) search.set('parentId', query.parentId);
  if (query.type) search.set('type', query.type);
  const suffix = search.toString() ? `?${search.toString()}` : '';
  return requestClient.get<OrgNodeBrief[]>(`/org/nodes${suffix}`);
}
