import { preferences } from '@vben/preferences';

/**
 * 后端统一返回体 `{ code, data, msg }` 与业务错误码（唯一权威定义在 `_contracts` 的 `ErrorCode`）。
 * 仅六种协议码（401/403/404/405/415/500）保留专属 HTTP 状态码，其余业务失败（含认证细节/不存在/冲突）一律 HTTP 400。
 * 详见 docs/frontend/design-notes.md#api-types
 */

/** 统一返回体外壳 */
export interface ApiResponse<T = any> {
  /** 0 = 成功；非 0 = 业务错误码（六种协议码等于 HTTP 状态码） */
  code: number;
  /** 成功时是业务载荷；失败时一般为 null（有字段级明细时才有内容） */
  data: T;
  /** 给人读的一句话（中文），可兜底展示 */
  msg: string;
}

/** 参数校验失败时 data 里的字段级明细 */
export interface ApiFieldErrors {
  fieldErrors?: Record<string, string>;
}

/**
 * 业务错误码
 *
 * 六个业务分段：`10xxx` 身份 / `20xxx` 组织 / `30xxx` 员工 / `40xxx` 租户与入驻 /
 * `50xxx` enrollment（学生档案、班级归属）/ `60xxx` attendance（学生考勤）/ `90xxx` 平台。
 * 另加六个"等于 HTTP 状态码"的协议码（`401`~`500`）。
 *
 * ⚠️ 已废弃、**不要再使用**的旧码（2026-09-20 收口时删除）：
 * `10001`（并入 `401`）、`10002`（并入 `403`）、`10004`（语义并入 `10003`）。
 */
export const ErrorCode = {
  // ── 协议码：code == httpStatus（不参与 5 位分段）─────────────────────────
  /** 未认证：没有令牌、令牌非法或过期。**401 只有这一种含义** */
  UNAUTHENTICATED: 401,
  /** 已认证但缺少权限码 */
  ACCESS_DENIED: 403,
  /** **路径**没有对应端点 */
  ENDPOINT_NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  MEDIA_TYPE_NOT_SUPPORTED: 415,
  /** 未预期的服务端故障 */
  SYSTEM_ERROR: 500,

  // ── 10xxx identity-access（业务码，HTTP 一律 400）───────────────────────
  /** 登录失败：账号不存在、口令错、账号被禁用**合并成一个码**（防手机号枚举） */
  AUTHENTICATION_FAILED: 10_003,
  /** 令牌有效，但进不了目标租户（无有效员工关系 / 租户不可用，刻意不区分） */
  TENANT_ACCESS_DENIED: 10_005,
  PHONE_ALREADY_REGISTERED: 10_006,
  /** 刷新令牌非法、已过期或已吊销（已登出 / 已被轮换）——**去跳登录，续令牌没用** */
  INVALID_REFRESH_TOKEN: 10_007,
  VERIFICATION_CODE_INVALID: 10_008,
  VERIFICATION_CHANNEL_UNAVAILABLE: 10_009,
  ACCOUNT_NOT_FOUND: 10_010,
  ROLE_NOT_FOUND: 10_011,
  ROLE_CODE_ALREADY_EXISTS: 10_012,
  OPERATION_NOT_PERMITTED: 10_013,
  /** 角色绑定的权限码不在资源目录内 */
  PERMISSION_CODE_UNKNOWN: 10_014,
  /** 该权限码属于平台层，租户角色不能绑定 */
  PERMISSION_TIER_MISMATCH: 10_015,
  /** 权限资源不存在（按树节点标识查找活动行失败） */
  PERMISSION_RESOURCE_NOT_FOUND: 10_016,
  /** 权限资源节点标识已存在（**含已退役行**——软删过的 code 不能复用） */
  PERMISSION_RESOURCE_CODE_ALREADY_EXISTS: 10_017,
  /** 代码目录资源（`source=CODE`）不允许后台修改或删除 */
  PROTECTED_PERMISSION_RESOURCE: 10_018,
  /** 权限资源存在子节点，不能直接删除 */
  PERMISSION_RESOURCE_HAS_CHILDREN: 10_019,
  /**
   * 角色模板不存在（角色模板 / 引用态与定制态，2026-10-03 S2）
   *
   * 与 `ROLE_NOT_FOUND`（`10011`）**刻意分开**：角色不存在是"用户选错了对象"，
   * 模板不存在是**平台侧数据 / 登记出了问题**（模板被误删、启动登记失败、库还没建），
   * 用户无从修复，要看服务端日志——合并成一个码会把"模板登记失败"伪装成"角色配置错误"。
   */
  ROLE_TEMPLATE_NOT_FOUND: 10_020,

  // ── 20xxx org-structure ────────────────────────────────────────────────
  ORG_NODE_NOT_FOUND: 20_001,
  CLAZZ_NOT_FOUND: 20_002,
  // 20_003 `CALENDAR_OVERRIDE_CONFLICT` 已随旧版日历下线退役，按「只追加、不重排、不复用」规则永久留空。
  /** 班级 V3：学期不存在 */
  ACADEMIC_TERM_NOT_FOUND: 20_004,
  // 20_005 `CLAZZ_GROUP_NOT_FOUND` / 20_006 `CLAZZ_PERIOD_NOT_FOUND` 已于 2026-10-05 清理：
  // 两者随 v3「班级组 / 班级周期」聚合一起被后端**删除**（`ErrorCode.kt` 里零命中），
  // 对应端点 `/api/org/clazz-groups`、`/api/org/clazz-periods` 也已下线 ⇒ 前端引用全是
  // 不可达代码（枚举项、文案、4 条断言一并删掉）。后端 `ddd-modeling-v4/clazz/api.md` 写明
  // 这两个码"本模块**不得**再引用"，`README.md` 写明"**不要加回来**"。
  // 按「只追加、不重排、不复用」的规则，**`20_005` / `20_006` 永久留空、不得复用**。
  /** 建校区缺少学段，或对非校区节点传了 stage。 */
  CAMPUS_STAGE_REQUIRED: 20_010,
  /**
   * 班级年级不在该校区学段的年级域内（学校类校区），或对培训机构校区建升级制班级。
   *
   * ⚠️ **码名以 `ErrorCode` 枚举为准**：后端真名是 `CLAZZ_GRADE_LEVEL_OUT_OF_DOMAIN`，
   * 而 `kmp3/docs/API.md` §4.3 曾错写成 `GRADE_NOT_IN_CAMPUS_STAGE`（2026-10-05 已订正）。
   * 该码要**定位到表单的年级 / 类型字段**，不是泛化的"参数不合法"（`90001`）。
   */
  CLAZZ_GRADE_LEVEL_OUT_OF_DOMAIN: 20_011,

  // ── 30xxx staffing ─────────────────────────────────────────────────────
  EMPLOYEE_NOT_FOUND: 30_001,
  EMPLOYEE_LINK_NOT_FOUND: 30_002,
  ACCOUNT_ALREADY_LINKED: 30_003,
  EMPLOYEE_ALREADY_LINKED: 30_004,
  EMPLOYEE_UNIT_INVALID: 30_005,
  EMPLOYEE_SUB_NODE_INVALID: 30_006,
  ROLE_CODE_NOT_FOUND: 30_007,
  /**
   * 账号不存在（**显式传 `accountId`** 的关联运维路径）。
   *
   * 与身份段的 `ACCOUNT_NOT_FOUND`（`10010`）**刻意分开**：那个是"账号自助操作时找不到自己"，
   * 这个回答的是"员工要绑的那个账号不存在"。前端界面只走"按手机号查/建"的主流程，不会看到它。
   */
  EMPLOYEE_ACCOUNT_NOT_FOUND: 30_008,
  /** 该手机号在本租户已被**其他员工**使用（员工手机号租户内唯一）。 */
  EMPLOYEE_PHONE_TAKEN: 30_009,
  /**
   * 建档已超过 1 小时且员工未注销，不能彻底删除。
   *
   * 基准是**建档落库时刻**（不是可填的 `onboardedAt`）⇒ 前端**不自己算时间**，
   * 一律读详情里的 `canPurgeDirectly`。
   */
  EMPLOYEE_DELETE_WINDOW_EXPIRED: 30_010,
  /** 同班级同类型**至多一条开放任教段**：该员工在此班级的同类段尚未结束。 */
  TEACHING_ASSIGNMENT_CONFLICT: 30_011,
  /** 该员工在此班级**没有开放的同类型任教段**（无从解除）。 */
  TEACHING_ASSIGNMENT_NOT_FOUND: 30_012,
  /**
   * 内置**派生**角色不能手工授予。
   *
   * 班主任 / 普通老师 / 生活老师三类角色由"加入班级"（任教关系）派生；
   * `/roles/grant` 传它们会被拒——这条守卫保护的是"任教关系是唯一事实来源"。
   */
  ROLE_NOT_ASSIGNABLE: 30_013,
  // 30_014 `ACCOUNT_PROVISION_FAILED` 已于 2026-10-05 由后端按**死码**清理（声明了但全仓无
  // 抛出点，见 `kmp3/docs/API.md` §六）：前端同步删除引用，30xxx 区间收口为 `30001`~`30013`。
  // 按后端「只追加、不重排、不复用」的规则，**`30_014` 永久留空、不得复用**
  // （旧客户端会把它当成旧语义"账号开通失败"）。

  // ── 40xxx platform-tenant ──────────────────────────────────────────────
  ONBOARDING_CASE_NOT_FOUND: 40_001,
  TENANT_NOT_FOUND: 40_002,

  // ── 50xxx enrollment（学生档案、班级归属）───────────────────────────────
  // 依据：`kmp3/bounded-contexts/_contracts/.../response/ErrorCode.kt` 的 `50xxx` 段，
  // 端点 47~56 已于 2026-10-11 全部交付（`kmp3/docs/API.md` §3.10 的 S1~S5c 标记）。
  /** 学生不存在 */
  STUDENT_NOT_FOUND: 50_001,
  /** 班级归属不存在（`membershipId` 与请求体里的 `studentId` + `fromClazzId` 不指向同一条归属） */
  CLAZZ_MEMBERSHIP_NOT_FOUND: 50_002,
  /** 该学生在重叠时段已有未结束的主班（`PRIMARY`）归属；`AUXILIARY` 不受此限 */
  PRIMARY_MEMBERSHIP_CONFLICT: 50_003,
  /**
   * 班级归属已结束，不能再操作。
   *
   * ⚠️ 端点 `51` / `52` 是**终态写**：**重放同一个 `commandId` 也回这个码**，
   * 不会返回首次回执（与 `48` / `49` / `50` / `56` 的幂等重放语义刻意不同）。
   */
  MEMBERSHIP_ALREADY_CLOSED: 50_004,
  /**
   * 家长联系人不存在（`contactId` 拼错、或**已被删除**）。
   *
   * ⚠️ 后端**刻意不分开报**"从未存在"与"已删除"（两者对用户是同一件事：这条联系人没了）；
   * 端点 `60` 是**终态写**：重放同一个 `commandId` 也回这个码，不会返回首次回执。
   */
  GUARDIAN_CONTACT_NOT_FOUND: 50_005,

  // ── 60xxx attendance（学生考勤 D2 日认定写）─────────────────────────────
  // 依据：`kmp3/bounded-contexts/_contracts/.../response/ErrorCode.kt` 的 `60xxx` 段。
  // ⚠️ 该段**没有 `60_006`**：日事实与版本冲突分别由 `60_004` / `90_009` 表达。
  /** 主班调班前考勤未完成（转班前置校验） */
  ATTENDANCE_TRANSFER_INCOMPLETE: 60_001,
  /** 该日期或主班范围不可执行此操作（非应考勤日、未来日期、动作与日期不符） */
  ATTENDANCE_DAY_NOT_ELIGIBLE: 60_002,
  /** 学生月份已归档锁定 */
  ATTENDANCE_MONTH_LOCKED: 60_003,
  /**
   * 日考勤事实冲突。`data.reasonCode` 细分为 `ON_LEAVE` / `ALREADY_PRESENT` / `NO_PRESENT`；
   * 三种都表示"服务端的日事实已变化"，刷新名册后重新操作才可能成功。
   */
  ATTENDANCE_FACT_CONFLICT: 60_004,
  /** 考勤对象不存在 */
  ATTENDANCE_OBJECT_NOT_FOUND: 60_009,
  /** 同一命令 ID 对应不同业务输入 */
  ATTENDANCE_COMMAND_INPUT_CONFLICT: 60_010,
  /** 考勤依据暂不可用（`503`）：保持原 `commandId` 重试，`retryable=true` */
  ATTENDANCE_SOURCE_UNAVAILABLE: 60_011,

  // ── 80xxx dictionary（数据字典与国际化）──────────────────────────────────
  DICT_TYPE_NOT_FOUND: 80_001,
  DICT_TYPE_ALREADY_EXISTS: 80_002,
  DICT_ITEM_NOT_FOUND: 80_003,
  DICT_ITEM_ALREADY_EXISTS: 80_004,
  SYSTEM_DICT_READ_ONLY_STRUCTURE: 80_005,
  DICT_LOCALE_INVALID: 80_006,
  DICT_CUSTOM_ITEM_NOT_ALLOWED: 80_007,

  // ── 90xxx 平台与系统 ───────────────────────────────────────────────────
  PARAM_INVALID: 90_001,
  REQUEST_BODY_UNREADABLE: 90_002,
  ILLEGAL_ARGUMENT: 90_003,
  /** 租户级端点没带 `X-Tenant-Id` */
  TENANT_CONTEXT_MISSING: 90_007,
  INVARIANT_VIOLATED: 90_008,
  OPTIMISTIC_LOCK_CONFLICT: 90_009,
  /**
   * 写命令仍在处理中：同一 `commandId` 的首次命令尚未完成时重复提交。
   * 前端必须**保留原 `commandId`** 重试，换新 id 会重复落库。
   */
  COMMAND_IDEMPOTENCY_CONFLICT: 90_011,
  /** 班级 V3：接口或查询分支对应的能力尚未开放（如 AUDIT） */
  CAPABILITY_NOT_OPEN: 90_010,
} as const;

/**
 * 错误码 → 用户可读文案
 *
 * 只对**需要给出比后端 msg 更明确动作指引**的码写文案；其余一律回落到后端 msg。
 */
const ERROR_CODE_MESSAGES: Record<number, string> = {
  [ErrorCode.ACCESS_DENIED]: '无权限：当前员工没有执行该操作所需的权限码',
  [ErrorCode.AUTHENTICATION_FAILED]: '手机号或口令不正确，或账号已被禁用',
  [ErrorCode.ENDPOINT_NOT_FOUND]: '接口不存在：请检查路径与方法',
  [ErrorCode.INVALID_REFRESH_TOKEN]: '登录状态已失效，请重新登录',
  [ErrorCode.MEDIA_TYPE_NOT_SUPPORTED]: '请求内容类型不被支持',
  [ErrorCode.METHOD_NOT_ALLOWED]: '请求方法不被支持',
  [ErrorCode.OPERATION_NOT_PERMITTED]: '该操作不被允许',
  [ErrorCode.PERMISSION_CODE_UNKNOWN]: '权限码不在资源目录内，请重新选择',
  [ErrorCode.PERMISSION_TIER_MISMATCH]: '平台层权限码不能授予租户角色',
  [ErrorCode.PERMISSION_RESOURCE_NOT_FOUND]: '权限资源不存在或已被删除',
  [ErrorCode.PERMISSION_RESOURCE_CODE_ALREADY_EXISTS]:
    '资源标识已存在（含已删除的历史节点），请换一个',
  [ErrorCode.PROTECTED_PERMISSION_RESOURCE]:
    '该资源由后端代码目录登记，不允许修改或删除',
  [ErrorCode.PERMISSION_RESOURCE_HAS_CHILDREN]:
    '该资源下还有子节点，请先删除子节点',
  [ErrorCode.ROLE_NOT_FOUND]: '角色不存在或已被删除',
  [ErrorCode.ROLE_CODE_ALREADY_EXISTS]: '本租户已有同 code 的角色（来源不同）',
  [ErrorCode.ROLE_TEMPLATE_NOT_FOUND]:
    '角色模板不存在：模板可能已被删除或登记失败，请联系平台侧排查',
  [ErrorCode.PHONE_ALREADY_REGISTERED]: '该手机号已注册',
  [ErrorCode.SYSTEM_ERROR]: '服务器内部错误：请稍后重试或联系管理员',
  // ── 30xxx staffing（员工管理页消费；文案集中在本文件，页面里不散写 if (code === …)）──
  [ErrorCode.EMPLOYEE_UNIT_INVALID]:
    '所属单位不合法：必须是本租户的总部或校区，请重新选择',
  [ErrorCode.EMPLOYEE_SUB_NODE_INVALID]:
    '下属部门 / 任教班级不合法：部门必须属于该员工所属单位；任教班级必须存在且未结班',
  [ErrorCode.ROLE_CODE_NOT_FOUND]:
    '角色 code 不存在：角色目录可能已变化，请刷新后重新选择',
  [ErrorCode.EMPLOYEE_ACCOUNT_NOT_FOUND]:
    '账号不存在：本页只走「按员工手机号查 / 建账号」的主流程，不该出现这个错误',
  [ErrorCode.EMPLOYEE_PHONE_TAKEN]:
    '该手机号在本租户已被其他员工使用：员工手机号租户内唯一，请换一个号码',
  [ErrorCode.EMPLOYEE_DELETE_WINDOW_EXPIRED]:
    '建档已超过 1 小时，须先注销才能彻底删除（注销后状态仍可查询）',
  [ErrorCode.TEACHING_ASSIGNMENT_CONFLICT]:
    '该员工在此班级的同类任教段尚未结束：请先解除，或改选其它任教类型',
  [ErrorCode.TEACHING_ASSIGNMENT_NOT_FOUND]:
    '该员工在此班级没有生效中的同类任教段：详情可能已过期，请刷新后重试',
  [ErrorCode.ROLE_NOT_ASSIGNABLE]:
    '教师角色（班主任 / 普通老师 / 生活老师）由任教关系派生，不能手工授予：请改用「分配任教」',
  [ErrorCode.ACADEMIC_TERM_NOT_FOUND]: '学期不存在或已被删除',
  [ErrorCode.ORG_NODE_NOT_FOUND]: '组织节点不存在或已被删除',
  [ErrorCode.CAMPUS_STAGE_REQUIRED]: '校区学段未设置或当前节点不是校区',
  [ErrorCode.CLAZZ_GRADE_LEVEL_OUT_OF_DOMAIN]:
    '该年级不属于本校区的学段：请按该校区学段重新选择年级（培训机构校区不得建升级制班级）',
  [ErrorCode.OPTIMISTIC_LOCK_CONFLICT]:
    '数据已被其他请求修改，请刷新最新版本后再保存',
  [ErrorCode.COMMAND_IDEMPOTENCY_CONFLICT]:
    '上一次提交仍在处理中，请稍后重试（重试时不要更换 commandId）',
  [ErrorCode.CAPABILITY_NOT_OPEN]: '待后端开放：该能力尚未开放，请稍后再试',
  [ErrorCode.TENANT_ACCESS_DENIED]:
    '无法进入该租户：账号在本租户没有有效员工关系，或租户不可用',
  [ErrorCode.TENANT_CONTEXT_MISSING]:
    '缺少租户上下文：租户级请求必须带 X-Tenant-Id 请求头',
  [ErrorCode.UNAUTHENTICATED]: '登录状态已过期，请重新登录',
  [ErrorCode.VERIFICATION_CHANNEL_UNAVAILABLE]:
    '验证码通道未配置，请联系管理员',
  [ErrorCode.VERIFICATION_CODE_INVALID]: '验证码不正确或已过期',
  // ── 50xxx enrollment（学生档案与班级归属页消费）──
  // 四条文案与 `kmp3` 的 `ErrorCode.kt` 逐字一致：这四个码给出的动作指引已经足够明确
  // （该刷新取数 / 该重新选班 / 该换学生），不需要前端另写更"友好"的说法。
  [ErrorCode.STUDENT_NOT_FOUND]: '学生不存在',
  [ErrorCode.CLAZZ_MEMBERSHIP_NOT_FOUND]: '班级归属不存在',
  [ErrorCode.PRIMARY_MEMBERSHIP_CONFLICT]:
    '该学生在重叠时段已有未结束的主班归属',
  [ErrorCode.MEMBERSHIP_ALREADY_CLOSED]: '班级归属已结束，不能再操作',
  [ErrorCode.GUARDIAN_CONTACT_NOT_FOUND]: '家长联系人不存在或已被删除',
  // ── 60xxx attendance（日考勤写与批量结果消费）──
  // 60004 后端 msg 只说"事实冲突"，这里补动作指引：刷新名册后重开表单；
  // 60011 后端已说"请重试"，这里补"不要改内容"以提示 commandId 会被复用。
  [ErrorCode.ATTENDANCE_FACT_CONFLICT]:
    '考勤状态已被其他操作改变，请刷新名册后重新操作',
  [ErrorCode.ATTENDANCE_SOURCE_UNAVAILABLE]:
    '考勤依据暂不可用，请保持原提交内容重试（不要更换 commandId）',
  [ErrorCode.ATTENDANCE_DAY_NOT_ELIGIBLE]:
    '该日期或该班当前不允许此操作：请核对日期类型与是否未来日期',
  [ErrorCode.ATTENDANCE_MONTH_LOCKED]: '该学生当月已归档锁定，暂不能修改考勤',
  [ErrorCode.ATTENDANCE_OBJECT_NOT_FOUND]:
    '考勤对象不存在：数据可能已被移除，请刷新后重新选择',
  [ErrorCode.ATTENDANCE_COMMAND_INPUT_CONFLICT]:
    '同一提交标识对应了不同内容，请刷新名册后重新操作',
  // ── 80xxx dictionary ──
  [ErrorCode.DICT_TYPE_NOT_FOUND]: '字典类型不存在',
  [ErrorCode.DICT_TYPE_ALREADY_EXISTS]: '字典编码已存在，请换一个编码',
  [ErrorCode.DICT_ITEM_NOT_FOUND]: '字典项不存在',
  [ErrorCode.DICT_ITEM_ALREADY_EXISTS]: '该字典项编码已存在',
  [ErrorCode.SYSTEM_DICT_READ_ONLY_STRUCTURE]:
    '系统字典不允许新增/删除字典项或停用系统枚举码',
  [ErrorCode.DICT_LOCALE_INVALID]:
    '语言标识格式不合法（请使用如 zh-CN / en-US / ja-JP）',
  [ErrorCode.DICT_CUSTOM_ITEM_NOT_ALLOWED]: '仅业务字典允许租户新增独有项',
};

function resolveCurrentLocale(locale?: string): string {
  return locale || preferences?.app?.locale || 'zh-CN';
}

function isChineseLocale(locale: string): boolean {
  return locale.toLowerCase().startsWith('zh');
}

function defaultFallbackMessage(locale: string): string {
  const normalized = locale.toLowerCase();
  if (normalized.startsWith('ko')) {
    return '요청에 실패했습니다. 잠시 후 다시 시도해 주세요';
  }
  if (normalized.startsWith('en')) {
    return 'Request failed, please try again later';
  }
  return '请求失败，请稍后重试';
}

/**
 * 取无统一响应体时的网络/网关错误提示（按当前语言返回）
 */
export function resolveNetworkErrorMessage(
  status?: number,
  locale?: string,
): string {
  const effectiveLocale = resolveCurrentLocale(locale).toLowerCase();
  if (effectiveLocale.startsWith('ko')) {
    return status
      ? `요청 실패 (HTTP ${status})`
      : '네트워크 오류가 발생했습니다. 연결을 확인한 후 다시 시도해 주세요';
  }
  if (effectiveLocale.startsWith('en')) {
    return status
      ? `Request failed (HTTP ${status})`
      : 'Network error, please check your connection and try again';
  }
  return status ? `请求失败（HTTP ${status}）` : '网络异常，请检查网络后重试';
}

/**
 * 取错误提示文案：
 * - 中文环境下优先使用前端动作指引映射，其次用后端 msg，最后用兜底文案；
 * - 非中文环境下优先使用后端按 `Accept-Language` 返回的多语言 msg，避免被前端中文映射覆盖。
 *
 * @param code 业务错误码（可能取不到，例如网关层直接断开）
 * @param msg 后端返回的 msg
 * @param fallback 兜底文案
 * @param locale 可选语言覆盖（默认读取当前应用语言 `preferences.app.locale`）
 */
export function resolveErrorMessage(
  code?: number,
  msg?: string,
  fallback?: string,
  locale?: string,
): string {
  const effectiveLocale = resolveCurrentLocale(locale);
  const trimmedMsg = msg?.trim();
  const resolvedFallback = fallback ?? defaultFallbackMessage(effectiveLocale);

  if (!isChineseLocale(effectiveLocale)) {
    return trimmedMsg || resolvedFallback;
  }

  if (typeof code === 'number' && ERROR_CODE_MESSAGES[code]) {
    return ERROR_CODE_MESSAGES[code] as string;
  }
  return trimmedMsg || resolvedFallback;
}

/**
 * 该错误码是否表示"访问凭据本身不可用"，即**值得去续令牌**
 *
 * 只有 `401` 才是。口径见本文件顶部：口令错、刷新令牌失效、进不了租户都是 `400` 业务码。
 * 这里额外把 `10003`/`10007` 排除掉，是为了在**后端版本较旧**（曾把这两件事也答成 401）
 * 时仍然不会去续令牌——续了只会二次失败，还会把用户踢出登录页。
 */
export function isRefreshableAuthError(code?: number): boolean {
  if (code === undefined) {
    // 取不到 code（网关断开、非本后端响应）：沿用旧行为，尝试续期
    return true;
  }
  if (
    code === ErrorCode.AUTHENTICATION_FAILED ||
    code === ErrorCode.INVALID_REFRESH_TOKEN
  ) {
    return false;
  }
  return code === ErrorCode.UNAUTHENTICATED;
}

/** 从任意错误对象里取出统一返回体（可能取不到：网络错误、非本后端响应） */
export function pickApiResponse(error: any): ApiResponse | undefined {
  const body = error?.response?.data;
  if (body && typeof body === 'object' && 'code' in body) {
    return body as ApiResponse;
  }
  return undefined;
}
