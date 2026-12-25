/**
 * 权限资源维护（`/api/permission-resources`）
 *
 * 后端把「UI 资源树」与「权限码目录」合成同一份数据（表 `p_resource`）：
 * **目录（DIRECTORY）→ 菜单（MENU）→ 按钮（BUTTON）** 三层，每个需要授权的按钮挂一个权限码。
 * 本模块给资源管理页面用——`/api/identity/{menus,resources}` 只能看，这组 CRUD 才能维护。
 *
 * 三条口径（依据 `kmp3/docs/API.md` §5.7）：
 *
 *  1. **平台级端点，不带 `X-Tenant-Id`**。它们操作的是平台级资源目录，
 *     带上租户头会被当作"要进这个租户"。判定在 `./tenant`（前缀清单里已有 `/permission-resources`）。
 *  2. **更新是全量替换**：没传的可空字段会被**清空**（不是"只改传了的字段"）。
 *     因此编辑表单必须回填全部字段，否则一次保存就把没动过的字段抹掉——
 *     与员工改档（`/staffing/employees/{id}/profile`）是同一个坑。
 *  3. **清单是扁平数组**，要树就自己按 `parentCode` 组（见 `./permission-utils`）。
 *
 * 另注：节点的 `source`（CODE/MANUAL）是后端做用户级菜单过滤的依据，前端页面**不依赖**它；
 * "代码目录资源不可改删"由后端错误码 `10018` 守护。
 */
import type {
  PermissionResource,
  PermissionResourceType,
  PermissionTier,
} from './permission-utils';

import { requestClient } from '#/api/request';

export type { PermissionResource, PermissionResourceType, PermissionTier };

/** 单查/清单条目的公共外壳：资源 + 登记来源与时间 */
export interface PermissionResourceDetail {
  /** 最近一次登记/维护时间（UTC）——可作列表里的"更新时间" */
  registeredAt: string;
  resource: PermissionResource;
}

/** 清单条目：后端刻意保留 `source`/`registeredAt` 外壳，节点本体在 `resource` 里 */
export interface PermissionResourceListItem {
  source: 'CODE' | 'MANUAL';
  registeredAt: string;
  resource: PermissionResource;
}

/** 创建请求（`code` 必传） */
export interface CreatePermissionResourceParams {
  code: string;
  type: PermissionResourceType;
  parentCode?: null | string;
  name: string;
  icon?: null | string;
  route?: null | string;
  component?: null | string;
  visible?: boolean;
  sort?: number;
  permissionCode?: null | string;
  tier?: PermissionTier;
}

/**
 * 更新请求（**全量替换**）
 *
 * 路径里的 `code` 已经标识了资源，请求体**不要再传 `code`**（§5.7）。
 */
export type UpdatePermissionResourceParams = Omit<
  CreatePermissionResourceParams,
  'code'
>;

/**
 * 写端点的成功载荷
 *
 * ⚠️ `API.md` §5.7 **只给了错误表，没给成功响应形状**（见 `docs/permission-resource/PLAN.md` Q2）。
 * 按同仓库其他命令端点的惯例它应当是 `{aggregateId, recordedEvents}` 回执，
 * 但也可能是 `data: null`。因此这里**声明为 `unknown` 并明确"页面不依赖其内容"**——
 * 成功即重新拉清单，两种实际形状都不会让代码出错。
 *
 * 等后端补上响应示例后，把它收窄成确切类型。
 */
export type PermissionResourceWriteResult = unknown;

/** 活动资源扁平清单（按 `sort`、`code` 排序；前端自行组树） */
export async function getPermissionResourcesApi() {
  const items = await requestClient.get<PermissionResourceListItem[]>(
    '/permission-resources',
  );

  // §5.7 清单返回 `{ source, registeredAt, resource }[]`；
  // 页面只消费资源树，解包后继续沿用扁平 `PermissionResource[]` 的模型。
  return items.map((item) => item.resource);
}

/** 单个活动资源 */
export async function getPermissionResourceApi(code: string) {
  return requestClient.get<PermissionResourceDetail>(
    `/permission-resources/${encodeURIComponent(code)}`,
  );
}

/** 创建 `MANUAL` 节点 */
export async function createPermissionResourceApi(
  data: CreatePermissionResourceParams,
) {
  return requestClient.post<PermissionResourceWriteResult>(
    '/permission-resources',
    data,
  );
}

/** 全量更新 `MANUAL` 节点 */
export async function updatePermissionResourceApi(
  code: string,
  data: UpdatePermissionResourceParams,
) {
  return requestClient.post<PermissionResourceWriteResult>(
    `/permission-resources/${encodeURIComponent(code)}/update`,
    data,
  );
}

/** 删除 `MANUAL` 节点（软删；标 `retired_at`，不物理删除） */
export async function deletePermissionResourceApi(code: string) {
  return requestClient.post<PermissionResourceWriteResult>(
    `/permission-resources/${encodeURIComponent(code)}/delete`,
  );
}
