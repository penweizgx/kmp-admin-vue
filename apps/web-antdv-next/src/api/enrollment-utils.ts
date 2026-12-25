/**
 * 学生档案与班级归属（enrollment）契约的纯逻辑工具。
 *
 * 契约依据（**字段逐条核对源码，不照旧文档猜**）：
 * - `kmp3/docs/API.md` §3.10「学生档案与班级归属」端点 47~62；
 * - `kmp3/bounded-contexts/enrollment/src/main/kotlin/com/kmpc/enrollment/api/`
 *   的 `StudentDtos.kt` / `MembershipDtos.kt`（出入参）与 `StudentController.kt` /
 *   `ClazzMembershipController.kt` / `ClazzRosterController.kt`（路径 + 权限码）；
 * - `kmp3/bounded-contexts/_contracts/.../response/ErrorCode.kt`（`50xxx` 全表）。
 *
 * 这里只放**不依赖 HTTP 客户端、不依赖 Vue** 的纯转换：分页外壳归一、query 装配、
 * 写命令 payload 组装与本地校验、错误分类、条目展示判定。页面的交互状态不放在这里。
 *
 * ⚠️ **本模块不引 `#/` 别名**：根 `vitest.config.ts` 没有 `#/` 映射，引了用例就跑不起来。
 * ⚠️ **`Long` 一律保持 `string`**：平台给 `Long` 挂了 `ToStringSerializer`，
 * `studentId` / `clazzId` / `membershipId` / `termId` / `campusId` / `version` / `total`
 * 在报文里都是 `"100000900001"` 这样的字符串。**禁止 `Number()` / `parseInt`**。
 */
import type { ClazzQueryValue } from './clazz-utils';

import { buildQuery } from './clazz-utils';
import { ErrorCode, pickApiResponse } from './types';

// ── 枚举与常量 ──────────────────────────────────────────────────────────────

/** 学籍状态：`ACTIVE` 在读 / `LEFT` 已离校（`LEFT` 是终态，唯一入口是端到端 52）。 */
export type StudentStatus = 'ACTIVE' | 'LEFT';

/** 归属类型：`PRIMARY` 主班 / `AUXILIARY` 辅助班。 */
export type MembershipType = 'AUXILIARY' | 'PRIMARY';

/** 归属在 `asOfDate` 下的派生状态（读模型下发，**不落库**）。 */
export type MembershipEffectiveStatus = 'ACTIVE' | 'ENDED';

/**
 * 学生列表排序白名单。
 *
 * 取自后端 `StudentSortField` 枚举（`id` / `name` / `status` / `birthDate`），
 * 不是员工列表那六个字段；白名单外字段后端回 `400 + 90001`，前端不静默忽略。
 */
export const STUDENT_SORT_FIELDS: readonly string[] = [
  'birthDate',
  'id',
  'name',
  'status',
];

/** 学生列表默认分页大小（后端缺省 `size=20`）。 */
export const ENROLLMENT_LIST_PAGE_SIZE = 20;

/** 学生列表分页大小上限（后端 `size ∈ 1..200`，越界回 `400 + 90001`）。 */
export const ENROLLMENT_PAGE_SIZE_MAX = 200;

/** 学生姓名长度上限，与后端 `Student.MAX_NAME_LENGTH` 对齐（50）。 */
export const STUDENT_NAME_MAX_LENGTH = 50;

/** 性别长度上限，与后端 `Student.MAX_GENDER_LENGTH` 对齐（32）。 */
export const STUDENT_GENDER_MAX_LENGTH = 32;

/**
 * 变更原因长度上限（**契约未规定**）。
 *
 * 后端 `RemoveStudentCmd.reason` / `LeaveSchoolCmd.reason` 只要求必填，没有长度约束；
 * 这里取 200 **仅作本地输入上限提示**，不是后端契约，不得据此判后端拒绝。
 */
export const MEMBERSHIP_REASON_MAX_LENGTH = 200;

/** 学籍状态 → 中文。 */
export const STUDENT_STATUS_LABELS: Readonly<Record<string, string>> = {
  ACTIVE: '在读',
  LEFT: '已离校',
};

/** 归属类型 → 中文。 */
export const MEMBERSHIP_TYPE_LABELS: Readonly<Record<string, string>> = {
  AUXILIARY: '辅助班',
  PRIMARY: '主班',
};

/** 归属派生状态 → 中文。 */
export const MEMBERSHIP_EFFECTIVE_STATUS_LABELS: Readonly<
  Record<string, string>
> = {
  ACTIVE: '生效中',
  ENDED: '已结束',
};

// ── 排序（仅端点 47 分页；写端点与 53/54 读模型都不排序）─────────────────────

/** 排序方向；后端只接受小写 `asc|desc`。 */
export type StudentSortDirection = 'asc' | 'desc';

/** 结构化排序项。 */
export interface StudentSortItem {
  direction: StudentSortDirection;
  field: string;
}

/** 调用方可传结构化排序项或后端格式字符串（`field` / `field,desc`）。 */
export type StudentSortInput = string | StudentSortItem;

// ── 端点 47：学生列表 ───────────────────────────────────────────────────────

/** 列表行（`StudentListItem`）。分班前 `primaryClazzId` / `primaryClazzDisplayName` 恒 `null`。 */
export interface StudentView {
  studentId: string;
  name: string;
  gender: null | string;
  birthDate: null | string;
  status: StudentStatus;
  primaryClazzId: null | string;
  primaryClazzDisplayName: null | string;
}

/** 分页夹紧用的请求参数。 */
export interface StudentPageParams {
  page?: number;
  size?: number;
}

/**
 * 学生列表查询（`GET /enrollment/students`）。
 *
 * `keyword` 按 `name` 模糊；`status` 缺省由后端按 `ACTIVE`；`sort` 缺省由后端取
 * `id,asc`（`StudentSort.kt` 的 `DEFAULT_SORT`），因此**缺省不下发 `sort`**。
 */
export interface StudentListQuery {
  clazzId?: string;
  keyword?: string;
  status?: StudentStatus;
  /**
   * **按学籍号精确查询**（端点 47 的可选过滤，2026-10-11 补）。
   *
   * 这是详情页与深链取单个学生的**唯一**入口（没有"按学籍号取单个学生"的独立端点）。
   *
   * ⚠️ 服务端口径：**传了 `studentId` 时 `status` 缺省 = 不限**（在读与已离校都返回），
   * 因为取数前不可能知道这个学生是否已离校；不传 `studentId` 时 `status` 缺省仍是 `ACTIVE`。
   * 调用方若要"只看在读"，必须显式给 `status: 'ACTIVE'`。
   */
  studentId?: string;
  page?: number;
  size?: number;
  sort?: readonly StudentSortInput[];
}

/** 服务端分页外壳（`total` 来自 `Long` ⇒ 报文里是**字符串**）。 */
export interface StudentPageShell {
  /** 空结果恒为 `[]`，不是 `null`；这里仍按可空读，读到脏值就回落到空数组。 */
  items?: null | StudentView[];
  page?: null | number;
  size?: null | number;
  /** ⚠️ **字符串**（如 `"137"`），不是数字。 */
  total?: null | number | string;
  totalPages?: null | number;
  /** 读模型横截面（`YYYY-MM-DD`）。 */
  asOfDate?: null | string;
}

/** 归一后的分页结果：`items` 恒为数组，`total` 保持字符串、另给一份折算好的数字。 */
export interface StudentPageResult {
  items: StudentView[];
  page: number;
  size: number;
  /** ⚠️ **原样字符串**（`Long` 纪律）。要参与显示/控件请用 `totalNumber`。 */
  total: string;
  /** **仅供分页控件与"筛选后共 N 人"文案**；不要拿它当 id / 计数参与其它运算。 */
  totalNumber: number;
  totalPages: number;
  asOfDate: null | string;
}

/** 夹紧 `page`：缺省 / 非数字 / `< 1` ⇒ `1`。 */
function normalizeStudentPage(page: null | number | undefined): number {
  if (page === null || page === undefined || !Number.isFinite(page)) {
    return 1;
  }
  return Math.max(1, Math.trunc(page));
}

/** 夹紧 `size`：缺省 20、范围 1..200（后端越界回 `400 + 90001`）。 */
function normalizeStudentPageSize(size: null | number | undefined): number {
  if (size === null || size === undefined || !Number.isFinite(size)) {
    return ENROLLMENT_LIST_PAGE_SIZE;
  }
  return Math.min(ENROLLMENT_PAGE_SIZE_MAX, Math.max(1, Math.trunc(size)));
}

/** 解析后端格式的单项排序；格式非法返回 `null`（沿用班级列表同一口径）。 */
function parseStudentSortItem(value: string): null | StudentSortItem {
  const [rawField, rawDirection] = value.trim().split(',');
  const field = rawField?.trim();
  if (!field) {
    return null;
  }
  const direction = rawDirection?.trim().toLowerCase();
  if (
    direction !== undefined &&
    direction !== '' &&
    direction !== 'asc' &&
    direction !== 'desc'
  ) {
    return null;
  }
  return { direction: direction === 'desc' ? 'desc' : 'asc', field };
}

/** 只保留白名单内且格式合法的排序项。 */
function normalizeStudentSort(
  values: readonly StudentSortInput[] | undefined,
  allowedFields: readonly string[],
): StudentSortItem[] {
  if (!values) {
    return [];
  }
  return values.flatMap((value): StudentSortItem[] => {
    const item =
      typeof value === 'string'
        ? parseStudentSortItem(value)
        : { direction: value.direction, field: value.field };
    if (!item || !allowedFields.includes(item.field)) {
      return [];
    }
    return [item];
  });
}

/** 输出后端 `field,direction` 格式。 */
function formatStudentSort(item: StudentSortItem): string {
  return `${item.field},${item.direction}`;
}

/**
 * 界面查询 → query string（顺序与 `kmp3/docs/API.md` §3.10 端点 47 逐字一致：
 * `keyword` → `status` → `page` → `size` → `sort`）。
 *
 * 三条口径：
 * 1. `page` / `size` **先夹紧再下发**（`page=0` / `size=201` 后端回 `400 + 90001`）；
 * 2. `keyword` / `status` / `studentId` / `sort` 为空则**不下发**（发空条件与不发应当只有一种形态，
 *    空 `status` 还会被当成非法枚举）；
 * 3. `sort` 只认白名单；**缺省不发**，由后端 `id,asc` 决定。
 */
export function studentListQueryString(
  query: StudentListQuery,
  allowedFields: readonly string[] = STUDENT_SORT_FIELDS,
): string {
  const params: Record<string, ClazzQueryValue> = {};
  // `studentId` 是精确过滤：有值才下发（ID 是字符串，不做数字转换）。
  // 🔴 传了它，服务端的 `status` 缺省就从 `ACTIVE` 变成"不限"——这是详情页能查到
  // 已离校学生的原因，也是为什么这里**不能**顺手补一个 `status=ACTIVE`。
  const studentId = query.studentId?.trim();
  if (studentId) {
    params.studentId = studentId;
  }
  const keyword = query.keyword?.trim();
  if (keyword) {
    params.keyword = keyword;
  }
  if (query.status === 'ACTIVE' || query.status === 'LEFT') {
    params.status = query.status;
  }
  const clazzId = query.clazzId?.trim();
  if (clazzId) {
    params.clazzId = clazzId;
  }
  params.page = normalizeStudentPage(query.page);
  params.size = normalizeStudentPageSize(query.size);
  const sort = normalizeStudentSort(query.sort, allowedFields);
  if (sort.length > 0) {
    params.sort = sort.map(formatStudentSort);
  }
  return buildQuery(params);
}

/**
 * 读取分页外壳（纯函数）。
 *
 * 三条口径与员工列表一致：
 * 1. **`total` 是字符串**：保留原值，另给折算成数字的 `totalNumber` 喂分页控件；
 * 2. `items` 读不到就回落空数组（契约保证是 `[]`，但页面不该因一个脏字段整表崩掉）；
 * 3. `page` / `size` 读不到时回落到**本次请求用的值**（`fallback`）。
 *
 * ⚠️ 这里**不做夹紧**：越界页后端回 `200 + items: [] + 真实 total/totalPages`，
 * 夹紧是调用方的事（见 `clampStudentPage`）。
 */
export function readStudentPageShell(
  shell: unknown,
  fallback: StudentPageParams,
): StudentPageResult {
  const source = asRecord(shell) as StudentPageShell;
  const rawTotal = source.total;
  const total =
    rawTotal === null || rawTotal === undefined ? '0' : String(rawTotal);
  const totalNumber = Number(total);
  const rawTotalPages = Number(source.totalPages);
  return {
    items: Array.isArray(source.items) ? source.items : [],
    page: normalizeStudentPage(source.page ?? fallback.page),
    size: normalizeStudentPageSize(source.size ?? fallback.size),
    total,
    totalNumber:
      Number.isFinite(totalNumber) && totalNumber > 0
        ? Math.trunc(totalNumber)
        : 0,
    totalPages:
      Number.isFinite(rawTotalPages) && rawTotalPages > 0
        ? Math.trunc(rawTotalPages)
        : 0,
    asOfDate: readNullableString(source.asOfDate),
  };
}

/**
 * 把页码夹回真实范围（**越界页的唯一出路**）。
 *
 * 后端对越界页回 `200` + `items: []` + **真实** `total` / `totalPages`，且 `page`
 * 按请求原值回显、不夹紧。不夹紧的话用户会盯着一张空表，而"筛选后共 N 人"明明不是 0。
 */
export function clampStudentPage(page: number, totalPages: number): number {
  const safePage = normalizeStudentPage(page);
  if (!Number.isFinite(totalPages) || totalPages < 1) {
    return 1;
  }
  return Math.min(safePage, Math.trunc(totalPages));
}

// ── 端点 48：建档 ───────────────────────────────────────────────────────────

/** 建档子表单里的一行家长联系人（`phone` 必填，`name` / `relation` 选填）。 */
export interface RegisterGuardianContactForm {
  name?: string;
  phone?: string;
  relation?: string;
}

/** 建档表单（`gender` 后端是自由文本，不校验枚举）。 */
export interface RegisterStudentForm {
  name: string;
  gender?: string;
  birthDate?: string;
  /**
   * 家长联系人（**至少 1 条**，后端 `90001`）。
   *
   * 类型上写成必填：漏传会是一个编译错误，而不是上线后才发现的一串 `400`——
   * 与后端把 `guardians` 做成 `RegisterStudentCmd` 的**必填参数**是同一个理由。
   */
  guardians: RegisterGuardianContactForm[];
}

/**
 * 建档请求里的一条联系人（`phone` 必填；未填项**不下发字段**）。
 *
 * 与端点 58 的 `AddGuardianContactRequest` 只差 `commandId`：联系人本身在**同一个命令**里创建，
 * 没有各自的幂等键。
 */
export interface RegisterGuardianContactInput {
  name?: string;
  phone: string;
  relation?: string;
}

/** 建档请求体。 */
export interface RegisterStudentRequest {
  name: string;
  gender?: string;
  birthDate?: string;
  guardians: RegisterGuardianContactInput[];
  commandId: string;
}

/** 同名已离校学生的提示（**不是判重**，建档本身不按姓名判重）。 */
export interface DuplicateLeftHint {
  studentId: string;
  name: string;
  birthDate: null | string;
}

/** 建档回执。 */
export interface RegisterStudentResult {
  studentId: string;
  status: StudentStatus;
  version: string;
  eventTypes: string[];
  /**
   * 建档时创建的联系人摘要（顺序 = 请求顺序）。
   *
   * 首次回执就落库 ⇒ 同一个 `commandId` 重放拿到的 `guardians` **逐字一致**，
   * 客户端可以放心用它渲染"这次一起建了谁"，不必再查一遍端点 57。
   */
  guardians: GuardianContactView[];
  duplicateLeftHint: DuplicateLeftHint | null;
}

/**
 * 组装建档请求。
 *
 * `gender` / `birthDate` **trim 后为空串 ⇒ 不带该字段**（"未提供"与"空串"只有一种形态）；
 * `name` 是必填项，恒携带 trim 后的值——空白姓名由表单校验与后端 `90001` 拦下，
 * 这里不静默丢弃（丢字段会比带空串更难排障）。`birthDate` 不得晚于业务今天由后端判。
 *
 * `guardians` **至少 1 条**：空清单在这里就抛（不发注定 `400 + 90001` 的请求），
 * 上限与请求内同号由 `page-logic` 的 `validateRegisterGuardianContacts` 先拦，
 * 后端仍是唯一裁决者（它会连同**整个建档**一起回滚）。
 */
export function buildRegisterStudentRequest(
  form: RegisterStudentForm,
  commandId: string,
): RegisterStudentRequest {
  const guardians = (form.guardians ?? []).map((item) =>
    buildGuardianContactInput(item),
  );
  if (guardians.length === 0) {
    throw new Error('新生建档必须至少录入一位家长联系人');
  }
  if (guardians.length > REGISTER_GUARDIANS_MAX) {
    throw new Error(`新生建档最多录入 ${REGISTER_GUARDIANS_MAX} 位家长联系人`);
  }

  const request: RegisterStudentRequest = {
    name: form.name.trim(),
    guardians,
    commandId,
  };
  const gender = form.gender?.trim();
  if (gender) {
    request.gender = gender;
  }
  const birthDate = form.birthDate?.trim();
  if (birthDate) {
    request.birthDate = birthDate;
  }
  return request;
}

// ── 端点 49~52：归属写操作 ──────────────────────────────────────────────────

/** 入班请求体（`membershipType` **必填、不从任何字段推导**）。 */
export interface AssignStudentRequest {
  studentId: string;
  clazzId: string;
  membershipType: MembershipType;
  validFrom: string;
  gradeOverride?: string;
  commandId: string;
}

/** 入班回执。 */
export interface AssignStudentResult {
  membershipId: string;
  studentId: string;
  clazzId: string;
  clazzName: string;
  campusId: string;
  membershipType: MembershipType;
  validFrom: string;
  validTo: null | string;
  version: string;
  eventTypes: string[];
}

/** 调班请求体（`membershipId` 走路径，**请求体不带**）。 */
export interface TransferStudentRequest {
  studentId: string;
  fromClazzId: string;
  toClazzId: string;
  effectiveFrom: string;
  reason: string;
  commandId: string;
}

/** 调班回执（源关系 `validTo = effectiveFrom − 1 天`）。 */
export interface TransferStudentResult {
  sourceMembershipId: string;
  sourceValidTo: string;
  targetMembershipId: string;
  targetValidFrom: string;
  membershipType: MembershipType;
  version: string;
  eventTypes: string[];
}

/** 移出请求体（`membershipId` 走路径）。 */
export interface RemoveStudentRequest {
  validTo: string;
  reason: string;
  commandId: string;
}

/** 移出回执。 */
export interface RemoveStudentResult {
  membershipId: string;
  validTo: string;
  closeDate: string;
  version: string;
  eventTypes: string[];
}

/** 离校请求体（`studentId` 走路径）。 */
export interface LeaveSchoolRequest {
  leftDate: string;
  reason: string;
  commandId: string;
}

/** 离校时被级联关闭的一条归属（`validTo` 是**实际**写入值，未必等于请求的 `leftDate`）。 */
export interface ClosedMembership {
  membershipId: string;
  clazzId: string;
  validTo: string;
}

/** 离校回执；`eventTypes` 长度 = `1 + closedMemberships.length`，**不是常量 1 条**。 */
export interface LeaveSchoolResult {
  studentId: string;
  status: StudentStatus;
  leftDate: string;
  version: string;
  eventTypes: string[];
  closedMemberships: ClosedMembership[];
}

/** 组装入班请求（`gradeOverride` trim 后为空则不携带）。 */
export function buildAssignStudentRequest(
  input: {
    studentId: string;
    clazzId: string;
    membershipType: MembershipType;
    validFrom: string;
    gradeOverride?: string;
  },
  commandId: string,
): AssignStudentRequest {
  const request: AssignStudentRequest = {
    studentId: input.studentId,
    clazzId: input.clazzId,
    membershipType: input.membershipType,
    validFrom: input.validFrom.trim(),
    commandId,
  };
  const gradeOverride = input.gradeOverride?.trim();
  if (gradeOverride) {
    request.gradeOverride = gradeOverride;
  }
  return request;
}

/**
 * 组装调班请求。
 *
 * **本地先拦 `fromClazzId === toClazzId`**：契约里这种请求会被后端回 `400 + 90001`
 * （`msg` 提示源目标相同），而它是纯前端就能判定的自相矛盾输入，没必要发一次网络。
 */
export function buildTransferStudentRequest(
  input: {
    studentId: string;
    fromClazzId: string;
    toClazzId: string;
    effectiveFrom: string;
    reason: string;
  },
  commandId: string,
): TransferStudentRequest {
  if (input.fromClazzId === input.toClazzId) {
    throw new Error('调班的源班级与目标班级不能相同');
  }
  return {
    studentId: input.studentId,
    fromClazzId: input.fromClazzId,
    toClazzId: input.toClazzId,
    effectiveFrom: input.effectiveFrom.trim(),
    reason: input.reason.trim(),
    commandId,
  };
}

/** 组装移出请求。 */
export function buildRemoveStudentRequest(
  input: { validTo: string; reason: string },
  commandId: string,
): RemoveStudentRequest {
  return {
    validTo: input.validTo.trim(),
    reason: input.reason.trim(),
    commandId,
  };
}

/** 组装离校请求。 */
export function buildLeaveSchoolRequest(
  input: { leftDate: string; reason: string },
  commandId: string,
): LeaveSchoolRequest {
  return {
    leftDate: input.leftDate.trim(),
    reason: input.reason.trim(),
    commandId,
  };
}

// ── 端点 56：更正档案 ───────────────────────────────────────────────────────

/**
 * 更正表单：`name` / `gender` / `birthDate` 为 `undefined` 表示**本次不修改**；
 * 要清空 `gender` / `birthDate` 必须用 `clearGender` / `clearBirthDate`。
 */
export interface ReviseStudentForm {
  name?: string;
  gender?: string;
  birthDate?: string;
  clearGender?: boolean;
  clearBirthDate?: boolean;
}

/** 更正请求体。 */
export interface ReviseStudentRequest {
  name?: string;
  gender?: string;
  birthDate?: string;
  clearGender?: boolean;
  clearBirthDate?: boolean;
  reason: string;
  commandId: string;
}

/** 更正回执（`changedFields` 是 `name` / `gender` / `birthDate` 的非空子集）。 */
export interface ReviseStudentResult {
  studentId: string;
  changedFields: string[];
  version: string;
  eventTypes: string[];
}

/**
 * 组装更正请求。**本地拦下两种自相矛盾 / 空操作输入**（抛 `Error`，不返回 `null`，
 * 因为调用点是"提交表单"，静默返回 `null` 会被误当成提交成功）：
 *
 * 1. `clearGender=true` 与 `gender`（非空白）同上，或 `clearBirthDate=true` 与
 *    `birthDate` 同上 —— 聚合里会拒绝，前端不该发；
 * 2. 一个待改字段都没有（三项 trim 后皆空且两个 clear 标志都是 `false`）—— 后端回
 *    `400 + 90001`，且这种请求没有任何业务含义。
 */
export function buildReviseStudentRequest(
  form: ReviseStudentForm,
  reason: string,
  commandId: string,
): ReviseStudentRequest {
  const name = form.name?.trim();
  const gender = form.gender?.trim();
  const birthDate = form.birthDate?.trim();
  const clearGender = form.clearGender === true;
  const clearBirthDate = form.clearBirthDate === true;

  if (clearGender && gender) {
    throw new Error('清空性别与填写性别不能同时提交');
  }
  if (clearBirthDate && birthDate) {
    throw new Error('清空出生日期与填写出生日期不能同时提交');
  }

  const request: ReviseStudentRequest = {
    reason: reason.trim(),
    commandId,
  };
  if (name) {
    request.name = name;
  }
  if (gender) {
    request.gender = gender;
  }
  if (birthDate) {
    request.birthDate = birthDate;
  }
  if (clearGender) {
    request.clearGender = true;
  }
  if (clearBirthDate) {
    request.clearBirthDate = true;
  }

  if (
    request.name === undefined &&
    request.gender === undefined &&
    request.birthDate === undefined &&
    !clearGender &&
    !clearBirthDate
  ) {
    throw new Error('更正档案至少要有一个待改字段');
  }

  return request;
}

// ── 端点 55：到期收口 ───────────────────────────────────────────────────────

/** 到期收口请求体（`commandId` **只审计、不是幂等键**，重复跑天然幂等）。 */
export interface ExpireDueRequest {
  asOfDate: string;
  limit?: number;
  dryRun?: boolean;
  commandId: string;
}

/** 一条被收口的归属。 */
export interface ExpiredMembership {
  membershipId: string;
  studentId: string;
  clazzId: string;
  validTo: string;
}

/** 一条被跳过的归属；`reason` 是给人看的文案，**不要解析**。 */
export interface SkippedMembership {
  membershipId: string;
  reason: string;
}

/** 到期收口回执（`dryRun=true` 时只回候选、不写库）。 */
export interface ExpireDueResult {
  asOfDate: string;
  dryRun: boolean;
  expiredCount: number;
  skippedCount: number;
  expired: ExpiredMembership[];
  skipped: SkippedMembership[];
}

// ── 端点 53/54：读模型（都**刻意不分页**）────────────────────────────────────

/** 班级名册查询（同时给 `termId` 与 `asOfDate` 时**以 `termId` 为准**）。 */
export interface ClazzRosterQuery {
  termId?: string;
  asOfDate?: string;
}

/** 名册行。 */
export interface ClazzRosterItem {
  membershipId: string;
  studentId: string;
  studentName: null | string;
  clazzId: string;
  membershipType: MembershipType;
  validFrom: string;
  validTo: null | string;
  gradeOverride: null | string;
  effectiveEndDate: null | string;
  effectiveStatus: MembershipEffectiveStatus;
}

/** 班级名册（`resolvedTermId` 非空：后端必回一个解析出的学期）。 */
export interface ClazzRosterView {
  clazzId: string;
  clazzName: string;
  asOfDate: string;
  resolvedTermId: null | string;
  primaryCount: number;
  auxiliaryCount: number;
  items: ClazzRosterItem[];
}

/** 学生班级历史查询。 */
export interface StudentClazzHistoryQuery {
  from?: string;
  to?: string;
  membershipType?: MembershipType;
  termId?: string;
  asOfDate?: string;
}

/** 历史行。 */
export interface StudentClazzHistoryItem {
  membershipId: string;
  clazzId: string;
  clazzName: string;
  campusId: string;
  clazzType: string;
  membershipType: MembershipType;
  validFrom: string;
  validTo: null | string;
  gradeOverride: null | string;
  derivedGrade: null | string;
  derivedDisplayName: string;
  resolvedTermId: string;
  effectiveStatus: MembershipEffectiveStatus;
  sourceCommandId: string;
  graduationWarning: boolean;
  graduationWarningText: null | string;
}

/** 学生班级历史（`items` 为空时 `resolvedTermId` 可空）。 */
export interface StudentClazzHistoryView {
  studentId: string;
  studentName: string;
  asOfDate: string;
  resolvedTermId: null | string;
  items: StudentClazzHistoryItem[];
}

/**
 * 读取班级名册（纯函数，端点 53 **不分页**，所以这里不做任何分页组装）。
 *
 * `items` 非数组 ⇒ `[]`；`primaryCount` / `auxiliaryCount` 缺失或非法 ⇒ `0`。
 * 条目逐字段回落：`membershipType` 读不到 ⇒ `PRIMARY`、`effectiveStatus` 读不到 ⇒ `ACTIVE`
 * （后端保证取值封闭，这里只为不把 `undefined` 漏进已声明的类型）。
 */
export function readClazzRosterShell(payload: unknown): ClazzRosterView {
  const source = asRecord(payload);
  return {
    clazzId: readString(source.clazzId),
    clazzName: readString(source.clazzName),
    asOfDate: readString(source.asOfDate),
    resolvedTermId: readNullableString(source.resolvedTermId),
    primaryCount: readCount(source.primaryCount),
    auxiliaryCount: readCount(source.auxiliaryCount),
    items: readArray(source.items).map(readClazzRosterItem),
  };
}

/** 读取学生班级历史（纯函数，端点 54 **不分页**）。 */
export function readStudentClazzHistoryShell(
  payload: unknown,
): StudentClazzHistoryView {
  const source = asRecord(payload);
  return {
    studentId: readString(source.studentId),
    studentName: readString(source.studentName),
    asOfDate: readString(source.asOfDate),
    resolvedTermId: readNullableString(source.resolvedTermId),
    items: readArray(source.items).map(readStudentClazzHistoryItem),
  };
}

/** 名册行逐字段回落。 */
function readClazzRosterItem(value: unknown): ClazzRosterItem {
  const row = asRecord(value);
  return {
    membershipId: readString(row.membershipId),
    studentId: readString(row.studentId),
    studentName: readNullableString(row.studentName),
    clazzId: readString(row.clazzId),
    membershipType: readMembershipType(row.membershipType),
    validFrom: readString(row.validFrom),
    validTo: readNullableString(row.validTo),
    gradeOverride: readNullableString(row.gradeOverride),
    effectiveEndDate: readNullableString(row.effectiveEndDate),
    effectiveStatus: readEffectiveStatus(row.effectiveStatus),
  };
}

/** 历史行逐字段回落。 */
function readStudentClazzHistoryItem(value: unknown): StudentClazzHistoryItem {
  const row = asRecord(value);
  return {
    membershipId: readString(row.membershipId),
    clazzId: readString(row.clazzId),
    clazzName: readString(row.clazzName),
    campusId: readString(row.campusId),
    clazzType: readString(row.clazzType),
    membershipType: readMembershipType(row.membershipType),
    validFrom: readString(row.validFrom),
    validTo: readNullableString(row.validTo),
    gradeOverride: readNullableString(row.gradeOverride),
    derivedGrade: readNullableString(row.derivedGrade),
    derivedDisplayName: readString(row.derivedDisplayName),
    resolvedTermId: readString(row.resolvedTermId),
    effectiveStatus: readEffectiveStatus(row.effectiveStatus),
    sourceCommandId: readString(row.sourceCommandId),
    graduationWarning: row.graduationWarning === true,
    graduationWarningText: readNullableString(row.graduationWarningText),
  };
}

/** 归属类型回落：读不到 ⇒ `PRIMARY`（后端取值封闭，这里只堵 `undefined`）。 */
function readMembershipType(value: unknown): MembershipType {
  return value === 'AUXILIARY' ? 'AUXILIARY' : 'PRIMARY';
}

/** 派生状态回落：只认 `ENDED`，其余（含缺失）⇒ `ACTIVE`。 */
function readEffectiveStatus(value: unknown): MembershipEffectiveStatus {
  return value === 'ENDED' ? 'ENDED' : 'ACTIVE';
}

// ── 端点 57~61：家长联系人（方案 A：一行 = 一名学生的一条联系人事实）──────────

/** 手机号长度（与后端 `GuardianPhone.LENGTH` 对齐）。 */
export const GUARDIAN_PHONE_LENGTH = 11;

/** 家长姓名长度上限，与后端 `GuardianContact.MAX_NAME_LENGTH` 对齐（50）。 */
export const GUARDIAN_NAME_MAX_LENGTH = 50;

/** 与孩子的关系长度上限，与后端 `GuardianContact.MAX_RELATION_LENGTH` 对齐（16）。 */
export const GUARDIAN_RELATION_MAX_LENGTH = 16;

/**
 * 建档时最多能带的联系人数，与后端 `MAX_REGISTER_GUARDIANS`（= 5）对齐。
 *
 * ⚠️ 这是**建档命令**的上限，不是"一名学生能有多少联系人"的上限——
 * 建档之后可以用端点 58 继续追加，总数不受这个数字约束。
 */
export const REGISTER_GUARDIANS_MAX = 5;

/**
 * 关系候选（`AutoComplete` 的下拉建议，**不限制自由输入**）。
 *
 * 关系是**自由文本**（D15：外婆 / 继母 / 姑姑都要能录）⇒ 这里**不得**改成 `Select`，
 * 那会把"其他"变成唯一出路；候选只省打字，公式口径是"填什么都行、只是建议"。
 */
export const GUARDIAN_RELATION_SUGGESTIONS: readonly string[] = [
  '爸爸',
  '妈妈',
  '爷爷',
  '奶奶',
  '外公',
  '外婆',
];

/**
 * 是否合法手机号（**严格 11 位**，与后端 `GuardianPhone` + 表上 `CHECK` 逐字一致）。
 *
 * 后端**不做归一化**：`+86` / 空格 / 短横线 / 固话一律 `400 + 90001`；
 * 前端用**逐字相同**的正则提前拦住，只是省一次注定失败的请求——**宽一格就会在真机上必现 400**。
 */
export function isMobilePhone(value: string): boolean {
  return /^1[3-9]\d{9}$/.test(value.trim());
}

/** 端点 57 行。姓名 / 关系**未填就是 `null`**（不是 `""`，也不是"未填写"这类哨兵）。 */
export interface GuardianContactView {
  contactId: string;
  name: null | string;
  phone: string;
  relation: null | string;
}

/**
 * 端点 57 输出：**刻意不分页**（一名学生的联系人是"一眼看得完"的规模，
 * 后端因此不提供 `page` / `size`，前端不得自己造分页控件）。
 */
export interface GuardianContactListView {
  studentId: string;
  items: GuardianContactView[];
}

/** 端点 61 行：跨学生反查的一行 = (学生, 联系人) 组合。 */
export interface GuardianSearchItem {
  studentId: string;
  studentName: string;
  studentStatus: StudentStatus;
  /** 未分班 / 有效主班不止一条 ⇒ `null`（**不是**"没有班级"的空字符串）。 */
  primaryClazzId: null | string;
  primaryClazzDisplayName: null | string;
  contactId: string;
  contactName: null | string;
  phone: string;
  relation: null | string;
}

/** 端点 61 查询。`phone` **必填**：缺失 / 非法 ⇒ 后端 `400 + 90001`（不是"查无结果"）。 */
export interface GuardianSearchQuery {
  phone: string;
  page?: number;
  size?: number;
}

/** 端点 61 归一后的结果（与学生列表同一分页口径 + `asOfDate` 回显）。 */
export interface GuardianSearchResult {
  items: GuardianSearchItem[];
  page: number;
  size: number;
  /** ⚠️ **原样字符串**（`Long` 纪律）。要参与显示请用 `totalNumber`。 */
  total: string;
  totalNumber: number;
  totalPages: number;
  /**
   * 读模型横截面（业务今天，`Asia/Shanghai`）。
   *
   * 主班是**时点事实** ⇒ 不回显日期就无法解释"昨天看到的班今天没了"（与学生列表同理由）。
   */
  asOfDate: null | string;
}

/** 家长联系人表单（新增 / 更正共用）。 */
export interface GuardianContactForm {
  name?: string;
  phone?: string;
  relation?: string;
  /** 仅更正用：把已填的姓名清空。 */
  clearName?: boolean;
  /** 仅更正用：把已填的关系清空。 */
  clearRelation?: boolean;
}

/** 端点 58 请求体。 */
export interface AddGuardianContactRequest {
  name?: string;
  phone: string;
  relation?: string;
  commandId: string;
}

/** 端点 58 回执。 */
export interface AddGuardianContactResult {
  contactId: string;
  studentId: string;
  version: string;
  eventTypes: string[];
}

/**
 * 端点 59 请求体。
 *
 * ⚠️ **没有 `clearPhone`**：联系电话是家长的唯一必填项、也是反查的键，**不可清空**，
 * 只能改成另一个合法手机号（要"删掉这个号"就删掉整条联系人）。
 */
export interface ReviseGuardianContactRequest {
  name?: string;
  phone?: string;
  relation?: string;
  clearName?: boolean;
  clearRelation?: boolean;
  commandId: string;
}

/** 端点 59 回执（`changedFields` 是 `name` / `phone` / `relation` 的非空子集）。 */
export interface ReviseGuardianContactResult {
  contactId: string;
  studentId: string;
  changedFields: string[];
  version: string;
  eventTypes: string[];
}

/** 端点 60 请求体（**终态写**：重放同一 `commandId` 也回 `50005`）。 */
export interface RemoveGuardianContactRequest {
  commandId: string;
}

/** 端点 60 回执。 */
export interface RemoveGuardianContactResult {
  contactId: string;
  studentId: string;
  version: string;
  eventTypes: string[];
}

/**
 * 组装端点 61 的 query string（`phone` → `page` → `size`）。
 *
 * `phone` 有值就下发；**空串会被 `buildQuery` 丢掉**（与其它端点同一口径），
 * 于是后端拿到的是"缺 `phone`"——它对这个输入明确回 `400 + 90001`，
 * 与"传了非法号码"同一个结论，因此这里不做额外特判。
 * `page` / `size` **先夹紧再下发**（`page=0` / `size=201` 后端回 `400 + 90001`）。
 * 页面应当先本地校验手机号格式（`isMobilePhone`）再调用，省一次注定失败的往返。
 */
export function guardianSearchQueryString(query: GuardianSearchQuery): string {
  return buildQuery({
    phone: query.phone.trim(),
    page: normalizeStudentPage(query.page),
    size: normalizeStudentPageSize(query.size),
  });
}

/**
 * 一行联系人表单 → 请求字段（端点 48 与端点 58 **共用同一份规范化**）。
 *
 * `phone` trim 后必填且必须匹配 `isMobilePhone`（本地抛 `Error`）；
 * `name` / `relation` trim 后为空 ⇒ **字段不下发**（"没填"与后端 `null` 同义，
 * 发空串会被当成"填了个空名字"，与"未填写"混淆）。
 *
 * 建档与"单独新增联系人"的口径必须是同一套：分两份写会在其中一份改动时静默分叉，
 * 而两条路径最终都落到同一个领域对象 `GuardianContact`。
 */
export function buildGuardianContactInput(
  form: RegisterGuardianContactForm,
): RegisterGuardianContactInput {
  const phone = form.phone?.trim() ?? '';
  if (!phone) {
    throw new Error('联系电话必填');
  }
  if (!isMobilePhone(phone)) {
    throw new Error('联系电话必须是 11 位手机号');
  }
  const input: RegisterGuardianContactInput = { phone };
  const name = form.name?.trim();
  if (name) {
    input.name = name;
  }
  const relation = form.relation?.trim();
  if (relation) {
    input.relation = relation;
  }
  return input;
}

/**
 * 组装端点 58 请求：`phone` 必填且必须是合法手机号（本地拦下并抛 `Error`）。
 *
 * `name` / `relation` trim 后为空 ⇒ **字段不下发**。字段级规则与建档共用
 * [buildGuardianContactInput]，这里只补上命令的幂等键。
 */
export function buildAddGuardianContactRequest(
  form: GuardianContactForm,
  commandId: string,
): AddGuardianContactRequest {
  return { ...buildGuardianContactInput(form), commandId };
}

/**
 * 组装端点 59 请求。**本地拦下三种后端必拒的输入**（抛 `Error`，调用点是"提交表单"）：
 *
 * 1. `clearName` 与填写 `name` 同上（清空与修改是两件事，同时说等于没说）；
 * 2. `phone` 填了但非法（手机号格式）；
 * 3. 一个待改字段都没有（三项 trim 后皆空且两个 clear 标志都是 `false`）——
 *    后端回 `400 + 90001`，且这种请求没有业务含义。
 */
export function buildReviseGuardianContactRequest(
  form: GuardianContactForm,
  commandId: string,
): ReviseGuardianContactRequest {
  const name = form.name?.trim();
  const phone = form.phone?.trim();
  const relation = form.relation?.trim();
  const clearName = form.clearName === true;
  const clearRelation = form.clearRelation === true;

  if (clearName && name) {
    throw new Error('清空姓名与填写姓名不能同时提交');
  }
  if (phone && !isMobilePhone(phone)) {
    throw new Error('联系电话必须是 11 位手机号');
  }

  const request: ReviseGuardianContactRequest = { commandId };
  if (name) {
    request.name = name;
  }
  if (phone) {
    request.phone = phone;
  }
  if (relation) {
    request.relation = relation;
  }
  if (clearName) {
    request.clearName = true;
  }
  if (clearRelation) {
    request.clearRelation = true;
  }

  if (
    request.name === undefined &&
    request.phone === undefined &&
    request.relation === undefined &&
    !clearName &&
    !clearRelation
  ) {
    throw new Error('更正家长联系人至少要有一个待改字段');
  }

  return request;
}

/** 读端点 57（**不分页**，因此没有 `page` / `size` 可回落）。 */
export function readGuardianContactListShell(
  payload: unknown,
): GuardianContactListView {
  const source = asRecord(payload);
  return {
    studentId: readString(source.studentId),
    items: readArray(source.items).map((item) => readGuardianContactItem(item)),
  };
}

/** 读端点 61 的分页外壳（口径与 `readStudentPageShell` 一致，`items` 换成联系人行）。 */
export function readGuardianSearchShell(
  shell: unknown,
  fallback: StudentPageParams,
): GuardianSearchResult {
  const source = asRecord(shell) as {
    asOfDate?: unknown;
    items?: unknown;
    page?: null | number;
    size?: null | number;
    total?: null | number | string;
    totalPages?: null | number;
  };
  const rawTotal = source.total;
  const total =
    rawTotal === null || rawTotal === undefined ? '0' : String(rawTotal);
  const totalNumber = Number(total);
  const rawTotalPages = Number(source.totalPages);
  return {
    items: readArray(source.items).map((item) => readGuardianSearchItem(item)),
    page: normalizeStudentPage(source.page ?? fallback.page),
    size: normalizeStudentPageSize(source.size ?? fallback.size),
    total,
    totalNumber:
      Number.isFinite(totalNumber) && totalNumber > 0
        ? Math.trunc(totalNumber)
        : 0,
    totalPages:
      Number.isFinite(rawTotalPages) && rawTotalPages > 0
        ? Math.trunc(rawTotalPages)
        : 0,
    asOfDate: readNullableString(source.asOfDate),
  };
}

/** 读端点 57 行（`contactId` 是 `Long` ⇒ 报文里是字符串，**禁止 `Number()`**）。 */
function readGuardianContactItem(value: unknown): GuardianContactView {
  const row = asRecord(value);
  return {
    contactId: readString(row.contactId),
    name: readNullableString(row.name),
    phone: readString(row.phone),
    relation: readNullableString(row.relation),
  };
}

/** 读端点 61 行。 */
function readGuardianSearchItem(value: unknown): GuardianSearchItem {
  const row = asRecord(value);
  return {
    studentId: readString(row.studentId),
    studentName: readString(row.studentName),
    studentStatus: row.studentStatus === 'LEFT' ? 'LEFT' : 'ACTIVE',
    primaryClazzId: readNullableString(row.primaryClazzId),
    primaryClazzDisplayName: readNullableString(row.primaryClazzDisplayName),
    contactId: readString(row.contactId),
    contactName: readNullableString(row.contactName),
    phone: readString(row.phone),
    relation: readNullableString(row.relation),
  };
}

// ── 端点 62：学生就读轨迹（归属 × 升级型学期展开，**不分页**）────────────────

/**
 * 就读轨迹查询（**没有 `termId`**：展开轴固定为全部升级型学期，这是 62 与 54 的分野）。
 *
 * `from` / `to` 过滤的是**归属的 `validFrom`**（闭区间，与 54 逐字一致）；
 * `asOfDate` **不参与过滤**，它决定未闭合归属展开到哪一学期为止，并决定每行的
 * `effectiveStatus`。留空 ⇒ 服务端按业务今天观察并**回显实际值**。
 */
export interface StudentStudyTimelineQuery {
  asOfDate?: string;
  from?: string;
  membershipType?: MembershipType;
  to?: string;
}

/**
 * 轨迹行：一条归属 × 一个升级型学期（一条跨六年归属 ⇒ 12 行）。
 *
 * ⚠️ 可空字段**显式下发 `null`**（不是字段缺席），所以每个可空位都写成 `null | T`，
 * 读取侧一律"值是不是那个值"判断，**不得用 `in` / 真值性**判存在。
 * - `noTermCoverage === true`：该行不落在任何升级型学期轴上（暑期 / 轴外入班），
 *   `termId / termName / year / ordinalInYear / termFromDate / termToDate / campusName`
 *   全为 `null`，但 `clazzId / clazzName / segmentFrom / segmentTo` **必有值**；
 * - `graduationWarning === true`：归属越出校区年级域（该结班了），**只提示不是错误**，
 *   此时 `derivedGradeLevel / derivedGrade` 为 `null`、`derivedDisplayName` 回退成班名；
 * - `validTo === null` 是"未闭合"，不是缺数据；
 * - `gradeOverride` 只透传（年级显示永远用 `derivedGrade*`，前端不得自行推算年级）。
 */
export interface StudentStudyTimelineItem {
  campusId: string;
  campusName: null | string;
  clazzId: string;
  clazzName: string;
  clazzType: string;
  derivedDisplayName: string;
  derivedGrade: null | string;
  derivedGradeLevel: null | string;
  effectiveStatus: MembershipEffectiveStatus;
  graduationWarning: boolean;
  graduationWarningText: null | string;
  gradeOverride: null | string;
  membershipId: string;
  membershipType: MembershipType;
  noTermCoverage: boolean;
  ordinalInYear: null | number;
  segmentFrom: string;
  segmentTo: string;
  sourceCommandId: string;
  termFromDate: null | string;
  termId: null | string;
  termName: null | string;
  termToDate: null | string;
  validFrom: string;
  validTo: null | string;
  year: null | number;
}

/**
 * 就读轨迹响应根。
 *
 * ⚠️ `total` 是**行数的 Int 镜像**（恒等于 `items.length`），**不是分页总数**——
 * 62 不分页，别拿它算页数（与 §5.4 分页外壳里那个字符串 `total` 无关）。
 */
export interface StudentStudyTimelineView {
  asOfDate: string;
  items: StudentStudyTimelineItem[];
  studentId: string;
  studentName: string;
  studentStatus: StudentStatus;
  total: number;
}

/**
 * 轨迹查询串装配（纯函数，供 `getStudentStudyTimelineApi` 与用例共用）。
 *
 * 参数顺序固定 `from → to → membershipType → asOfDate`（与后端形参一致）；
 * 空值一律跳过 ⇒ 全空时返回 `''`，调用方**不能留裸 `?`**。
 */
export function studentStudyTimelineQueryString(
  query: StudentStudyTimelineQuery,
): string {
  return buildQuery({
    from: query.from,
    to: query.to,
    membershipType: query.membershipType,
    asOfDate: query.asOfDate,
  });
}

/**
 * 归一就读轨迹响应（纯函数，端点 62 **不分页**）。
 *
 * 非数组 `items` ⇒ `[]`；每个可空位显式落 `null`，缺字段与显式 `null` 同义。
 */
export function readStudentStudyTimelineShell(
  payload: unknown,
): StudentStudyTimelineView {
  const source = asRecord(payload);
  return {
    asOfDate: readString(source.asOfDate),
    items: readArray(source.items).map(readStudentStudyTimelineItem),
    studentId: readString(source.studentId),
    studentName: readString(source.studentName),
    studentStatus: readStudentStatus(source.studentStatus),
    total: readCount(source.total),
  };
}

/** 轨迹行逐字段回落：`Long` 走 `readString`，`Int` 走 `readNullableInt`。 */
function readStudentStudyTimelineItem(
  value: unknown,
): StudentStudyTimelineItem {
  const row = asRecord(value);
  return {
    campusId: readString(row.campusId),
    campusName: readNullableString(row.campusName),
    clazzId: readString(row.clazzId),
    clazzName: readString(row.clazzName),
    clazzType: readString(row.clazzType),
    derivedDisplayName: readString(row.derivedDisplayName),
    derivedGrade: readNullableString(row.derivedGrade),
    derivedGradeLevel: readNullableString(row.derivedGradeLevel),
    effectiveStatus: readEffectiveStatus(row.effectiveStatus),
    graduationWarning: row.graduationWarning === true,
    graduationWarningText: readNullableString(row.graduationWarningText),
    gradeOverride: readNullableString(row.gradeOverride),
    membershipId: readString(row.membershipId),
    membershipType: readMembershipType(row.membershipType),
    noTermCoverage: row.noTermCoverage === true,
    ordinalInYear: readNullableInt(row.ordinalInYear),
    segmentFrom: readString(row.segmentFrom),
    segmentTo: readString(row.segmentTo),
    sourceCommandId: readString(row.sourceCommandId),
    termFromDate: readNullableString(row.termFromDate),
    termId: readNullableString(row.termId),
    termName: readNullableString(row.termName),
    termToDate: readNullableString(row.termToDate),
    validFrom: readString(row.validFrom),
    validTo: readNullableString(row.validTo),
    year: readNullableInt(row.year),
  };
}

// ── 错误分类（页面不散写 `if (code === 50004)`）──────────────────────────────

/** 学生档案 / 班级归属写操作的错误分类。 */
export type EnrollmentErrorKind =
  | 'closed'
  | 'conflict'
  | 'denied'
  | 'notActive'
  | 'notFound'
  | 'param'
  | 'unknown';

/**
 * 错误码 → 分类。
 *
 * ⚠️ **文案不在这里**：用户可读文案统一登记在 `./types` 的 `ERROR_CODE_MESSAGES`
 * （本模块只补"分类"，供页面决定"提示 / 刷新取数 / 引导下一步"），
 * 同一个码在两处写文案迟早漂移。
 */
export const ENROLLMENT_ERROR_KINDS: Readonly<
  Record<number, EnrollmentErrorKind>
> = {
  [ErrorCode.STUDENT_NOT_FOUND]: 'notActive',
  [ErrorCode.CLAZZ_MEMBERSHIP_NOT_FOUND]: 'notFound',
  [ErrorCode.PRIMARY_MEMBERSHIP_CONFLICT]: 'conflict',
  [ErrorCode.MEMBERSHIP_ALREADY_CLOSED]: 'closed',
  // 端点 60（删除家长联系人）也是终态写：重放同一个 `commandId` 回 `50005`，
  // 说明页面上那条联系人已经不是最新真相 ⇒ 归 `notFound`（触发重新取数）。
  [ErrorCode.GUARDIAN_CONTACT_NOT_FOUND]: 'notFound',
  [ErrorCode.PARAM_INVALID]: 'param',
  [ErrorCode.COMMAND_IDEMPOTENCY_CONFLICT]: 'conflict',
  [ErrorCode.CLAZZ_NOT_FOUND]: 'notFound',
  [ErrorCode.ACADEMIC_TERM_NOT_FOUND]: 'notFound',
  [ErrorCode.ACCESS_DENIED]: 'denied',
};

/**
 * 任意异常 → 错误分类。**只按 `code` 分支**，不解析后端 `msg`；
 * 取不到统一外壳（网络 / 网关 / 非本后端响应）或码未登记 ⇒ `unknown`。
 */
export function describeEnrollmentError(error: unknown): EnrollmentErrorKind {
  const body = pickApiResponse(error);
  const code = body?.code;
  if (code === undefined) {
    return 'unknown';
  }
  return ENROLLMENT_ERROR_KINDS[code] ?? 'unknown';
}

/**
 * 该错误是否值得"重新取数"（本地持有的归属快照已经过期）。
 *
 * 依据：`50004`（归属已结束）/ `50003`（主班重叠冲突）/ `50002`·`20002`·`20004`
 * （对象已不存在）都意味着**当前页面上的数据不是最新真相**——别处已经收口、或本次操作
 * 与库里既有的开放段冲突——必须先重新拉取再让用户决策；
 * `param`（改输入）/ `denied`（换账号）/ `notActive` / `unknown` 重取无益。
 */
export function shouldReloadAfterError(kind: EnrollmentErrorKind): boolean {
  return kind === 'closed' || kind === 'conflict' || kind === 'notFound';
}

// ── 展示用纯函数 ────────────────────────────────────────────────────────────

/** 生效结束日展示：**只做空 ⇒ `—`**，不做任何格式转换（`YYYY-MM-DD` 原样）。 */
export function effectiveEndDateText(value: null | string): string {
  return value ? value : '—';
}

/** 该归属是否仍开放（`validTo` 为空 ⇒ 开放）。 */
export function isMembershipOpen(item: { validTo: null | string }): boolean {
  return !item.validTo;
}

// ── 私有回落工具 ────────────────────────────────────────────────────────────

/** 任意值 → 普通对象；非对象回落 `{}`。 */
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

/** 读字符串；空 / 缺失回落 `fallback`，非字符串按 `String()` 兜底。 */
function readString(value: unknown, fallback = ''): string {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  return typeof value === 'string' ? value : String(value);
}

/** 读可空字符串：空 / 缺失 ⇒ `null`。 */
function readNullableString(value: unknown): null | string {
  const text = readString(value);
  return text === '' ? null : text;
}

/** 读计数：非法 / 非正数 ⇒ `0`。 */
function readCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
}

/** 读数组：非数组 ⇒ `[]`。 */
function readArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * 读可空整数（端点 62 的 `year` / `ordinalInYear`）：
 * `null` / 缺失 / 非数 ⇒ **`null`**，**不得塌成 `0`**——`0` 在学年轴上是个合法坐标，
 * 把"轴外"读成"0 学年"会让分区判定失效。
 */
function readNullableInt(value: unknown): null | number {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

/** 学籍状态回落：只认 `LEFT`，其余（含缺失）⇒ `ACTIVE`（后端取值封闭，这里只堵 `undefined`）。 */
function readStudentStatus(value: unknown): StudentStatus {
  return value === 'LEFT' ? 'LEFT' : 'ACTIVE';
}
