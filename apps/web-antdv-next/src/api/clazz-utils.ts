/**
 * 班级与学期契约的纯逻辑工具（V4.4 单层班级模型）。
 *
 * 这里只放**不依赖 HTTP 客户端、不依赖 Vue** 的纯转换：ID/version 透传、枚举兜底、
 * 分页夹紧、两套排序白名单、query 装配、PageResult 装配、日期归一，以及学期/班级
 * 写命令的 payload 组装与本地校验。页面的交互状态不放在这里。
 */

/** 排序方向；后端只接受小写 `asc|desc`。 */
export type ClazzSortDirection = 'asc' | 'desc';

/** 结构化排序项。 */
export interface ClazzSortItem {
  direction: ClazzSortDirection;
  field: string;
}

/** 调用方可传结构化排序项或后端格式字符串（`field` / `field,desc`）。 */
export type ClazzSortInput = ClazzSortItem | string;

/** query 可承载的标量类型。 */
export type ClazzQueryValue =
  | boolean
  | null
  | number
  | readonly ClazzQueryValue[]
  | string
  | undefined;

/** 学期排序白名单（`kmp3/docs/API.md` §3.3.1「分页与排序」）。 */
export const ACADEMIC_TERM_SORT_FIELDS = [
  'fromDate',
  'id',
  'ordinalInYear',
  'schemeVersion',
  'termType',
  'toDate',
  'year',
] as const;

/**
 * 班级排序白名单。
 *
 * **派生字段（`currentGradeName` / `displayName` / `timeStatus` 等）不在白名单内**，
 * 跨学期口径有歧义；白名单外的字段一律 `90001`，前端不静默忽略。
 */
export const CLAZZ_SORT_FIELDS = [
  'campusId',
  'clazzType',
  'closedDate',
  'id',
  'name',
  'startTermId',
  'status',
] as const;

/** 学期列表默认排序：`(year desc, fromDate asc)`；前端不再自行改排序，只做分组渲染。 */
export const ACADEMIC_TERM_DEFAULT_SORT: readonly ClazzSortItem[] = [
  { direction: 'desc', field: 'year' },
  { direction: 'asc', field: 'fromDate' },
];

/** 班级列表默认排序：`id asc`。 */
export const CLAZZ_DEFAULT_SORT: readonly ClazzSortItem[] = [
  { direction: 'asc', field: 'id' },
];

/** 班级持久状态取值（可筛）。 */
export type ClazzStatus = 'ACTIVE' | 'CLOSED';

/** 读侧派生的时间态取值（**列表可筛**，不落库）。 */
export type ClazzTimeStatus = 'ACTIVE' | 'ENDED' | 'PLANNED';

/** 班级类型：升级制 / 非升级制。 */
export type ClazzType = 'NON_PROMOTION' | 'PROMOTION';

/** 学期类型（V4.4 二值；季节语义已退役，季节只写在 `name` 里；提交退役值 ⇒ `90001`）。 */
export type AcademicTermType = 'FREE' | 'PROMOTION';

/** 学期 scope；与 `campusId` 冗余（`campusId == null` ⇔ `TENANT`）。 */
export type AcademicTermScope = 'CAMPUS' | 'TENANT';

/** 学期列表/班级列表通用分页参数。 */
export interface ClazzPageParams {
  page?: number;
  size?: number;
  sort?: readonly ClazzSortInput[];
}

/** 服务端分页结果；Long 对应的 `total` 必须保持 string。 */
export interface ClazzPageResult<TItem> {
  items: TItem[];
  page: number;
  size: number;
  total: string;
  totalPages: number;
}

/** ID 原样透传，避免 Long 被 `Number()` 截断精度。 */
export function preserveId(
  value: null | string | undefined,
): null | string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value === null ? null : value;
}

/** 聚合 `version` 原样透传。 */
export function preserveVersion(
  value: null | string | undefined,
): null | string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value === null ? null : value;
}

/** 枚举未命中时输出原值，空值输出占位符。 */
export function enumLabel(
  value: null | string | undefined,
  labels: Readonly<Record<string, string>>,
  fallback = '-',
): string {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  return labels[value] ?? value;
}

/** 夹紧 page，缺省 1，最小 1。 */
export function normalizePage(page: number | undefined): number {
  if (page === undefined || !Number.isFinite(page)) {
    return 1;
  }
  return Math.max(1, Math.trunc(page));
}

/** 夹紧 size，缺省 20，范围 1..200（后端上限 200）。 */
export function normalizePageSize(size: number | undefined): number {
  if (size === undefined || !Number.isFinite(size)) {
    return 20;
  }
  return Math.min(200, Math.max(1, Math.trunc(size)));
}

/** 解析后端格式的单项排序；格式非法返回 `null`。 */
export function parseSortItem(value: string): ClazzSortItem | null {
  const [rawField, rawDirection] = value.trim().split(',');
  if (!rawField) {
    return null;
  }
  const field = rawField.trim();
  if (!field) {
    return null;
  }
  const direction = rawDirection?.trim().toLowerCase();
  if (direction !== undefined && direction !== 'asc' && direction !== 'desc') {
    return null;
  }
  return {
    direction: direction === 'desc' ? 'desc' : 'asc',
    field,
  };
}

/** 只保留白名单内且格式合法的排序项。 */
export function normalizeSort(
  values: readonly ClazzSortInput[] | undefined,
  allowedFields: readonly string[],
): ClazzSortItem[] {
  if (!values) {
    return [];
  }
  return values.flatMap((value): ClazzSortItem[] => {
    const item =
      typeof value === 'string'
        ? parseSortItem(value)
        : {
            direction: value.direction,
            field: value.field,
          };
    if (!item || !allowedFields.includes(item.field)) {
      return [];
    }
    return [item];
  });
}

/** 输出后端 `field,direction` 格式。 */
export function formatSortItem(item: ClazzSortItem): string {
  return `${item.field},${item.direction}`;
}

/** 统一分页参数夹紧与排序白名单过滤。 */
export function normalizePageQuery(
  query: ClazzPageParams | undefined,
  allowedFields: readonly string[],
): { page: number; size: number; sort: ClazzSortItem[] } {
  const source = query ?? {};
  return {
    page: normalizePage(source.page),
    size: normalizePageSize(source.size),
    sort: normalizeSort(source.sort, allowedFields),
  };
}

/** 构造 query string；数组值展开为重复参数，空值（含空串）跳过。 */
export function buildQuery(params: Record<string, ClazzQueryValue>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== null && item !== undefined && item !== '') {
          searchParams.append(key, String(item));
        }
      }
      continue;
    }
    searchParams.set(key, String(value));
  }
  return searchParams.toString();
}

/** 装配 PageResult，`total` 永远不转 number。 */
export function buildPageResult<TItem>(input: {
  items: readonly TItem[];
  page: number;
  size: number;
  total: number | string;
}): ClazzPageResult<TItem> {
  const total = String(input.total);
  const totalNumber = Number(input.total);
  return {
    items: [...input.items],
    page: input.page,
    size: input.size,
    total,
    totalPages:
      !Number.isFinite(totalNumber) || totalNumber <= 0
        ? 0
        : Math.ceil(totalNumber / input.size),
  };
}

/** 校验 `YYYY-MM-DD` 日历日。 */
export function isCalendarDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** 日历日非法时返回 null，合法时原样返回。 */
export function normalizeCalendarDate(
  value: null | string | undefined,
): null | string {
  return typeof value === 'string' && isCalendarDate(value) ? value : null;
}

/** 取 `YYYY-MM-DD` 的年份；格式非法返回 `null`。 */
export function calendarYear(value: null | string | undefined): null | number {
  if (typeof value !== 'string' || !isCalendarDate(value)) return null;
  return Number(value.slice(0, 4));
}

/** Instant 格式化为 `YYYY-MM-DD HH:mm:ss`（UTC 展示口径）。 */
export function formatInstant(
  value: null | string | undefined,
  fallback = '-',
): string {
  if (!value) {
    return fallback;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }
  return `${formatInstantDate(value, fallback)} ${date
    .toISOString()
    .slice(11, 19)}`;
}

/** Instant 只取 UTC 日历日。 */
export function formatInstantDate(
  value: null | string | undefined,
  fallback = '-',
): string {
  if (!value) {
    return fallback;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }
  return date.toISOString().slice(0, 10);
}

/** 后端把部分必填参数错误答成 `90003`；前端按同一「参数非法」分支提示。 */
export function isParamInvalid(code: number): boolean {
  return code === 90_001 || code === 90_003;
}

// ── 学期表单：payload 组装与本地校验（F3 学期页消费）────────────────────────

/** 定义学期（T3）的请求体；**不含 `ordinalInYear`**（契约不接收，提交即 `90001`）。 */
export interface AcademicTermCreateRequest {
  campusId: null | string;
  commandId: string;
  fromDate: string;
  name: string;
  schemeVersion: number;
  termType: AcademicTermType;
  toDate: string;
  traceId?: string;
  /** 升级型可填（不填用推定值）；**自由型不得提交**（提交即 `90001`）。 */
  year?: number;
}

/** 修订学期（T4）的请求体；差量提交，未传字段保持不变。 */
export interface AcademicTermReviseRequest {
  commandId: string;
  /** 被引用学期改 `year` / 边界**必须**带 `true`，否则 `90001`。 */
  confirmReinterpretHistory?: boolean;
  expectedVersion?: string;
  fromDate?: string;
  name?: string;
  reason: string;
  toDate?: string;
  traceId?: string;
  year?: number;
}

/** 建班级（T6）的请求体；**没有 `fromDate`/`toDate`**。 */
export interface ClazzCreateRequest {
  campusId: string;
  /** 1..999；`null` = 未设置（`0`/负数无业务含义 ⇒ `90001`）。 */
  capacity?: null | number;
  clazzType: ClazzType;
  commandId: string;
  endTermId?: null | string;
  /** 非升级制的自由文本年级（≤ 32 字符）。 */
  gradeLevel?: null | string;
  /** ≤ 64 字符；升级制的 `name` 不得含该校区年级词（`90001`）。 */
  name: string;
  /** 升级制必填，且必须落在该校区年级域内。 */
  startGradeLevel?: null | string;
  /** 升级制必填，且**必须是升级型学期**。 */
  startTermId: string;
  traceId?: string;
}

/** 修订班级（T9）的请求体；可空字段用显式清空标志。 */
export interface ClazzReviseRequest {
  capacity?: null | number;
  clearCapacity?: true;
  clearEndTermId?: true;
  clearGradeLevel?: true;
  commandId: string;
  endTermId?: null | string;
  expectedVersion?: string;
  gradeLevel?: null | string;
  name?: null | string;
  reason: string;
  traceId?: string;
}

/** 学期新建草稿（页面表单状态 → 契约 payload 的中间态）。 */
export interface TermCreateDraft {
  campusId: null | string;
  commandId: string;
  fromDate: string;
  name: string;
  schemeVersion: null | number;
  termType: AcademicTermType | null;
  toDate: string;
  traceId?: string;
  year: null | number;
}

/** 学期修订草稿；缺省表示「不修改该字段」。 */
export interface TermReviseDraft {
  commandId: string;
  confirmReinterpretHistory?: boolean;
  expectedVersion?: string;
  fromDate?: null | string;
  name?: null | string;
  reason: string;
  toDate?: null | string;
  traceId?: string;
  year?: null | number;
}

/** 升级型学期 `year` 硬校验：`fromDate`/`toDate` 的年份必须 ∈ {`year`, `year + 1`}。 */
export function promotionYearRangeValid(
  year: null | number | undefined,
  fromDate: null | string | undefined,
  toDate: null | string | undefined,
): boolean {
  if (typeof year !== 'number' || !Number.isFinite(year)) return false;
  const fromYear = calendarYear(fromDate);
  const toYear = calendarYear(toDate);
  if (fromYear === null || toYear === null) return false;
  return (
    (fromYear === year || fromYear === year + 1) &&
    (toYear === year || toYear === year + 1)
  );
}

/**
 * 组装定义学期 payload（T3）。
 *
 * **`year` 只在升级型提交**：自由型提交 `year` 是 `90001` 硬拒；反过来升级型缺 `year`
 * 时由后端用推定值，因此这里只在用户填了值时才带上 `year`。
 * **`ordinalInYear` 永远不进 payload**——契约不接收它（T3/T4 都没有这个入参）。
 */
export function buildTermCreateRequest(
  draft: TermCreateDraft,
): AcademicTermCreateRequest {
  if (!draft.termType) {
    throw new Error('termType 必填：升级型与自由型的表单形状不同');
  }
  if (draft.schemeVersion === null) {
    throw new Error('schemeVersion 必填');
  }
  const request: AcademicTermCreateRequest = {
    campusId: draft.campusId ?? null,
    commandId: draft.commandId,
    fromDate: draft.fromDate,
    name: draft.name,
    schemeVersion: draft.schemeVersion,
    termType: draft.termType,
    toDate: draft.toDate,
  };
  if (draft.traceId !== undefined) request.traceId = draft.traceId;
  if (draft.termType === 'PROMOTION' && typeof draft.year === 'number') {
    request.year = draft.year;
  }
  return request;
}

/**
 * 组装修订学期 payload（T4），并报告本次实际改动的字段。
 *
 * 差量提交：未变化的字段不进入请求体；`termType` / `campusId` / `schemeVersion`
 * 与 `ordinalInYear` 都**不可提交**（不在命令骨架内 ⇒ `90001`）。
 */
export function buildTermReviseRequest(
  current: {
    fromDate: string;
    name: string;
    toDate: string;
    year: null | number;
  },
  draft: TermReviseDraft,
): {
  changed: {
    boundary: boolean;
    name: boolean;
    year: boolean;
  };
  hasChange: boolean;
  request: AcademicTermReviseRequest;
} {
  const request: AcademicTermReviseRequest = {
    commandId: draft.commandId,
    reason: draft.reason,
  };
  if (draft.expectedVersion !== undefined) {
    request.expectedVersion = draft.expectedVersion;
  }

  const changed = { boundary: false, name: false, year: false };

  if (typeof draft.name === 'string' && draft.name !== current.name) {
    request.name = draft.name;
    changed.name = true;
  }
  if (
    typeof draft.year === 'number' &&
    Number.isFinite(draft.year) &&
    draft.year !== current.year
  ) {
    request.year = draft.year;
    changed.year = true;
  }
  if (
    typeof draft.fromDate === 'string' &&
    draft.fromDate !== current.fromDate
  ) {
    request.fromDate = draft.fromDate;
    changed.boundary = true;
  }
  if (typeof draft.toDate === 'string' && draft.toDate !== current.toDate) {
    request.toDate = draft.toDate;
    changed.boundary = true;
  }

  const hasChange = changed.name || changed.year || changed.boundary;
  if (hasChange && draft.confirmReinterpretHistory === true) {
    request.confirmReinterpretHistory = true;
  }

  return { changed, hasChange, request };
}

/**
 * 是否需要弹「重解释历史」确认框。
 *
 * 触发条件：`referencedByClazz = true` **且**本次实际修改了 `year` / `fromDate` / `toDate`
 * 三者之一。只改 `name` **不弹框**（被引用后 `name` 仍可直接改）。
 */
export function termReviseNeedsConfirm(
  referencedByClazz: boolean,
  changed: { boundary: boolean; year: boolean },
): boolean {
  return referencedByClazz && (changed.year || changed.boundary);
}

/** 学年候选：现有 `year` 倒序去重 ∪ 推定值（推定值一律取服务端回显，前端不本地复算）。 */
export function collectYearCandidates(
  items: readonly { year: null | number }[],
  suggestedYear: null | number | undefined,
): number[] {
  const set = new Set<number>();
  for (const item of items) {
    if (typeof item.year === 'number' && Number.isFinite(item.year)) {
      set.add(item.year);
    }
  }
  if (typeof suggestedYear === 'number' && Number.isFinite(suggestedYear)) {
    set.add(suggestedYear);
  }
  return [...set].toSorted((left, right) => right - left);
}

/** 学期分组（列表按 `year` 分组；自由型 `year = null` 独立成组）。 */
export interface TermYearGroup<TItem> {
  /** `null` = 未归入学年（自由型）。 */
  items: TItem[];
  /** 组内是否含 `yearWarning`。 */
  warning: boolean;
  /** `null` = 未归入学年（自由型）。 */
  year: null | number;
}

/**
 * 按 `year` 分组：组间 `year` 降序（自由型组排最后），组内 `fromDate` 升序。
 *
 * 服务端默认排序已是 `(year desc, fromDate asc)`，这里做的是「同一学年连续」的分组渲染，
 * 分组本身也让"错挂的学期"一眼可见。
 */
export function groupTermsByYear<
  TItem extends { fromDate: string; year: null | number },
>(items: readonly TItem[]): TermYearGroup<TItem>[] {
  const groups = new Map<null | number, TItem[]>();
  for (const item of items) {
    const key = typeof item.year === 'number' ? item.year : null;
    const bucket = groups.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      groups.set(key, [item]);
    }
  }

  return [...groups.entries()]
    .toSorted(([left], [right]) => {
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return right - left;
    })
    .map(([year, bucket]) => ({
      items: [...bucket].toSorted((left, right) => {
        if (left.fromDate === right.fromDate) return 0;
        return left.fromDate < right.fromDate ? -1 : 1;
      }),
      warning: bucket.some(
        (item) => (item as { yearWarning?: boolean }).yearWarning === true,
      ),
      year,
    }));
}

// ── 班级表单：payload 组装与本地校验（F4 班级页消费）────────────────────────

/** 建班草稿（T6）。 */
export interface ClazzCreateDraft {
  campusId: string;
  capacity?: null | number;
  clazzType: ClazzType;
  commandId: string;
  endTermId?: null | string;
  gradeLevel?: null | string;
  name: string;
  startGradeLevel?: null | string;
  startTermId: string;
  traceId?: string;
}

/** 修订班级草稿（T9）；`clear*` 与同名字段互斥。 */
export interface ClazzReviseDraft {
  capacity?: null | number;
  clearCapacity?: boolean;
  clearEndTermId?: boolean;
  clearGradeLevel?: boolean;
  commandId: string;
  endTermId?: null | string;
  expectedVersion?: string;
  gradeLevel?: null | string;
  name?: null | string;
  reason: string;
  traceId?: string;
}

/**
 * 组装建班 payload（T6）。
 *
 * **班级没有任何日期字段**：时间语义全部来自 `startTermId` / `endTermId`，payload 里
 * 不得出现 `fromDate` / `toDate`（T9 对这两个字段是 `90001` 硬拒）。
 * `PROMOTION` 必须同时给 `startGradeLevel` 与 `startTermId`；`NON_PROMOTION` 用自由文本
 * `gradeLevel`（培训机构校区）。
 */
export function buildClazzCreateRequest(
  draft: ClazzCreateDraft,
): ClazzCreateRequest {
  const request: ClazzCreateRequest = {
    campusId: draft.campusId,
    clazzType: draft.clazzType,
    commandId: draft.commandId,
    name: draft.name,
    startTermId: draft.startTermId,
  };
  if (draft.traceId !== undefined) request.traceId = draft.traceId;
  if (draft.capacity !== undefined) request.capacity = draft.capacity;
  if (draft.endTermId !== undefined) request.endTermId = draft.endTermId;

  if (draft.clazzType === 'PROMOTION') {
    if (draft.startGradeLevel !== undefined) {
      request.startGradeLevel = draft.startGradeLevel;
    }
  } else if (draft.gradeLevel !== undefined) {
    request.gradeLevel = draft.gradeLevel;
  }
  return request;
}

/**
 * 组装修订班级 payload（T9）。
 *
 * 可改：`name` / `capacity` / `endTermId` / **非升级制**的 `gradeLevel`。
 * 不可改（`90001`）：`clazzType` / `startGradeLevel` / `startTermId` / `campusId`——它们
 * 是"建设期事实"，连提交都禁止，所以这里根本不给草稿这些字段。
 * 可空字段必须用**显式清空标志**（Kotlin DTO 分不清"没传"与"传 `null`"）。
 */
export function buildClazzReviseRequest(
  draft: ClazzReviseDraft,
): ClazzReviseRequest {
  assertClearFlagExclusive(
    draft.clearCapacity === true,
    draft.capacity !== undefined && draft.capacity !== null,
    'clearCapacity 与 capacity 不能同时传入',
  );
  assertClearFlagExclusive(
    draft.clearEndTermId === true,
    draft.endTermId !== undefined && draft.endTermId !== null,
    'clearEndTermId 与 endTermId 不能同时传入',
  );
  assertClearFlagExclusive(
    draft.clearGradeLevel === true,
    draft.gradeLevel !== undefined &&
      draft.gradeLevel !== null &&
      draft.gradeLevel !== '',
    'clearGradeLevel 与 gradeLevel 不能同时传入',
  );

  const request: ClazzReviseRequest = {
    commandId: draft.commandId,
    reason: draft.reason,
  };
  if (draft.expectedVersion !== undefined) {
    request.expectedVersion = draft.expectedVersion;
  }
  if (draft.traceId !== undefined) request.traceId = draft.traceId;
  if (typeof draft.name === 'string') request.name = draft.name;
  if (typeof draft.capacity === 'number') request.capacity = draft.capacity;
  if (draft.clearCapacity === true) request.clearCapacity = true;
  if (typeof draft.endTermId === 'string' && draft.endTermId !== '') {
    request.endTermId = draft.endTermId;
  }
  if (draft.clearEndTermId === true) request.clearEndTermId = true;
  if (typeof draft.gradeLevel === 'string' && draft.gradeLevel !== '') {
    request.gradeLevel = draft.gradeLevel;
  }
  if (draft.clearGradeLevel === true) request.clearGradeLevel = true;

  return request;
}

/** 升级制班级必须有起始年级与起始学期（写侧硬规则 1）。 */
export function promotionClazzComplete(draft: {
  clazzType: ClazzType;
  startGradeLevel?: null | string;
  startTermId?: null | string;
}): boolean {
  if (draft.clazzType !== 'PROMOTION') return true;
  return Boolean(draft.startGradeLevel?.trim() && draft.startTermId?.trim());
}

function assertClearFlagExclusive(
  flag: boolean,
  hasValue: boolean,
  message: string,
): void {
  if (flag && hasValue) {
    throw new Error(message);
  }
}
