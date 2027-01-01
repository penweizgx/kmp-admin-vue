/**
 * 班级与学期 HTTP 契约（V4.4，T1~T11 唯一入口；T12/T13 属 `org` 模块）。
 * `Long` 字段一律 `string`，业务不存在为 `400 + 20002/20004`，租户头由全局拦截器补充。
 * 详见 docs/frontend/contracts/clazz.md 与 docs/frontend/design-notes.md#api-clazz
 */
import type {
  AcademicTermCreateRequest,
  AcademicTermReviseRequest,
  AcademicTermScope,
  AcademicTermType,
  ClazzCreateRequest,
  ClazzPageParams,
  ClazzPageResult,
  ClazzReviseRequest,
  ClazzStatus,
  ClazzTimeStatus,
  ClazzType,
} from './clazz-utils';
import type { SchoolStage } from './constants/school-stage';

import { requestClient } from '#/api/request';

import {
  ACADEMIC_TERM_SORT_FIELDS,
  buildQuery,
  CLAZZ_SORT_FIELDS,
  normalizePageQuery,
} from './clazz-utils';

export * from './clazz-utils';
export * from './constants/school-stage';

/** 所有写命令统一的回执（命令受理语义，**不含实体**）。 */
export interface CommandAcceptedResponse {
  aggregateId: string;
  eventTypes: string[];
  version: string;
}

/** 乐观锁冲突（`90009`）的 `data`。 */
export interface VersionConflictData {
  aggregateId: null | string;
  currentVersion: null | string;
}

/** 学期视图（T1 列表行 / T2 详情共用字段）。 */
export interface AcademicTermView {
  /** `null` = 租户级学期（与 `scope === 'TENANT'` 冗余，新代码判租户级用 `campusId === null`）。 */
  campusId: null | string;
  fromDate: string;
  name: string;
  /** 本学年第几个升级型学期（**系统排定的纯序号**）；自由型恒 `null`。 */
  ordinalInYear: null | number;
  schemeVersion: number;
  scope: AcademicTermScope;
  /** 系统推定学年（**只作表单默认值与提示**）；自由型恒 `null`。 */
  suggestedYear: null | number;
  termId: string;
  termType: AcademicTermType;
  timeStatus: ClazzTimeStatus;
  toDate: string;
  version: string;
  /** 人工可填的学年标识；自由型恒 `null`。 */
  year: null | number;
  /** 学年一致性**软提示**（只提示，不得因此隐藏或禁用数据）。 */
  yearWarning: boolean;
  yearWarningText: null | string;
}

/** 学期详情（T2）：仅详情下发引用状态（列表不做 N+1 计数）。 */
export interface AcademicTermDetailView extends AcademicTermView {
  /** 是否已被任何班级的 `startTermId` / `endTermId` 引用。 */
  referencedByClazz: boolean;
  /** 引用该学期的班级条数（去重）；`referencedByClazz === false` 时恒为 `0`。 */
  referencedByClazzCount: number;
}

/** 校区视图（T5）：**年级域的唯一依据**，也是 `campusId` 的唯一来源。 */
export interface CampusView {
  campusId: string;
  /** 可回退 `name`。 */
  fullPath: null | string;
  name: string;
  /** 存量校区可能为 `null`（**不用哨兵值**）⇒ 该项不可用于建班。 */
  stage: null | SchoolStage;
}

/** 班级视图（T7 列表行 / T8 详情共用字段）。 */
export interface ClazzView {
  campusId: string;
  campusName: null | string;
  /** 校区学段 code；列表与详情都下发，前端不必再回查校区。 */
  campusStage: null | string;
  /** 1..999；`null` = 未设置。 */
  capacity: null | number;
  clazzId: string;
  clazzType: ClazzType;
  /** 最近一次结班的业务日期（`YYYY-MM-DD`），仅作展示/分组/排序；`ACTIVE` 恒为 `null`。 */
  closedDate: null | string;
  /** 服务端派生的当前年级；前端**不重算**，`null` 显示「—」。 */
  currentGradeLevel: null | string;
  currentGradeName: null | string;
  /** 服务端派生的展示名（升级制形如「中班·太阳班」；非升级制 = `name`）。 */
  displayName: string;
  endTermId: null | string;
  endTermName: null | string;
  /** 非升级制的静态年级标签（升级制恒为 `null`）。 */
  gradeLevel: null | string;
  /** 越出年级域 ⇒ 提示"应结班"（**不是错误**，不禁用、不隐藏、不自动结班）。 */
  graduationWarning: boolean;
  graduationWarningText: null | string;
  name: string;
  /** 服务端解释本次派生所用的学期（详情页必须展示它）。 */
  resolvedTermId: string;
  resolvedTermName: null | string;
  /** 升级制的起始年级（锚点，创建后不可改）。 */
  startGradeLevel: null | string;
  startTermId: string;
  startTermName: null | string;
  status: ClazzStatus;
  timeStatus: ClazzTimeStatus;
  version: string;
}

/**
 * 班级详情（T8）。
 *
 * `effectiveFromDate` / `effectiveToDate` 是"有效期"展示派生值，**只在详情下发**；
 * 结束学期为空 ⇒ `effectiveToDate === null` 表示**"未定"**，前端不得渲染成
 * `1970-01-01` / `9999-01-01` 之类哨兵值。
 */
export interface ClazzDetailView extends ClazzView {
  effectiveFromDate: null | string;
  effectiveToDate: null | string;
}

/** 结班（T10）；`closeDate` 只进事件与 `opt_*`，**不写入班级字段**。 */
export interface ClazzCloseRequest {
  closeDate: string;
  commandId: string;
  endTermId?: null | string;
  expectedVersion?: string;
  reason: string;
  traceId?: string;
}

/** 重开（T11）；仅 `CLOSED` 状态可重开。 */
export interface ClazzReopenRequest {
  commandId: string;
  reason: string;
  traceId?: string;
}

/** 学期列表 query（T1）。 */
export type AcademicTermListQuery = {
  /** 决定 `timeStatus` 的派生口径（缺省 = 业务今天）；**可筛**。 */
  asOfDate?: string;
  /**
   * 传值 = 返回「该校区可用集合」= **该校区级 ∪ 租户级**（校区级覆盖租户默认）；
   * 不传 = 全部。**前端只用这一个端点拿完整集合，不自己合并两个来源**。
   */
  campusId?: string;
  keyword?: string;
  ordinalInYear?: number;
  schemeVersion?: number;
  termType?: AcademicTermType;
  timeStatus?: ClazzTimeStatus;
  year?: number;
} & ClazzPageParams;

/** 校区列表 query（T5）。 */
export type CampusListQuery = {
  keyword?: string;
  stage?: SchoolStage;
};

/** 班级列表 query（T7）。 */
export type ClazzListQuery = {
  asOfDate?: string;
  campusId?: string;
  clazzType?: ClazzType;
  /**
   * 年级 code。⚠️ **匹配对象取决于是否同时传 `termId`**：传了 ⇒ 升级制按该学期下的
   * **派生**年级匹配；没传 ⇒ 只匹配静态 `gradeLevel`，升级制班级不参与。
   */
  gradeLevel?: string;
  keyword?: string;
  status?: ClazzStatus;
  termId?: string;
  timeStatus?: ClazzTimeStatus;
} & ClazzPageParams;

/** 班级详情 query（T8）。 */
export type ClazzDetailQuery = {
  asOfDate?: string;
  /** 指定解释学期；与 `asOfDate` 同时传时以 `termId` 为准。 */
  termId?: string;
};

function pageQueryString(
  query: ClazzPageParams | undefined,
  allowedFields: readonly string[],
): string {
  const normalized = normalizePageQuery(query, allowedFields);
  return buildQuery({
    ...query,
    page: normalized.page,
    size: normalized.size,
    sort: normalized.sort.map(formatSortItem),
  });
}

function searchSuffix(search: string): string {
  return search ? `?${search}` : '';
}

function formatSortItem(item: {
  direction: 'asc' | 'desc';
  field: string;
}): string {
  return `${item.field},${item.direction}`;
}

/** T1. 学期分页列表（默认排序 `year desc, fromDate asc`）。 */
export async function listAcademicTermsApi(query: AcademicTermListQuery = {}) {
  const search = pageQueryString(query, ACADEMIC_TERM_SORT_FIELDS);
  return requestClient.get<ClazzPageResult<AcademicTermView>>(
    `/org/academic-terms${searchSuffix(search)}`,
  );
}

/** T2. 学期详情（下发 `referencedByClazz` + `referencedByClazzCount`）。 */
export async function getAcademicTermApi(termId: string) {
  return requestClient.get<AcademicTermDetailView>(
    `/org/academic-terms/${encodeURIComponent(termId)}`,
  );
}

/** T3. 定义学期（升级型 / 自由型分流）。 */
export async function createAcademicTermApi(data: AcademicTermCreateRequest) {
  return requestClient.post<CommandAcceptedResponse>(
    '/org/academic-terms',
    data,
  );
}

/** T4. 修订学期（被引用后改 `year`/边界需 `confirmReinterpretHistory: true`）。 */
export async function reviseAcademicTermApi(
  termId: string,
  data: AcademicTermReviseRequest,
) {
  return requestClient.post<CommandAcceptedResponse>(
    `/org/academic-terms/${encodeURIComponent(termId)}/revise`,
    data,
  );
}

/** T5. 校区列表（**不分页**，只返回 `CAMPUS`；年级域依据 `stage`）。 */
export async function listCampusesApi(query: CampusListQuery = {}) {
  const search = buildQuery({ keyword: query.keyword, stage: query.stage });
  return requestClient.get<CampusView[]>(
    `/org/campuses${searchSuffix(search)}`,
  );
}

/** T6. 建班级。 */
export async function createClazzApi(data: ClazzCreateRequest) {
  return requestClient.post<CommandAcceptedResponse>('/org/clazzes', data);
}

/** T7. 班级分页列表（默认排序 `id asc`）。 */
export async function listClazzesApi(query: ClazzListQuery = {}) {
  const search = pageQueryString(query, CLAZZ_SORT_FIELDS);
  return requestClient.get<ClazzPageResult<ClazzView>>(
    `/org/clazzes${searchSuffix(search)}`,
  );
}

/** T8. 班级详情（可带 `termId` 指定解释学期）。 */
export async function getClazzApi(
  clazzId: string,
  query: ClazzDetailQuery = {},
) {
  const search = buildQuery({
    asOfDate: query.asOfDate,
    termId: query.termId,
  });
  return requestClient.get<ClazzDetailView>(
    `/org/clazzes/${encodeURIComponent(clazzId)}${searchSuffix(search)}`,
  );
}

/** T9. 修订班级。 */
export async function reviseClazzApi(
  clazzId: string,
  data: ClazzReviseRequest,
) {
  return requestClient.post<CommandAcceptedResponse>(
    `/org/clazzes/${encodeURIComponent(clazzId)}/revise`,
    data,
  );
}

/** T10. 结班。 */
export async function closeClazzApi(clazzId: string, data: ClazzCloseRequest) {
  return requestClient.post<CommandAcceptedResponse>(
    `/org/clazzes/${encodeURIComponent(clazzId)}/close`,
    data,
  );
}

/** T11. 重开（误结班更正；复用 `org:clazz:close` 权限码）。 */
export async function reopenClazzApi(
  clazzId: string,
  data: ClazzReopenRequest,
) {
  return requestClient.post<CommandAcceptedResponse>(
    `/org/clazzes/${encodeURIComponent(clazzId)}/reopen`,
    data,
  );
}
