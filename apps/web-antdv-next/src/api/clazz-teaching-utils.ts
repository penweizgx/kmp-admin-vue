/**
 * 班级任教名单（F4-A）读侧纯逻辑与教师选择器状态机；不引 `#/api/request` 便于 vitest 单测。
 * 口径：Long 为字符串、保留后端行序、`200 + []` 为正常空态、同班可多名班主任（逐行计数）。
 * 详见 docs/frontend/design-notes.md#api-clazz-teaching
 */
import type {
  EmployeePageResult,
  EmployeePageState,
  EmployeeView,
  TeachingType,
} from './employee-utils';

import {
  normalizeEmployeeKeyword,
  normalizeEmployeePage,
} from './employee-utils';
import { ErrorCode, pickApiResponse, resolveErrorMessage } from './types';

// ── 读端点：类型与取数 ───────────────────────────────────────────────────────

/**
 * 任教段（**班级维度**，F4-A 读侧）。
 *
 * ⚠️ 与员工详情的 `TeachingAssignmentView` **刻意不同形**：那里带班级名/校区/`endDate`/`isOpen`
 * （以员工为主体、含历史段），这里**只返回生效中的段**（`end_date IS NULL`），
 * 所以没有 `endDate`/`isOpen`（恒定的字段只会造出永远不命中的分支），也不回班级名与校区
 * （那是 T8 班级详情的职责）。**两处不要互相当别名用**。
 */
export interface ClazzTeachingView {
  /** 该任教段派生的角色 code（`teacher-head` / `teacher` / `teacher-life`）。 */
  derivedRoleCode: string;
  /** `Long` ⇒ JSON **字符串**；禁止 `Number()`。 */
  employeeId: string;
  employeeName: string;
  /** `DATE` ⇒ `"YYYY-MM-DD"`。 */
  fromDate: string;
  type: TeachingType;
  /** 后端下发的中文名——**界面用它**，`resolveTeachingTypeLabel` 只作兜底。 */
  typeName: string;
}

/**
 * 读取读侧载荷（纯函数）。
 *
 * 契约保证 `data` **直接是数组**（空为 `[]`，不是 `null`）。这里读到非数组（`null`、
 * 对象、脏值）时回落 `[]` 而不是抛错：页面不该因为一个字段形状异常整块崩掉，
 * 而"回落空数组"与契约的正常空态**同一个渲染路径**，不会把脏值伪装成错误。
 */
export function readClazzTeachingList(data: unknown): ClazzTeachingView[] {
  return Array.isArray(data) ? (data as ClazzTeachingView[]) : [];
}

/** 该班是否已有"同一员工 + 同一类型"的生效任教段（后端会答 `30011`）。 */
export function findClazzTeaching(
  rows: readonly ClazzTeachingView[] | undefined,
  employeeId: null | string | undefined,
  type: null | string | undefined,
): ClazzTeachingView | null {
  if (!employeeId || !type) return null;
  return (
    rows?.find((row) => row.employeeId === employeeId && row.type === type) ??
    null
  );
}

/** 逐类型计数（**只统计出现的类型**，顺序沿用服务端行序里的首次出现顺序）。 */
export function countClazzTeachingsByType(
  rows: readonly ClazzTeachingView[] | undefined,
): { count: number; type: TeachingType }[] {
  const counts = new Map<TeachingType, number>();
  for (const row of rows ?? []) {
    counts.set(row.type, (counts.get(row.type) ?? 0) + 1);
  }
  return [...counts.entries()].map(([type, count]) => ({ count, type }));
}

// ── 错误分类：区分「正常空态」与「真异常」────────────────────────────────────

/** 读侧失败的三种成因（界面据此决定文案与能否重试）。 */
export type ClazzTeachingErrorKind = 'denied' | 'failed' | 'notFound';

/** 读侧失败的描述。 */
export interface ClazzTeachingError {
  code?: number;
  kind: ClazzTeachingErrorKind;
  /** 给用户看的一句话（未登记文案的码回落后端 `msg`）。 */
  message: string;
  /** 后端原始 `msg`。 */
  rawMessage?: string;
}

/**
 * 任意异常 → `{code, kind, message}`。
 *
 * | `code` | kind | 依据 |
 * |---|---|---|
 * | `90001`（`PARAM_INVALID`） | `notFound` | 本端点**只有 `clazzId` 一个参数**，且契约 §4.7 规定"`clazzId` 不存在（含已逻辑删除）⇒ `400 + 90001`" ⇒ 这个码在本端点上**只可能是班级不存在**。答 `200 + []` 会把"拼错的 id"显示成"该班暂无任课教师"，那是**静默的错误答案**，所以后端选了响亮拒绝，前端也必须把它显示成"班级不存在"而不是"没有老师" |
 * | `403`（`ACCESS_DENIED`） | `denied` | 网关/权限层拒绝，不是数据问题 |
 * | 其它业务码 / 网络 / 5xx | `failed` | 一律按"加载失败 + 可重试"处理 |
 *
 * ⚠️ **`20002`（`CLAZZ_NOT_FOUND`）刻意不映射成 `notFound`**：契约 §4.7 明文不用它
 * （那是 org 段位的码，读侧不该由 staffing 发）。若后端真答了 `20002`，说明实现偏离契约，
 * 这里**不替它兜底**——按 `failed` 显示并露出后端原文，比"猜它是什么意思"诚实。
 */
export function classifyClazzTeachingError(error: unknown): ClazzTeachingError {
  const body = pickApiResponse(error);
  const code = body?.code;
  const rawMessage = body?.msg?.trim() || undefined;

  if (code === undefined) {
    const status = (error as { response?: { status?: number } } | undefined)
      ?.response?.status;
    return {
      kind: 'failed',
      message: status
        ? `请求失败（HTTP ${status}），请稍后重试`
        : '网络异常，请检查网络后重试',
    };
  }

  if (code === ErrorCode.PARAM_INVALID) {
    // ⚠️ `notFound` 的 `message` **刻意留空**，`rawMessage` 照旧保留备诊断：
    // 卡片自己有一条精确到位的标题（`page.clazz.teaching.notFound`），而后端原文在这个
    // 分支上**可能是框架英文异常**——真机抓包实测：`clazzId` 非数字（手改地址/深链才会出现）
    // 时后端回的是 `Method parameter 'clazzId': Failed to convert value of type
    // 'java.lang.String' to required type 'long' …`，把这段贴给用户没有任何意义。
    // 后端 `API.md` §六也明确要求"在此之前前端不要把后端 `msg` 原文直接展示"。
    return { code, kind: 'notFound', message: '', rawMessage };
  }
  if (code === ErrorCode.ACCESS_DENIED) {
    return {
      code,
      kind: 'denied',
      message: resolveErrorMessage(code, rawMessage),
      rawMessage,
    };
  }
  return {
    code,
    kind: 'failed',
    message: resolveErrorMessage(code, rawMessage),
    rawMessage,
  };
}

/** 任课教师区块的四种状态。 */
export type ClazzTeachingBlockState = 'empty' | 'failed' | 'notFound' | 'ready';

/**
 * 区块状态 = **失败成因**（若有）∨ **行数**。
 *
 * 顺序不可颠倒：`200 + []`（`failure` 为空且 `rows` 为空）走 **`empty`**——
 * 那是"这个班还没有安排任课教师"这一**正常业务态**，不能渲染成错误；
 * 只有真的拿到了失败（`notFound` / `failed`）才是异常。
 */
export function resolveClazzTeachingBlockState(
  failure: ClazzTeachingError | null | undefined,
  rows: readonly ClazzTeachingView[] | undefined,
): ClazzTeachingBlockState {
  if (failure) return failure.kind === 'notFound' ? 'notFound' : 'failed';
  return (rows?.length ?? 0) > 0 ? 'ready' : 'empty';
}

// ── 「分配任教」的教师选择器：远程搜索 + 显式翻页 ────────────────────────────

/**
 * 选择器每次请求的条数。
 *
 * 与后端缺省同为 **20**：`GET /api/staffing/employees` 是**分页外壳**，
 * **不传 `page`/`size` 只回第 1 页 20 条**，而今天**没有**"轻量候选清单"端点
 * （契约 §2.4）⇒ 选择器必须远程搜索 + **显式翻页**，**不得**一次拉全量
 * （一个租户的员工数不设上限，全量拉取会把"打开一次下拉"变成一次全表传输）。
 */
export const TEACHER_SEARCH_PAGE_SIZE = 20;

/**
 * 教师选择器的搜索态（**追加式分页**，不是"一次全量后本地翻页"）。
 *
 * `page` 是**最后一次成功加载的页码**（1 起，0 = 还没加载过）；`total` 是后端
 * `total` 折算来的数字（`Long` 是字符串，只在 `readEmployeePageShell` 里折算一次）。
 */
export interface TeacherSearchState {
  employees: EmployeeView[];
  hasMore: boolean;
  keyword: string;
  page: number;
  total: number;
}

/** 造一个空搜索态（`keyword` 变了要重来一遍 ⇒ 直接重建，见 `teacherSearchQuery`）。 */
export function createTeacherSearchState(keyword = ''): TeacherSearchState {
  return {
    employees: [],
    hasMore: false,
    keyword: normalizeEmployeeKeyword(keyword),
    page: 0,
    total: 0,
  };
}

/**
 * 搜索态 → 列表查询参数。
 *
 * 三条口径：
 * 1. **只下发 `keyword` + `status=ACTIVE` + `page`/`size`**——**不新增** `role=teacher`
 *    之类的参数（后端契约里没有这个参数，且"超过未声明的查询参数会被忽略"，
 *    传了会得到一个静默错误的答案：以为只搜老师、实际搜全部员工）；
 * 2. `keyword` 归一后为空 ⇒ 交给 `toEmployeePageParams` 判定为"不下发"（与不传逐字节等价）；
 * 3. **`status=ACTIVE` 必带**：注销是终止态，后端对已注销员工分配任教一律拒（`90008`），
 *    把这类人列进候选等于让用户"选了看报错"。
 */
export function teacherSearchQuery(
  state: Pick<TeacherSearchState, 'keyword'>,
  page = 1,
): EmployeePageState & { page: number } {
  return {
    keyword: normalizeEmployeeKeyword(state.keyword),
    page: normalizeEmployeePage(page),
    size: TEACHER_SEARCH_PAGE_SIZE,
    status: 'ACTIVE',
  };
}

/**
 * 把一页搜索结果并进搜索态（纯函数）。
 *
 * - **第 1 页替换、其余页码追加**（判据是响应回显的 `page`，不是"我们请求的页码"）；
 * - **按 `employeeId` 去重**：分页期间数据变动可能让同一行出现在两页里，
 *    重复项会让 `Select` 出现两条一模一样的选项；
 * - `hasMore = 本次真的新增了行 && 已加载 < total`：**"本次一行都没新增"必须终止翻页**，
 *    否则越界页（后端回 `200 + items: []` 且**原值回显页码**）会让"加载更多"无限转圈。
 */
export function mergeTeacherSearchPage(
  state: TeacherSearchState,
  result: EmployeePageResult,
): TeacherSearchState {
  const page = normalizeEmployeePage(result.page);
  const base = page <= 1 ? [] : state.employees;
  const seen = new Set(base.map((employee) => employee.employeeId));
  const appended: EmployeeView[] = [];
  for (const employee of result.items) {
    if (seen.has(employee.employeeId)) continue;
    seen.add(employee.employeeId);
    appended.push(employee);
  }
  const employees = [...base, ...appended];
  const total = result.totalNumber;
  return {
    employees,
    hasMore: appended.length > 0 && employees.length < total,
    keyword: state.keyword,
    page,
    total,
  };
}

/**
 * 员工选项文案：`姓名 · 脱敏手机号 · 工号`。
 *
 * ⚠️ **id 原样字符串拼接，绝不 `Number()`**——`employeeId` 是 `Long`（可能 > 2^53），
 * 数字化会静默丢精度，于是"选了 100000100001 却提交了 100000100000"。
 * 手机号用后端下发的**脱敏值**（`139****1111`），本函数不二次脱敏。
 */
export function formatTeacherOptionLabel(employee: EmployeeView): string {
  const parts = [employee.name, employee.phone, employee.employeeId].filter(
    (part): part is string => typeof part === 'string' && part.trim() !== '',
  );
  return parts.join(' · ');
}
