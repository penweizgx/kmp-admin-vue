import type {
  AccountLinkReceipt,
  EmployeeGender,
  EmployeeNodeRef,
  EmployeeStatus,
  EmployeeView,
  ModifyEmployeeProfileRequest,
  OnboardEmployeeRequest,
  TeachingAssignmentView,
  TeachingType,
} from '../../api/employee-utils';

import {
  EMPLOYEE_ADDRESS_MAX_LENGTH,
  EMPLOYEE_ID_CARD_MAX_LENGTH,
  EMPLOYEE_NAME_MAX_LENGTH,
  EMPLOYEE_PHONE_PATTERN,
  maskIdCardNo,
  maskPhone,
  normalizeEmployeePhone,
  normalizeGender,
  normalizeInstant,
  normalizeOptionalText,
} from '../../api/employee-utils';

const TEACHING_TYPE_LABELS: Readonly<Record<TeachingType, string>> = {
  HEAD_TEACHER: '班主任老师',
  LIFE_TEACHER: '生活老师',
  TEACHER: '普通老师',
};

/** 性别 → 中文名兜底（正常路径用后端的 `genderName`）。 */
const GENDER_LABELS: Readonly<Record<EmployeeGender, string>> = {
  FEMALE: '女',
  MALE: '男',
  UNKNOWN: '未知',
};

// ── 展示辅助 ─────────────────────────────────────────────────────────────────

/** 状态中文名（不区分 `resigned` 冗余字段，直接看 `status`）。 */
export function resolveEmployeeStatusLabel(
  status: null | string | undefined,
): string {
  return status === 'RESIGNED' ? '已注销' : '在职';
}

/** 性别中文名：优先后端的 `genderName`，缺失时用本地兜底表。 */
export function resolveGenderLabel(
  gender: null | string | undefined,
  genderName?: null | string,
): string {
  if (genderName) return genderName;
  if (!gender) return '未填写';
  return GENDER_LABELS[normalizeGender(gender)];
}

/** 任教类型中文名：优先后端的 `typeName`，缺失时用本地兜底表。 */
export function resolveTeachingTypeLabel(
  type: null | string | undefined,
  typeName?: null | string,
): string {
  if (typeName) return typeName;
  if (
    type === 'HEAD_TEACHER' ||
    type === 'LIFE_TEACHER' ||
    type === 'TEACHER'
  ) {
    return TEACHING_TYPE_LABELS[type];
  }
  return '未知类型';
}

/** 部门拼接展示；无部门 / 名字缺失时用 `—`（不渲染 `null`）。 */
export function formatDepartments(
  departments: readonly EmployeeNodeRef[] | undefined,
  empty = '—',
): string {
  const names = (departments ?? [])
    .map((item) => item.name?.trim() || item.nodeId)
    .filter((name) => name !== '');
  return names.length > 0 ? names.join('、') : empty;
}

/** 单位展示：优先 `unitName`，退回 `unitPath`，再退回 id（读侧装配可能缺名字）。 */
export function formatUnitName(employee: {
  unitId: string;
  unitName?: null | string;
  unitPath?: null | string;
}): string {
  return employee.unitName || employee.unitPath || employee.unitId;
}

/** 开放中的任教段。 */
export function openTeachings(
  teachings: readonly TeachingAssignmentView[] | undefined,
): TeachingAssignmentView[] {
  return (teachings ?? []).filter((item) => item.isOpen);
}

/** 开放任教段条数（列表"任教"列）。 */
export function openTeachingCount(
  teachings: readonly TeachingAssignmentView[] | undefined,
): number {
  return openTeachings(teachings).length;
}

/** 班级展示名：`clazzName` 缺失时退回 `clazzId`（不渲染 `null`）。 */
export function formatClazzName(
  teaching: Pick<TeachingAssignmentView, 'clazzId' | 'clazzName'>,
): string {
  return teaching.clazzName?.trim() || teaching.clazzId;
}

/** 校区展示名：**允许为 `null`** ⇒ 用 `—`（跨校区任教时它与员工单位可以不同）。 */
export function formatCampusName(
  teaching: Pick<TeachingAssignmentView, 'campusId' | 'campusName'>,
  empty = '—',
): string {
  return teaching.campusName?.trim() || teaching.campusId || empty;
}

/**
 * 前端预检：该员工在该班级是否已有同类型的**开放**任教段。
 *
 * 不变量"至多一条开放 `(clazzId, type)` 段"由后端把关（`30011`），这里只是让用户在
 * 点提交**之前**就看到冲突并禁用提交——而不是"点了看报错"。
 */
export function findOpenTeaching(
  teachings: readonly TeachingAssignmentView[] | undefined,
  clazzId: null | string | undefined,
  type: null | string | undefined,
): null | TeachingAssignmentView {
  if (!clazzId || !type) return null;
  return (
    openTeachings(teachings).find(
      (item) => item.clazzId === clazzId && item.type === type,
    ) ?? null
  );
}

/**
 * 解除任教的后果预判（纯函数，供界面给出准确提示）。
 *
 * - `invalid`：`releasedEndDate` 早于该段 `fromDate` ⇒ 后端会**物理移除**该段（不是截断）；
 *   但若该段是**当日建立当日解除**，这正是预期行为，界面应提示"将直接删除该段"。
 * - `remove`：同上（早于起始日 ⇒ 段被移除）。
 * - `truncate`：正常截断到指定日 / 昨天。
 */
export function teachingReleaseOutcome(
  fromDate: null | string | undefined,
  releasedEndDate: null | string | undefined,
): 'invalid' | 'remove' | 'truncate' {
  if (!releasedEndDate) return 'truncate';
  if (!fromDate) return 'truncate';
  if (releasedEndDate < fromDate) return 'remove';
  return 'truncate';
}

// ── 表单草稿 → 请求体 ────────────────────────────────────────────────────────

/** 档案草稿（建档 / 改档共用；`onboardedAt` 为 `Instant` 或 `null`）。 */
export interface EmployeeProfileDraft {
  address: string;
  gender: EmployeeGender | null;
  idCardNo: string;
  name: string;
  /** 建档可空（服务端取 now）；改档**必填**（后端 Kotlin 非空 `Instant`）。 */
  onboardedAt: null | string;
  phone: string;
}

/** 建档草稿（档案 + 单位 / 部门 / 初始角色）。 */
export interface EmployeeOnboardDraft extends EmployeeProfileDraft {
  departmentIds: string[];
  roleCodes: string[];
  unitId: null | string;
}

/**
 * 建档请求体。
 *
 * 归一化点：空串 → `null`；性别 `null` → 不下发（后端缺省即"未填写"）；
 * `onboardedAt` 为空时**不下发**（服务端取当前时刻，比前端算一个更可信）。
 */
export function buildOnboardRequest(
  draft: EmployeeOnboardDraft,
): OnboardEmployeeRequest {
  const request: OnboardEmployeeRequest = {
    name: draft.name.trim(),
    phone: normalizeEmployeePhone(draft.phone),
    unitId: draft.unitId ?? '',
  };
  if (draft.gender) request.gender = draft.gender;
  const idCardNo = normalizeOptionalText(draft.idCardNo);
  if (idCardNo !== null) request.idCardNo = idCardNo;
  const address = normalizeOptionalText(draft.address);
  if (address !== null) request.address = address;
  if (draft.onboardedAt) request.onboardedAt = draft.onboardedAt;
  if (draft.departmentIds.length > 0) {
    request.departmentIds = [...draft.departmentIds];
  }
  if (draft.roleCodes.length > 0) request.roleCodes = [...draft.roleCodes];
  return request;
}

/**
 * 改档请求体（**整体替换**）。
 *
 * `idCardNo` / `address` 为空串时**显式传 `null`**（不是不下发）——整体替换语义下
 * "不下发"与"传 null"在 Kotlin DTO 里都是 `null`，但显式传更能表达"清空"的意图。
 * ⚠️ `idCardNo` 传 `null` 是**真清空**：调用方必须先确认（见 `needsIdCardClearAck`）。
 */
export function buildProfileRequest(
  draft: EmployeeProfileDraft & { onboardedAt: string },
): ModifyEmployeeProfileRequest {
  return {
    address: normalizeOptionalText(draft.address),
    gender: draft.gender ?? undefined,
    idCardNo: normalizeOptionalText(draft.idCardNo),
    name: draft.name.trim(),
    onboardedAt: draft.onboardedAt,
    phone: normalizeEmployeePhone(draft.phone),
  };
}

// ── 改档的"改没改"判定与清空确认 ─────────────────────────────────────────────

/** 改档表单里"值没变"的字段清单（用于提示与跳过请求）。 */
export interface EmployeeProfileChanges {
  address: boolean;
  gender: boolean;
  idCardNo: boolean;
  name: boolean;
  onboardedAt: boolean;
  phone: boolean;
}

/** 逐字段判断用户是否真的改了值。 */
export function diffEmployeeProfile(
  current: Pick<
    EmployeeView,
    'address' | 'gender' | 'idCardNo' | 'name' | 'onboardedAt' | 'phone'
  >,
  draft: EmployeeProfileDraft,
): EmployeeProfileChanges {
  const typedIdCard = normalizeOptionalText(draft.idCardNo);
  const currentIdCard = normalizeOptionalText(current.idCardNo);
  const idCardNo =
    typedIdCard === null
      ? currentIdCard !== null
      : maskIdCardNo(typedIdCard) !== currentIdCard;

  const typedPhone = normalizeEmployeePhone(draft.phone);

  return {
    address:
      normalizeOptionalText(draft.address) !==
      normalizeOptionalText(current.address),
    gender: normalizeGender(draft.gender) !== normalizeGender(current.gender),
    idCardNo,
    name: draft.name.trim() !== (current.name ?? '').trim(),
    onboardedAt:
      normalizeInstant(draft.onboardedAt) !==
      normalizeInstant(current.onboardedAt),
    phone: typedPhone === '' ? false : maskPhone(typedPhone) !== current.phone,
  };
}

/** 四个"改了就是改了"的字段；`phone` / `idCardNo` 见 `diffEmployeeProfile` 的说明。 */
export function hasProfileChanges(changes: EmployeeProfileChanges): boolean {
  return Object.values(changes).some(Boolean);
}

/**
 * 改档提交前是否需要"确认清空身份证号"。
 *
 * 后端是**整体替换**：不重新输入身份证号就等于把它清掉，而响应里只有掩码
 * ⇒ 用户没有"原样保留"这条退路。所以这里要求显式确认，避免一次"只想改个名字"
 * 的操作静默抹掉身份证号。
 */
export function needsIdCardClearAck(
  current: Pick<EmployeeView, 'idCardNo'>,
  draft: Pick<EmployeeProfileDraft, 'idCardNo'>,
): boolean {
  return (
    normalizeOptionalText(current.idCardNo) !== null &&
    normalizeOptionalText(draft.idCardNo) === null
  );
}

// ── 表单本地校验（提交前拦截，避免吃 90008 / 90001）─────────────────────────

/** 表单问题：`field` 用于高亮控件，`messageKey` 用于取 i18n 文案。 */
export interface EmployeeFormIssue {
  field: string;
  messageKey: string;
}

/**
 * 档案表单本地校验（与后端同口径，**不比后端更严**）。
 *
 * 刻意**不做**的校验：
 * - **身份证号格式**：后端只校验"非空白 + ≤32 字符"，不做 18 位校验
 *   ⇒ 前端做格式校验只会比后端更严、误拦合法数据（`docs/employee/PLAN.md` Q7 裁决）。
 * - `fromDate <= endDate` 之外的日期语义：交给后端。
 */
export function validateEmployeeProfileDraft(
  draft: EmployeeProfileDraft,
  mode: 'create' | 'profile',
): EmployeeFormIssue | null {
  if (!draft.name.trim()) {
    return { field: 'name', messageKey: 'nameRequired' };
  }
  if (draft.name.trim().length > EMPLOYEE_NAME_MAX_LENGTH) {
    return { field: 'name', messageKey: 'nameTooLong' };
  }
  const phone = normalizeEmployeePhone(draft.phone);
  if (!phone) {
    return { field: 'phone', messageKey: 'phoneRequired' };
  }
  if (!EMPLOYEE_PHONE_PATTERN.test(phone)) {
    return { field: 'phone', messageKey: 'phoneInvalid' };
  }
  const idCardNo = normalizeOptionalText(draft.idCardNo);
  if (idCardNo !== null && idCardNo.length > EMPLOYEE_ID_CARD_MAX_LENGTH) {
    return { field: 'idCardNo', messageKey: 'idCardTooLong' };
  }
  const address = normalizeOptionalText(draft.address);
  if (address !== null && address.length > EMPLOYEE_ADDRESS_MAX_LENGTH) {
    return { field: 'address', messageKey: 'addressTooLong' };
  }
  if (mode === 'profile' && !draft.onboardedAt) {
    // 后端 `ModifyEmployeeProfileRequest.onboardedAt: Instant` 非空（源码 Dtos.kt:58）
    return { field: 'onboardedAt', messageKey: 'onboardedAtRequired' };
  }
  return null;
}

/** 建档草稿的额外校验：单位必填（`unitId` 是建档的必填项）。 */
export function validateOnboardDraft(
  draft: EmployeeOnboardDraft,
): EmployeeFormIssue | null {
  const profileIssue = validateEmployeeProfileDraft(draft, 'create');
  if (profileIssue) return profileIssue;
  if (!draft.unitId) {
    return { field: 'unitId', messageKey: 'unitRequired' };
  }
  return null;
}

// ── 状态机 × 权限码 → 按钮可用性 ─────────────────────────────────────────────

/** 需要落库的 11 个写操作（建档在列表页，单独判定）。 */
export type EmployeeActionKey =
  | 'assignOrg'
  | 'assignTeaching'
  | 'delete'
  | 'grantRole'
  | 'linkAccount'
  | 'releaseTeaching'
  | 'resign'
  | 'revokeRole'
  | 'transfer'
  | 'unlinkAccount'
  | 'update';

/** 某操作被拒绝的原因（界面据此给出**具体**理由，不静默置灰）。 */
export type EmployeeActionDenyReason =
  | 'already-linked'
  | 'closed-segment'
  | 'no-open-teaching'
  | 'no-permission'
  | 'not-linked'
  | 'purge-window'
  | 'resigned';

/** 单个操作的可用性判定结果。 */
export interface EmployeeActionGate {
  allowed: boolean;
  reason: EmployeeActionDenyReason | null;
}

/** 判定用的员工状态子集（从 `EmployeeView` 里挑出来的，便于用例构造）。 */
export interface EmployeeActionState {
  accountId: null | string;
  /** **直接读后端下发值**；前端不按时间自算 1 小时窗口。 */
  canPurgeDirectly: boolean;
  resigned: boolean;
  status: EmployeeStatus;
}

/** 判定用的权限子集（来自 `useEmployeeAccess` 的语义化布尔量）。 */
export type EmployeeActionPermissions = Partial<
  Record<EmployeeActionKey, boolean>
>;

/** 判定顺序恒定：**先权限码，后业务前置**（与角色页 `denyReason` 同一口径）。 */
function gateEmployee(
  hasPermission: boolean,
  stateReason: EmployeeActionDenyReason | null,
): EmployeeActionGate {
  if (!hasPermission) return { allowed: false, reason: 'no-permission' };
  if (stateReason) return { allowed: false, reason: stateReason };
  return { allowed: true, reason: null };
}

/** `RESIGNED` 是终止态：除"彻底删除"外，全部写操作都要被状态拦下。 */
const ACTIVE_ONLY_ACTIONS: readonly EmployeeActionKey[] = [
  'assignOrg',
  'assignTeaching',
  'grantRole',
  'releaseTeaching',
  'resign',
  'revokeRole',
  'transfer',
  'update',
];

/** 状态机 × 权限码 → 11 个操作的可用性。 */
export function evaluateEmployeeActions(
  state: EmployeeActionState,
  permissions: EmployeeActionPermissions = {},
): Record<EmployeeActionKey, EmployeeActionGate> {
  const resignedReason: EmployeeActionDenyReason | null = state.resigned
    ? 'resigned'
    : null;

  const result = {} as Record<EmployeeActionKey, EmployeeActionGate>;
  for (const action of ACTIVE_ONLY_ACTIONS) {
    result[action] = gateEmployee(Boolean(permissions[action]), resignedReason);
  }

  result.linkAccount = gateEmployee(
    Boolean(permissions.linkAccount),
    resignedReason ?? (state.accountId ? 'already-linked' : null),
  );
  result.unlinkAccount = gateEmployee(
    Boolean(permissions.unlinkAccount),
    resignedReason ?? (state.accountId ? null : 'not-linked'),
  );
  result.delete = gateEmployee(
    Boolean(permissions.delete),
    state.canPurgeDirectly ? null : 'purge-window',
  );

  return result;
}

/** 任教行级的"解除任教"判定（只有开放段可解除）。 */
export function gateTeachingRelease(input: {
  hasPermission: boolean;
  isOpen: boolean;
  resigned: boolean;
}): EmployeeActionGate {
  let stateReason: EmployeeActionDenyReason | null = null;
  if (input.resigned) stateReason = 'resigned';
  else if (!input.isOpen) stateReason = 'closed-segment';
  return gateEmployee(input.hasPermission, stateReason);
}

/** 任意操作是否被允许（`v-if` 之类的简写入口）。 */
export function isEmployeeActionAllowed(gate: EmployeeActionGate): boolean {
  return gate.allowed;
}

// ── 角色目录：可手工授予的显式角色 ───────────────────────────────────────────

/** `GET /api/identity/roles` 行里本模块关心的字段子集。 */
export interface AssignableRoleLike {
  isAssignable?: boolean;
  name?: null | string;
  roleCode: string;
  status?: null | string;
}

/**
 * 可手工授予的角色 = `isAssignable === true` **且** `status === 'ACTIVE'`。
 *
 * 这条过滤**天然排除了三类教师角色**（`teacher-head` / `teacher` / `teacher-life`
 * 的 `isAssignable = false`，只能由任教关系派生）——因此授权下拉里根本不会出现它们，
 * 后端 `30013` 只作并发兜底。**不要**在前端另写一份教师角色 code 黑名单：
 * 那份清单会随角色目录漂移，而 `isAssignable` 是后端权威口径。
 */
export function assignableRoles<TItem extends AssignableRoleLike>(
  roles: readonly TItem[] | undefined,
): TItem[] {
  return (roles ?? []).filter(
    (role) => role.isAssignable === true && role.status === 'ACTIVE',
  );
}

// ── 账号绑定回执 → 文案 key ──────────────────────────────────────────────────

/** 绑定回执 → i18n 键后缀（`page.staffing.employee.account.receipt.<key>`）。 */
export function accountLinkReceiptKey(
  receipt: Pick<AccountLinkReceipt, 'accountCreated' | 'notified'>,
): 'boundExisting' | 'createdNotified' | 'createdNotNotified' {
  if (!receipt.accountCreated) return 'boundExisting';
  return receipt.notified ? 'createdNotified' : 'createdNotNotified';
}
