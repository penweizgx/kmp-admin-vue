/**
 * 组织选择器的**纯逻辑**（无 Vue、无 HTTP、不引 `#/`，可直接用例化）。
 *
 * 数据源是 T17 `GET /api/org/nodes`（`docs/API.md` §2 的 11a 行）。本文件只做
 * "响应行 → 下拉选项"的映射与过滤，**不发请求、不持有状态**。
 *
 * ## 为什么要把 `nodeType` 判一遍
 *
 * 不传 `parentId` 时后端回的是**顶层单位**（总部 `HQ` + 校区 `CAMPUS`）；
 * 传了 `parentId` 时回的是该节点的直接子节点（部门 `DEPARTMENT`）。
 * 两条路径各自的取值域本来是不重叠的，但接口**没有把"这是哪一种"写进参数**——
 * 万一后端将来放开分层，把 `HQ` / `CAMPUS` 混进"部门多选"就是一次静默的数据错误。
 * 因此这里按 `nodeType` 显式过滤，而不是"相信调用方传对了参数"。
 */

/** 组织节点枚举行的最小结构（结构类型，避免纯模块依赖 `#/api/org-node`）。 */
export interface OrgNodeLike {
  fullPath?: null | string;
  name: string;
  nodeId: string;
  nodeType: string;
  nodeTypeName?: string;
  parentId?: null | string;
}

/** 下拉选项（统一形状：`label` 给用户看，`value` 是要提交的 id）。 */
export interface OrganizationNodeOption {
  /** 展示名（优先 `fullPath`，它含祖先链）。 */
  label: string;
  name: string;
  nodeId: string;
  /** 类型中文名（总部 / 校区 / 部门）——后端 `nodeTypeName`，前端不复刻映射。 */
  nodeTypeName: string;
}

const UNKNOWN_TYPE_NAME = '节点';

function toOption(node: OrgNodeLike): OrganizationNodeOption {
  return {
    label: node.fullPath || node.name,
    name: node.name,
    nodeId: node.nodeId,
    nodeTypeName: node.nodeTypeName || UNKNOWN_TYPE_NAME,
  };
}

/**
 * 顶层单位（总部 + 校区）→ 选项。
 *
 * 刻意**不过滤**：`unitId` 既可以是总部也可以是校区（两者都是"单位"），
 * 过滤掉总部会让"我就是园所总部的行政"这类员工无单位可选。
 */
export function toUnitOptions(
  nodes: readonly OrgNodeLike[] | undefined,
): OrganizationNodeOption[] {
  return (nodes ?? [])
    .filter((node) => node.nodeType === 'CAMPUS' || node.nodeType === 'HQ')
    .map((node) => toOption(node));
}

/**
 * 部门 → 选项（只保留 `nodeType === 'DEPARTMENT'`）。
 *
 * 传 `parentId` 指向**部门**时后端合法地返回 `[]`（部门不可再分层），
 * 因此这里空结果是正常状态，不是错误。
 */
export function toDepartmentOptions(
  nodes: readonly OrgNodeLike[] | undefined,
): OrganizationNodeOption[] {
  return (nodes ?? [])
    .filter((node) => node.nodeType === 'DEPARTMENT')
    .map((node) => toOption(node));
}

/** 选项里是否含该 id（表单回填前校验：单位被删掉时不该静默保留一个悬空 id）。 */
export function hasOption(
  options: readonly OrganizationNodeOption[],
  nodeId: null | string | undefined,
): boolean {
  if (!nodeId) return false;
  return options.some((option) => option.nodeId === nodeId);
}

/** 部门 id 集合归一：去重 + 丢掉空值（后端是 `Set<Long>`，重复提交只是噪声）。 */
export function normalizeDepartmentIds(
  departmentIds: readonly string[] | undefined,
): string[] {
  const seen = new Set<string>();
  for (const id of departmentIds ?? []) {
    const trimmed = id?.trim();
    if (trimmed) seen.add(trimmed);
  }
  return [...seen];
}

/**
 * 判定单位变更时是否清空已选部门（首次挂载/此前无单位/单位未变时不清空，防误清回填值）。
 * 详见 docs/frontend/design-notes.md#util-org-options
 * @param prevUnitId 上一次生效单位 id（首次为 `undefined`）
 * @param nextUnitId 本次生效单位 id
 * @param selectedCount 当前已选部门数
 */
export function shouldClearDepartmentsOnUnitChange(
  prevUnitId: null | string | undefined,
  nextUnitId: null | string | undefined,
  selectedCount: number,
): boolean {
  if (selectedCount === 0) return false;
  if (prevUnitId === undefined || prevUnitId === null) return false;
  return prevUnitId !== nextUnitId;
}
