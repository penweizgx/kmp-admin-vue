/**
 * 班级列表页（`/clazz/list`）与班级详情页（`/clazz/list/:clazzId`）的纯逻辑。
 *
 * 这里只放**不依赖 Vue、不依赖 HTTP 客户端、不引 `#/` 别名**的判断与装配——根
 * `vitest.config.ts` 没有配 `#/` 别名，纯逻辑抽到这个模块才能被用例直接加载
 * （见 `docs/CONTRIBUTING.md`「测试指南」）。文件放在页面目录内，属于页面私有逻辑，
 * 不是共享件。
 *
 * 覆盖：筛选 → query 组装、年级筛选与「在读学期」的耦合提示、学期下拉分组、
 * 建班表单的本地拦截顺序、修订草稿的清空标志互斥、按钮禁用口径、在读期展示归一。
 *
 * ⚠️ 派生字段（`currentGradeName` / `displayName` / `resolvedTermName` / `timeStatus` …）
 * 一律取服务端值，本文件**不含任何"起始年级 + 学年差"的计算**，也不含任何升级动作。
 */
import type {
  ClazzSortItem,
  ClazzStatus,
  ClazzTimeStatus,
  ClazzType,
} from '../../../api/clazz-utils';

import {
  CLAZZ_SORT_FIELDS,
  normalizePageQuery,
} from '../../../api/clazz-utils';
import {
  findGradeLevel,
  findGradeWordsInName,
  gradeLevelsForStage,
  stageAllowsPromotion,
} from '../../../api/constants/school-stage';

/** `t_clazz.name VARCHAR(64)`——DB 列宽即契约。 */
export const CLAZZ_NAME_MAX_LENGTH = 64;
/** 培训机构校区自由文本年级上限（C18）。 */
export const CLAZZ_GRADE_TEXT_MAX_LENGTH = 32;
/** 容量区间；`null` = 未设置，`0` / 负数 / 超过上限一律后端 `90001`。 */
export const CLAZZ_CAPACITY_MIN = 1;
export const CLAZZ_CAPACITY_MAX = 999;

/** 默认每页条数（后端 `size` 缺省 20，最大 200）。 */
export const CLAZZ_LIST_PAGE_SIZE = 20;
/** 学期下拉一次取满（T1 不分页语义上仍是分页，200 是后端上限）。 */
export const CLAZZ_TERM_PICKER_SIZE = 200;

// ── 列表筛选 → query（T7）───────────────────────────────────────────────────

/**
 * 列表筛选状态。
 *
 * `status`（持久态：是否已结班）与 `timeStatus`（读侧时间态：未开始/进行中/已结束）
 * 是**两个独立维度**，各自一个下拉，绝不合并。
 */
export interface ClazzListFilterState {
  asOfDate?: string;
  campusId?: null | string;
  clazzType: '' | ClazzType;
  /** 下拉 `allow-clear` 会给出 `undefined`，所以这里如实可为空。 */
  gradeLevel?: string;
  keyword: string;
  status: '' | ClazzStatus;
  termId?: null | string;
  timeStatus: '' | ClazzTimeStatus;
}

export interface ClazzListPaging {
  page?: number;
  size?: number;
  /** 只接受 `CLAZZ_SORT_FIELDS` 白名单内的字段；白名单外一律丢弃（后端会 `90001`）。 */
  sort?: ClazzSortItem | null;
}

/** 列表请求 query（结构上与 `ClazzListQuery` 兼容，但不 import `#/api/clazz`）。 */
export interface ClazzListPageQuery {
  asOfDate?: string;
  campusId?: string;
  clazzType?: ClazzType;
  gradeLevel?: string;
  keyword?: string;
  page: number;
  size: number;
  sort?: ClazzSortItem[];
  status?: ClazzStatus;
  termId?: string;
  timeStatus?: ClazzTimeStatus;
}

/**
 * 组装 T7 查询参数。
 *
 * 两条口径：① 空字符串一律不下发（`buildQuery` 也会跳过，但这里先归一便于用例断言）；
 * ② 排序走 `CLAZZ_SORT_FIELDS` 白名单 + `page`/`size` 夹紧，越界字段直接丢，不发无效请求。
 */
export function buildClazzListQuery(
  filters: ClazzListFilterState,
  paging: ClazzListPaging = {},
): ClazzListPageQuery {
  const normalized = normalizePageQuery(
    {
      page: paging.page,
      size: paging.size,
      sort: paging.sort ? [paging.sort] : undefined,
    },
    CLAZZ_SORT_FIELDS,
  );

  const query: ClazzListPageQuery = {
    page: normalized.page,
    size: normalized.size,
  };
  if (normalized.sort.length > 0) query.sort = normalized.sort;

  const campusId = filters.campusId?.trim();
  if (campusId) query.campusId = campusId;
  const termId = filters.termId?.trim();
  if (termId) query.termId = termId;
  const keyword = filters.keyword.trim();
  if (keyword) query.keyword = keyword;
  const gradeLevel = (filters.gradeLevel ?? '').trim();
  if (gradeLevel) query.gradeLevel = gradeLevel;
  if (filters.clazzType) query.clazzType = filters.clazzType;
  if (filters.status) query.status = filters.status;
  if (filters.timeStatus) query.timeStatus = filters.timeStatus;
  if (filters.asOfDate) query.asOfDate = filters.asOfDate;

  return query;
}

/** 年级筛选与「在读学期」的耦合状态。 */
export type GradeFilterHint = 'need-term' | 'no-term' | 'term-selected';

/**
 * 年级筛选提示（§8.2#24）。
 *
 * `gradeLevel` 的匹配对象取决于是否同时传 `termId`：传了 ⇒ 按该学期的**派生**年级匹配；
 * 没传 ⇒ 只匹配**静态** `gradeLevel`，**升级制班级不参与**（它们的静态年级恒为空）。
 * 因此选了年级却没选在读学期时页面必须提示「请先选在读学期」，而不是静默返回空结果。
 */
export function gradeFilterHint(filters: {
  gradeLevel?: string;
  termId?: null | string;
}): GradeFilterHint {
  if (filters.termId?.trim()) return 'term-selected';
  return filters.gradeLevel?.trim() ? 'need-term' : 'no-term';
}

/**
 * 年级筛选控件形态：学校类学段（有年级域）用下拉，其余（含 `TRAINING` 与未选校区）用自由文本。
 *
 * 不猜学段：没选校区时渲染不出年级域，只能按 code / 自由文本精确匹配。
 */
export function gradeFilterMode(
  stage: null | string | undefined,
): 'select' | 'text' {
  return gradeLevelsForStage(stage).length > 0 ? 'select' : 'text';
}

/** 两个班级类型在该学段的可选性；培训机构校区不得建升级制（写侧硬规则 3）。 */
export function clazzTypeAvailability(
  stage: null | string | undefined,
): Record<ClazzType, boolean> {
  const promotion = stageAllowsPromotion(stage);
  return { NON_PROMOTION: true, PROMOTION: promotion };
}

// ── 学期下拉（在读学期 / 起始学期 / 结束学期）──────────────────────────────

/** 学期下拉只需要这几个字段，避免把整行类型拖进纯逻辑。 */
export interface TermPickerTerm {
  fromDate: string;
  name: string;
  ordinalInYear: null | number;
  termId: string;
  termType: string;
  year: null | number;
}

/** 学期下拉分组；`year === null` 是「自由型学期」组（不占升级轴）。 */
export interface TermPickerGroup {
  terms: TermPickerTerm[];
  year: null | number;
}

/**
 * 学期下拉分组：升级型按 `year` 升序、组内 `(ordinalInYear, fromDate)` 升序，
 * 自由型单独成最后一组（自由型没有 `year`/`ordinalInYear`，与升级轴不可比大小）。
 */
export function groupTermsForPicker(
  terms: readonly TermPickerTerm[],
): TermPickerGroup[] {
  const groups = new Map<null | number, TermPickerTerm[]>();
  for (const term of terms) {
    const key = typeof term.year === 'number' ? term.year : null;
    const bucket = groups.get(key);
    if (bucket) {
      bucket.push(term);
    } else {
      groups.set(key, [term]);
    }
  }

  return [...groups.entries()]
    .toSorted(([left], [right]) => {
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return left - right;
    })
    .map(([year, bucket]) => ({
      terms: [...bucket].toSorted(compareTermOrder),
      year,
    }));
}

function compareTermOrder(left: TermPickerTerm, right: TermPickerTerm): number {
  const leftOrdinal = left.ordinalInYear ?? 0;
  const rightOrdinal = right.ordinalInYear ?? 0;
  if (leftOrdinal !== rightOrdinal) return leftOrdinal - rightOrdinal;
  if (left.fromDate !== right.fromDate)
    return left.fromDate < right.fromDate ? -1 : 1;
  if (left.termId === right.termId) return 0;
  return left.termId < right.termId ? -1 : 1;
}

/**
 * 起始学期候选（§5.5）。
 *
 * 升级制的年级锚点必须落在**升级轴**上 ⇒ 只列升级型学期；非升级制可用全部学期
 * （不足一学期的班必须先建自由型学期再引用）。切换类型时调用方必须清空已选值。
 */
export function startTermCandidates(
  terms: readonly TermPickerTerm[],
  clazzType: '' | ClazzType | null,
): TermPickerTerm[] {
  if (clazzType === 'PROMOTION') {
    return terms.filter((term) => term.termType === 'PROMOTION');
  }
  return [...terms];
}

/** 结束学期候选：全部学期（含自由型——结束语义只用到它的 `toDate`）。 */
export function endTermCandidates(
  terms: readonly TermPickerTerm[],
): TermPickerTerm[] {
  return [...terms];
}

/**
 * 结束学期是否早于起始学期（本地软拦截）。
 *
 * 判据只用**已加载可用集合**里的学期边界（`fromDate`），不按日期反查 `termId`；
 * 两个学期中任一个不在已加载集合里就放弃判断，交后端 `90001` 兜底。
 */
export function endTermBeforeStart(
  terms: readonly TermPickerTerm[],
  startTermId: null | string | undefined,
  endTermId: null | string | undefined,
): boolean {
  if (!startTermId || !endTermId) return false;
  const start = terms.find((term) => term.termId === startTermId);
  const end = terms.find((term) => term.termId === endTermId);
  if (!start || !end) return false;
  return end.fromDate < start.fromDate;
}

// ── 建班表单（T6）本地拦截 ─────────────────────────────────────────────────

export interface ClazzCreateFormState {
  campusId: null | string;
  /** 校区选择组件透出的 `stage`；缺学段 ⇒ 建班不可用（`20010`）。 */
  campusStage: null | string;
  capacity: null | number;
  clazzType: ClazzType | null;
  endTermId: null | string;
  /** 培训机构校区的自由文本年级（`allow-clear` 会给出 `undefined`）。 */
  gradeLevel?: string;
  name: string;
  startGradeLevel: null | string;
  startTermId: null | string;
  /** 起始学期对应的 `termType`（用于校验升级制必须指向升级型学期）。 */
  startTermType?: null | string;
  /** 由调用方按已加载学期边界算出；缺省 `false`。 */
  endTermBeforeStart?: boolean;
}

export interface ClazzFormIssue {
  /** 表单字段名；`''` 表示无对应字段（只弹提示）。 */
  field: string;
  /** i18n key 后缀，页面映射到 `page.clazz.list.form.*`。 */
  messageKey: string;
}

/**
 * 建班表单本地校验，返回第一个命中的问题（顺序即用户填表顺序）。
 *
 * 前端只拦"能拦的"：展示名查重、学期重叠、在读人数一律交后端 `90001` / `20011` 兜底。
 */
export function validateClazzCreateForm(
  state: ClazzCreateFormState,
): ClazzFormIssue | null {
  if (!state.campusId?.trim()) {
    return { field: 'campusId', messageKey: 'campusRequired' };
  }
  if (!state.campusStage) {
    return { field: 'campusId', messageKey: 'campusStageMissing' };
  }
  if (!state.clazzType) {
    return { field: 'clazzType', messageKey: 'clazzTypeRequired' };
  }
  if (
    state.clazzType === 'PROMOTION' &&
    !stageAllowsPromotion(state.campusStage)
  ) {
    return { field: 'clazzType', messageKey: 'trainingNoPromotion' };
  }

  const name = state.name.trim();
  if (!name) return { field: 'name', messageKey: 'nameRequired' };
  if (name.length > CLAZZ_NAME_MAX_LENGTH) {
    return { field: 'name', messageKey: 'nameTooLong' };
  }
  // 升级制的展示名是「派生年级·name」，name 里再写年级词会和派生结果打架
  if (
    state.clazzType === 'PROMOTION' &&
    findGradeWordsInName(state.campusStage, name).length > 0
  ) {
    return { field: 'name', messageKey: 'nameHasGradeWord' };
  }

  if (state.clazzType === 'PROMOTION') {
    if (!state.startGradeLevel) {
      return { field: 'startGradeLevel', messageKey: 'startGradeRequired' };
    }
    if (!findGradeLevel(state.campusStage, state.startGradeLevel)) {
      return { field: 'startGradeLevel', messageKey: 'startGradeNotInStage' };
    }
  } else if (
    (state.gradeLevel ?? '').trim().length > CLAZZ_GRADE_TEXT_MAX_LENGTH
  ) {
    return { field: 'gradeLevel', messageKey: 'gradeLevelTooLong' };
  }

  if (!state.startTermId) {
    return { field: 'startTermId', messageKey: 'startTermRequired' };
  }
  if (
    state.clazzType === 'PROMOTION' &&
    state.startTermType !== undefined &&
    state.startTermType !== null &&
    state.startTermType !== 'PROMOTION'
  ) {
    return { field: 'startTermId', messageKey: 'startTermMustBePromotion' };
  }

  if (state.capacity !== null && !capacityValid(state.capacity)) {
    return { field: 'capacity', messageKey: 'capacityInvalid' };
  }
  if (state.endTermBeforeStart) {
    return { field: 'endTermId', messageKey: 'endTermOrder' };
  }

  return null;
}

/** 容量合法区间 1..999（`null` = 未设置，合法）。 */
export function capacityValid(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= CLAZZ_CAPACITY_MIN &&
    value <= CLAZZ_CAPACITY_MAX
  );
}

// ── 修订表单（T9）──────────────────────────────────────────────────────────

/**
 * 修订**不可提交**的四个"建设期事实"字段。
 *
 * 它们既置灰、也**不进 payload**（`ClazzReviseRequest` 骨架里根本没有这些键）。
 * 要换校区或换类型，正确做法是结班 + 新建。
 */
export const CLAZZ_REVISE_FROZEN_FIELDS = [
  'campusId',
  'clazzType',
  'startGradeLevel',
  'startTermId',
] as const;

export type ClazzReviseFrozenField =
  (typeof CLAZZ_REVISE_FROZEN_FIELDS)[number];

export interface ClazzReviseDraftLike {
  capacity?: null | number;
  clearCapacity?: boolean;
  clearEndTermId?: boolean;
  clearGradeLevel?: boolean;
  endTermId?: null | string;
  gradeLevel?: string;
}

export interface ClazzReviseConflicts {
  capacity: boolean;
  endTermId: boolean;
  gradeLevel: boolean;
}

/**
 * 清空标志与同名字段互斥（§5.6）。
 *
 * "填了学期又勾清空"必须由前端**阻止提交**（后端同时收到两者是 `90001`）；
 * 这里只报告冲突，页面据此中断提交并提示。
 */
export function clazzReviseConflicts(
  draft: ClazzReviseDraftLike,
): ClazzReviseConflicts {
  return {
    capacity:
      draft.clearCapacity === true &&
      typeof draft.capacity === 'number' &&
      Number.isFinite(draft.capacity),
    endTermId:
      draft.clearEndTermId === true &&
      typeof draft.endTermId === 'string' &&
      draft.endTermId.trim() !== '',
    gradeLevel:
      draft.clearGradeLevel === true &&
      typeof draft.gradeLevel === 'string' &&
      draft.gradeLevel.trim() !== '',
  };
}

/** 任一清空标志冲突为 `true`。 */
export function hasClazzReviseConflict(
  conflicts: ClazzReviseConflicts,
): boolean {
  return conflicts.capacity || conflicts.endTermId || conflicts.gradeLevel;
}

// ── 详情页展示与按钮口径 ───────────────────────────────────────────────────

export interface EffectiveRangeView {
  /** `effectiveFromDate`；为 `null` 时是「未定」文案。 */
  from: string;
  /** 起始日缺失（理论上不该发生：起始学期必有 `fromDate`）。 */
  fromUnset: boolean;
  /** 长期班：`effectiveToDate === null`，此时 `to` 是「未定」文案。 */
  openEnded: boolean;
  /** `effectiveToDate`；为 `null` 时是「未定」文案。 */
  to: string;
}

/**
 * 在读期展示归一。
 *
 * `effectiveFromDate` / `effectiveToDate` 是**详情专属**的服务端派生值，`null` 表示
 * **「未定」**（长期班）——**不得渲染成 `1970-01-01` / `9999-01-01` 之类哨兵日期**，
 * 所以这里只做「有值原样透传、空值换文案」，不做任何日期补齐。
 */
export function formatEffectiveRange(
  from: null | string | undefined,
  to: null | string | undefined,
  notSetLabel: string,
): EffectiveRangeView {
  return {
    from: emptyToLabel(from, notSetLabel),
    fromUnset: !from,
    openEnded: !to,
    to: emptyToLabel(to, notSetLabel),
  };
}

function emptyToLabel(value: null | string | undefined, label: string): string {
  return value && value.trim() ? value : label;
}

export type ClazzActionBlockReason = 'no-permission' | 'state';

export interface ClazzActionGate {
  disabled: boolean;
  reason: ClazzActionBlockReason | null;
}

/**
 * 按钮禁用口径（`failOpen`）。
 *
 * **不隐藏入口**：无权限码时按钮可见但禁用 + tooltip；有权限码但状态不允许时同样禁用，
 * 但提示换成状态原因。`reopen` 与 `close` 同码，由调用方传同一个 `granted`。
 */
export function gateClazzAction(
  granted: boolean,
  stateAllowed = true,
): ClazzActionGate {
  if (!granted) return { disabled: true, reason: 'no-permission' };
  if (!stateAllowed) return { disabled: true, reason: 'state' };
  return { disabled: false, reason: null };
}

/** 结班：`ACTIVE` 可结，`CLOSED` 行禁用（`status` 持久态，与 `timeStatus` 无关）。 */
export function canCloseByState(status: null | string | undefined): boolean {
  return status !== 'CLOSED';
}

/** 重开：仅 `CLOSED` 允许（唯一的事后更正入口）。 */
export function canReopenByState(status: null | string | undefined): boolean {
  return status === 'CLOSED';
}

/** 重开入口的可见性：`ACTIVE` 时**不显示**该按钮（§5.4）。 */
export function reopenEntryVisible(status: null | string | undefined): boolean {
  return status === 'CLOSED';
}
