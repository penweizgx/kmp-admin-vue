/** 员工接口类型、字段归一、分页和错误报文转换；契约见 docs/contracts/staffing.md。 */
import { ErrorCode, pickApiResponse, resolveErrorMessage } from './types';

// ── 枚举与字段上限（与后端同源的字面量）──────────────────────────────────────

/** 员工状态；`RESIGNED` 是**终止态**（不可回退）。 */
export type EmployeeStatus = 'ACTIVE' | 'RESIGNED';

/** 性别（后端 `Gender`）；`null` = 未填写（与 `UNKNOWN` 同义，见 `normalizeGender`）。 */
export type EmployeeGender = 'FEMALE' | 'MALE' | 'UNKNOWN';

/** 任教类型（后端 `TeachingType`，三类各派生一个内置角色）。 */
export type TeachingType = 'HEAD_TEACHER' | 'LIFE_TEACHER' | 'TEACHER';

/** 姓名上限（`t_employee.employee_name` 列宽 = 契约）。 */
export const EMPLOYEE_NAME_MAX_LENGTH = 50;
/** 身份证号上限（`t_employee.id_card_no` 列宽）。 */
export const EMPLOYEE_ID_CARD_MAX_LENGTH = 32;
/** 居住地址上限（`t_employee.address` 列宽）。 */
export const EMPLOYEE_ADDRESS_MAX_LENGTH = 200;
/** 手机号规则：与后端 `EmployeeProfile.PHONE_PATTERN` 逐字一致（11 位、1 开头、第二位 3~9）。 */
export const EMPLOYEE_PHONE_PATTERN = /^1[3-9]\d{9}$/;
/** 列表默认每页条数（下发给后端的 `size`；后端缺省也是 20）。 */
export const EMPLOYEE_LIST_PAGE_SIZE = 20;
/** 每页条数硬上限（后端 `size` ∈ 1..200，越界 ⇒ `400 + 90001`）。 */
export const EMPLOYEE_PAGE_SIZE_MAX = 200;
/**
 * 列表关键字长度上限（`keyword`）；与 `employee_name` 的列宽同为 50。
 *
 * ⚠️ 这是**拒绝**线而不是截断线：后端 `trim` 后 `> 50` 字一律回 `400 + 90001`
 * （`data.fieldErrors.keyword`），**不截断**——截断等于静默把用户搜的 60 字变成前 50 字。
 * 前端因此只把输入框卡在 50（`maxlength`），**不**在任何地方 `slice`。
 */
export const EMPLOYEE_KEYWORD_MAX_LENGTH = 50;
/** 任教班级下拉一次取满（T7 的上限是 200）。 */
export const TEACHING_CLAZZ_PICKER_SIZE = 200;

/** 三类任教类型（顺序即界面下拉顺序：班主任 → 普通老师 → 生活老师）。 */
export const TEACHING_TYPES: readonly TeachingType[] = [
  'HEAD_TEACHER',
  'TEACHER',
  'LIFE_TEACHER',
];

/**
 * 任教类型 → 中文名兜底。
 *
 * 正常路径一律用后端的 `typeName`（`Dtos.kt` 的 `TeachingAssignmentResponse.typeName`）；
 * 这张表只在**后端没给**（字段缺失）时兜底——两份映射必然漂移，所以它只是降落伞。
 */
// ── 视图与请求类型（与后端 DTO 同形；id 一律 string）─────────────────────────

/** 组织节点引用（部门挂载）。 */
export interface EmployeeNodeRef {
  name: null | string;
  nodeId: string;
}

/** 任教段（详情/列表同形）。 */
export interface TeachingAssignmentView {
  /** 班级所属校区；跨校区任教时它与员工的 `unitId` 不同，**不是异常**。 */
  campusId: null | string;
  /** 可能为 `null`（读侧装配查不到）⇒ 渲染必须兜底。 */
  campusName: null | string;
  clazzId: string;
  clazzName: null | string;
  derivedRoleCode: string;
  endDate: null | string;
  fromDate: string;
  isOpen: boolean;
  type: TeachingType;
  /** 后端给的中文名——**界面用它，不复刻映射**。 */
  typeName: string;
}

/**
 * 员工视图（列表与详情**同形**，后端 `EmployeeResponse`）。
 *
 * ⚠️ **没有 `recordedAt`**（见文件头第 2 条）。
 */
export interface EmployeeView {
  accountId: null | string;
  address: null | string;
  /** 能否**直接**彻底删除：建档 1 小时内，或已注销。**直接读，不自己算**。 */
  canPurgeDirectly: boolean;
  departments: EmployeeNodeRef[];
  /** 由任教关系**派生**的角色 code（只读，撤销入口在"解除任教"）。 */
  derivedRoleCodes: string[];
  employeeId: string;
  /** **显式授予**的角色 code。 */
  explicitRoleCodes: string[];
  gender: EmployeeGender | null;
  genderName: null | string;
  /** 身份证号（**已脱敏**）；未填写为 `null`。 */
  idCardNo: null | string;
  name: string;
  onboardedAt: string;
  /** 手机号（**已脱敏**，如 `139****1111`）。 */
  phone: string;
  resigned: boolean;
  resignedAt: null | string;
  status: EmployeeStatus;
  teachings: TeachingAssignmentView[];
  tenantId: string;
  unitId: string;
  unitName: null | string;
  unitPath: null | string;
}

/** staffing 写命令回执。 */
export interface EmployeeCommandReceipt {
  aggregateId: string;
  /** `0` = 与现状一致（**不是错误**）。 */
  recordedEvents: number;
}

/** 账号关联回执（**不含初始口令**）。 */
export interface AccountLinkReceipt {
  accountId: string;
  /** `false` = 复用了既有账号，**未改口令**。 */
  accountCreated: boolean;
  linkId: string;
  notified: boolean;
  recordedEvents: number;
}

/** 建档请求。 */
export interface OnboardEmployeeRequest {
  address?: null | string;
  departmentIds?: string[];
  gender?: EmployeeGender;
  idCardNo?: null | string;
  name: string;
  onboardedAt?: string;
  phone: string;
  roleCodes?: string[];
  unitId: string;
}

/** 改档请求（**整体替换**；`onboardedAt` 非空）。 */
export interface ModifyEmployeeProfileRequest {
  address?: null | string;
  gender?: EmployeeGender;
  idCardNo?: null | string;
  name: string;
  onboardedAt: string;
  phone: string;
}

/** 调岗请求。 */
export interface TransferEmployeeRequest {
  unitId: string;
}

/** 部门挂载请求（整体替换）。 */
export interface AssignEmployeeOrgRequest {
  departmentIds: string[];
}

/** 授 / 撤角色请求。 */
export interface EmployeeRolesRequest {
  roleCodes: string[];
}

/** 注销请求。 */
export interface ResignEmployeeRequest {
  reason?: string;
}

/** 彻底删除请求。 */
export interface DeleteEmployeeRequest {
  reason?: string;
}

/** 分配任教请求。 */
export interface AssignTeachingRequest {
  clazzId: string;
  fromDate: string;
  type: TeachingType;
}

/** 解除任教请求。 */
export interface ReleaseTeachingRequest {
  clazzId: string;
  releasedEndDate?: string;
  type: TeachingType;
}

/** 解除账号关联请求。 */
export interface RevokeEmployeeAccountLinkRequest {
  reason?: string;
}

/**
 * 员工列表查询：服务端分页 + 排序 + 服务端筛选（就是界面状态本身）。
 *
 * - `page` / `size` / `sort` 会**真的发给后端**（2026-10-05 起端点支持分页与排序）；
 * - `unitId` / `status` / `keyword` / `activeTeacherOnly` 是筛选，**筛选变化时调用方必须把 `page` 重置为 1**，
 *   否则会停在一个越界页上看到空表（后端不夹紧，见 `clampEmployeePage`）；
 * - `keyword` 走**服务端检索**（2026-10-05 片2 起）：匹配 姓名 ∨ 完整手机号 ∨ 工号，
 *   与 `unitId` / `status` / `activeTeacherOnly` 是 **AND**；`trim` 后为空则不下发（见 `toEmployeePageParams`）。
 */
export type EmployeeListQuery = EmployeePageState;

// ── 字段归一 ─────────────────────────────────────────────────────────────────

/**
 * 可选文本归一：`undefined` / `null` / 全空白 ⇒ `null`，否则去首尾空白。
 *
 * 为什么必须做：`EmployeeProfile` 的不变量是「身份证号不能是空白字符串（不填就传 null）」
 * ⇒ 表单里那个空串直接提交会吃 `90008`。`address` 后端只校验长度，但传 `null`
 * 语义更干净（"没填"与"填了一个空串"不该是两种东西）。
 */
export function normalizeOptionalText(
  value: null | string | undefined,
): null | string {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** 列表关键字归一：去首尾空白；`undefined` / `null` / 全空白 ⇒ `''`（= **不过滤**）。 */
export function normalizeEmployeeKeyword(
  value: null | string | undefined,
): string {
  return (value ?? '').trim();
}

/**
 * 手机号归一化：去掉空格 / 连字符 / 制表符。
 *
 * 与后端 `EmployeeProfile.normalizePhone` 同一手法——用户输入的格式差异不应产生
 * "两个看起来一样的手机号"（那会让租户内唯一性判定失效）。
 */
export function normalizeEmployeePhone(value: string): string {
  return value.replaceAll(/[\t -]/g, '');
}

/**
 * 性别归一：`null` 与 `'UNKNOWN'` 视为**同一件事**（都表示"未填写"）。
 *
 * 后端 `Gender.UNKNOWN` 的注释明确说"未填写与未知是同一件事"，
 * 而字段本身仍可为 `null`（存量数据）⇒ 判断"改没改"时必须把两者等价，
 * 否则表单里选一次"未知"就会被当成一次真实修改。
 */
export function normalizeGender(
  value: null | string | undefined,
): EmployeeGender {
  if (!value) return 'UNKNOWN';
  return value === 'MALE' || value === 'FEMALE' ? value : 'UNKNOWN';
}

/** Instant 归一（用于"改没改"的比较）；无法解析时回落原字符串。 */
export function normalizeInstant(
  value: null | string | undefined,
): null | string {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

/** 手机号脱敏（保留前 3 后 4）——**只用于比对，不用于展示**。 */
export function maskPhone(phone: string): string {
  const normalized = normalizeEmployeePhone(phone);
  if (normalized.length < 7) return normalized;
  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}

/** 身份证号脱敏（保留前 3 后 4）——**只用于比对，不用于展示**。 */
export function maskIdCardNo(idCardNo: string): string {
  if (idCardNo.length < 7) return '****';
  return `${idCardNo.slice(0, 3)}${'*'.repeat(idCardNo.length - 7)}${idCardNo.slice(-4)}`;
}

// ── 服务端分页：界面状态 → 查询参数 ──────────────────────────────────────────

/** 排序方向；后端只接受小写 `asc|desc`。 */
export type EmployeeSortDirection = 'asc' | 'desc';

/** 员工排序白名单（`kmp3/docs/API.md` §3.3.1「分页与排序」的员工那一行）。 */
export const EMPLOYEE_SORT_FIELDS = [
  'id',
  'name',
  'onboardedAt',
  'resignedAt',
  'status',
  'unitId',
] as const;

/** 白名单内的排序字段。 */
export type EmployeeSortField = (typeof EMPLOYEE_SORT_FIELDS)[number];

/** 结构化排序项。 */
export interface EmployeeSortItem {
  direction: EmployeeSortDirection;
  field: EmployeeSortField;
}

/**
 * 默认排序 `id,asc` —— 与后端未传 `sort` 时的缺省**逐字一致**
 * （后端改造前的 `order by e.id` 也是它，所以第一屏顺序不变）。
 * 前端选择**显式下发**它而不是省略：请求因此永远带 `sort`，参数映射可被用例逐字断言。
 */
export const EMPLOYEE_DEFAULT_SORT: EmployeeSortItem = {
  direction: 'asc',
  field: 'id',
};

/** 字段是否在白名单内（表格列的 `dataIndex` 必须过这一关再下发）。 */
export function isEmployeeSortField(
  value: unknown,
): value is EmployeeSortField {
  return (
    typeof value === 'string' &&
    (EMPLOYEE_SORT_FIELDS as readonly string[]).includes(value)
  );
}

/** 解析后端格式排序串（`name,asc`）；字段不在白名单或方向非法 ⇒ `null`。 */
export function parseEmployeeSort(
  value: null | string | undefined,
): EmployeeSortItem | null {
  if (!value) return null;
  const [rawField, rawDirection] = value.trim().split(',');
  const field = rawField?.trim() ?? '';
  if (!isEmployeeSortField(field)) return null;
  const direction = rawDirection?.trim().toLowerCase() ?? 'asc';
  if (direction !== '' && direction !== 'asc' && direction !== 'desc') {
    return null;
  }
  return { direction: direction === 'desc' ? 'desc' : 'asc', field };
}

/** 输出后端 `field,direction` 格式。 */
export function formatEmployeeSort(sort: EmployeeSortItem): string {
  return `${sort.field},${sort.direction}`;
}

/** 夹紧 `page`：缺省 / 非数字 / `< 1` ⇒ `1`（后端 `< 1` 回 `400 + 90001`，所以先夹好）。 */
export function normalizeEmployeePage(page: number | undefined): number {
  if (page === undefined || !Number.isFinite(page)) return 1;
  return Math.max(1, Math.trunc(page));
}

/** 夹紧 `size`：缺省 20、范围 1..200（后端越界回 `400 + 90001`）。 */
export function normalizeEmployeePageSize(size: number | undefined): number {
  if (size === undefined || !Number.isFinite(size)) {
    return EMPLOYEE_LIST_PAGE_SIZE;
  }
  return Math.min(EMPLOYEE_PAGE_SIZE_MAX, Math.max(1, Math.trunc(size)));
}

/** 列表页的界面状态（分页 + 排序 + 服务端筛选 + 服务端检索）。 */
export interface EmployeePageState {
  /** 仅返回存在开放任教段（`end_date IS NULL`）的在任教师；`false`/缺省 ⇒ 不过滤、不下发。 */
  activeTeacherOnly?: boolean | null;
  /**
   * 关键字（服务端检索）：匹配 姓名 ∨ **完整手机号** ∨ 工号，子串、不区分大小写
   * （大小写取决于列排序规则）。`trim` 后为空 ⇒ 不下发。
   *
   * ⚠️ **不匹配单位名 / 单位全路径 / 部门名 / 班级名**——这是**架构性取舍**（跨上下文 join
   * 与 DB 侧分页互斥，见 §3.9），不是没实现。用页面上的「单位」下拉做精确筛选，别在关键字里搜单位。
   */
  keyword?: null | string;
  page?: number;
  size?: number;
  /** `null` / 缺省 ⇒ 后端缺省排序 `id,asc`。 */
  sort?: EmployeeSortItem | null;
  status?: '' | EmployeeStatus | null;
  unitId?: null | string;
}

/** 真正下发给 `GET /api/staffing/employees` 的查询参数（已归一、已过白名单）。 */
export interface EmployeePageParams {
  /** 仅在为 `true` 时下发，缺省与 `false` 均省略以保持默认请求干净。 */
  activeTeacherOnly?: boolean;
  /** 从 `1` 起。 */
  page: number;
  /** `1..200`。 */
  size: number;
  /** 恒有值（缺省 `id,asc`）。 */
  sort: string;
  /** `trim` 后非空才下发；`> 50` 字**不下发也不截断**（见 `normalizeEmployeeKeyword`）。 */
  keyword?: string;
  status?: EmployeeStatus;
  unitId?: string;
}

/** 界面状态 → 查询参数（纯函数）。 */
export function toEmployeePageParams(
  state: EmployeePageState = {},
): EmployeePageParams {
  const params: EmployeePageParams = {
    page: normalizeEmployeePage(state.page),
    size: normalizeEmployeePageSize(state.size),
    sort: formatEmployeeSort(state.sort ?? EMPLOYEE_DEFAULT_SORT),
  };
  const unitId = state.unitId?.trim();
  if (unitId) params.unitId = unitId;
  if (state.status === 'ACTIVE' || state.status === 'RESIGNED') {
    params.status = state.status;
  }
  const keyword = normalizeEmployeeKeyword(state.keyword);
  if (keyword !== '') params.keyword = keyword;
  if (state.activeTeacherOnly === true) {
    params.activeTeacherOnly = true;
  }
  return params;
}

/** 查询参数 → query string（顺序固定：`unitId` → `status` → `keyword` → `activeTeacherOnly` → `page` → `size` → `sort`）。 */
export function employeePageQueryString(params: EmployeePageParams): string {
  const search = new URLSearchParams();
  if (params.unitId) search.set('unitId', params.unitId);
  if (params.status) search.set('status', params.status);
  if (params.keyword) search.set('keyword', params.keyword);
  if (params.activeTeacherOnly) search.set('activeTeacherOnly', 'true');
  search.set('page', String(params.page));
  search.set('size', String(params.size));
  search.set('sort', params.sort);
  return search.toString().replaceAll('%2C', ',');
}

// ── 服务端分页：分页外壳 → 页面状态 ──────────────────────────────────────────

/** 分页外壳的原始形状（`total` 来自 `Long` ⇒ 报文里是**字符串**）。 */
export interface EmployeePageShell {
  /** 空结果恒为 `[]`，不是 `null`；这里仍按可空读，读到脏值就回落到空数组。 */
  items?: EmployeeView[] | null;
  page?: null | number;
  size?: null | number;
  /** ⚠️ **字符串**（如 `"137"`），不是数字。 */
  total?: null | number | string;
  totalPages?: null | number;
}

/** 归一后的分页结果：`items` 恒为数组，`total` 保持字符串、另给一份折算好的数字。 */
export interface EmployeePageResult {
  items: EmployeeView[];
  page: number;
  size: number;
  /** ⚠️ **原样字符串**（`Long` 纪律）。要参与显示/控件请用 `totalNumber`。 */
  total: string;
  /** **仅供分页控件与"筛选后共 N 人"文案**；不要拿它当 id / 计数参与其它运算。 */
  totalNumber: number;
  totalPages: number;
}

/** 读取分页外壳（纯函数）。 */
export function readEmployeePageShell(
  shell: EmployeePageShell | null | undefined,
  fallback: { page?: number; size?: number } = {},
): EmployeePageResult {
  const rawTotal = shell?.total;
  const total =
    rawTotal === null || rawTotal === undefined ? '0' : String(rawTotal);
  const totalNumber = Number(total);
  const totalPages = Number(shell?.totalPages);
  return {
    items: Array.isArray(shell?.items) ? shell.items : [],
    page: normalizeEmployeePage(shell?.page ?? fallback.page),
    size: normalizeEmployeePageSize(shell?.size ?? fallback.size),
    total,
    totalNumber:
      Number.isFinite(totalNumber) && totalNumber > 0
        ? Math.trunc(totalNumber)
        : 0,
    totalPages:
      Number.isFinite(totalPages) && totalPages > 0
        ? Math.trunc(totalPages)
        : 0,
  };
}

/**
 * 把页码夹回真实范围（**越界页的唯一出路**）。
 *
 * 后端对越界页回 `200` + `items: []` + **真实** `total` / `totalPages`，并且
 * `page` **按请求原值回显、不夹紧**（契约写明）。最常见的成因是数据在两次请求之间
 * 被删了（删掉最后一页的最后一人，而前端还停在那页）。不夹紧的话用户会盯着一张
 * 空表，而下面的"筛选后共 N 人"明明不是 0——两个数字互相矛盾。
 */
export function clampEmployeePage(page: number, totalPages: number): number {
  const safePage = normalizeEmployeePage(page);
  if (!Number.isFinite(totalPages) || totalPages < 1) return 1;
  return Math.min(safePage, Math.trunc(totalPages));
}

// ── 错误码 → 文案（页面不散写 `if (code === 30013)`）──────────────────────────

/** 员工写操作的错误分类（页面据此决定"提示 / 刷新列表 / 引导下一步"）。 */
export type EmployeeErrorKind =
  | 'conflict'
  | 'denied'
  | 'derived-role'
  | 'notFound'
  | 'param'
  | 'state'
  | 'unknown';

/** 员工操作的失败描述。 */
export interface EmployeeActionError {
  code?: number;
  kind: EmployeeErrorKind;
  /** 给用户看的一句话。 */
  message: string;
  /** 后端原始 `msg`（`90008` 时它**就是**那句可读原因，必须原样展示）。 */
  rawMessage?: string;
}

/**
 * 错误码 → 分类。
 *
 * ⚠️ **文案不在这里**：员工相关的用户文案统一登记在 `./types` 的 `ERROR_CODE_MESSAGES`
 * （本模块只补"分类"，供页面决定是"提示"还是"刷新详情"还是"引导先注销"）。
 * 同一个码在两处写文案迟早漂移——`role-utils.ts` 那种自带一份文案表的写法这里**不照抄**。
 */
const EMPLOYEE_ERROR_KINDS: Readonly<Record<number, EmployeeErrorKind>> = {
  [ErrorCode.EMPLOYEE_NOT_FOUND]: 'notFound',
  [ErrorCode.EMPLOYEE_LINK_NOT_FOUND]: 'notFound',
  [ErrorCode.ROLE_CODE_NOT_FOUND]: 'notFound',
  [ErrorCode.EMPLOYEE_ACCOUNT_NOT_FOUND]: 'notFound',
  [ErrorCode.TEACHING_ASSIGNMENT_NOT_FOUND]: 'notFound',
  [ErrorCode.ACCOUNT_ALREADY_LINKED]: 'conflict',
  [ErrorCode.EMPLOYEE_ALREADY_LINKED]: 'conflict',
  [ErrorCode.EMPLOYEE_PHONE_TAKEN]: 'conflict',
  [ErrorCode.EMPLOYEE_DELETE_WINDOW_EXPIRED]: 'conflict',
  [ErrorCode.TEACHING_ASSIGNMENT_CONFLICT]: 'conflict',
  [ErrorCode.ROLE_NOT_ASSIGNABLE]: 'derived-role',
  [ErrorCode.EMPLOYEE_UNIT_INVALID]: 'param',
  [ErrorCode.EMPLOYEE_SUB_NODE_INVALID]: 'param',
  [ErrorCode.PARAM_INVALID]: 'param',
  [ErrorCode.REQUEST_BODY_UNREADABLE]: 'param',
  [ErrorCode.ILLEGAL_ARGUMENT]: 'param',
  /** `90008` 是**两种含义共用一个码**，只能按状态处理： */
  [ErrorCode.INVARIANT_VIOLATED]: 'state',
  [ErrorCode.ACCESS_DENIED]: 'denied',
};

/** 本模块能分类的全部错误码（用例据此断言"一个都没漏"）。 */
export const EMPLOYEE_ERROR_CODES: readonly number[] =
  Object.keys(EMPLOYEE_ERROR_KINDS).map(Number);

/** 任意异常 → `{code, kind, message}`。 */
export function describeEmployeeError(error: unknown): EmployeeActionError {
  const body = pickApiResponse(error);
  const code = body?.code;
  const rawMessage = body?.msg?.trim() || undefined;

  if (code === undefined) {
    const status = (error as undefined | { response?: { status?: number } })
      ?.response?.status;
    return {
      kind: 'unknown',
      message: status
        ? `请求失败（HTTP ${status}），请稍后重试`
        : '网络异常，请检查网络后重试',
    };
  }

  return {
    code,
    kind: EMPLOYEE_ERROR_KINDS[code] ?? 'unknown',
    message: resolveErrorMessage(code, rawMessage),
    rawMessage,
  };
}

/**
 * 该错误是否值得"刷新一次详情/列表"（数据已过期 ⇒ 用户看到的不是当前状态）。
 */
export function shouldRefreshAfterError(kind: EmployeeErrorKind): boolean {
  return kind === 'notFound' || kind === 'state';
}
