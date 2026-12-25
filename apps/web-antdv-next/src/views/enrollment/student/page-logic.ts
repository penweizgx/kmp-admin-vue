import type {
  MembershipType,
  RegisterGuardianContactForm,
  RegisterStudentForm,
  ReviseStudentForm,
  StudentClazzHistoryItem,
  StudentStatus,
  StudentStudyTimelineItem,
  StudentView,
} from '#/api/enrollment-utils';

/**
 * 学生档案页的纯逻辑（可单测、无 Vue、无请求）。
 *
 * 放在这里的理由：**校验口径必须能被用例钉住**，而这些口径又必须与后端一致——
 * 页面里的 `form rules` 只是提示，真正的失败来自后端 `400 + 90001`。
 * 本地先拦一道是为了少发一次注定失败的请求，**不是**为了替后端做判定
 * （后端仍是唯一裁决者：姓名非空、`birthDate <= 业务今天`、`(name,birthDate)` 命中
 * 既有 LEFT 学籍只提示不拒绝，等等）。
 *
 * ⚠️ 本文件不得 `import '#/...'` 运行时依赖（根 vitest 配置没有 `#/` 别名），
 * 只用 `import type`（类型在编译期擦除）。
 */

/** 本地校验失败的原因码；由页面映射成 i18n 文案（本层不产出人话，便于用例断言）。 */
export type EnrollmentFormIssue =
  | 'birthDate.future'
  | 'gender.tooLong'
  | 'guardian.nameTooLong'
  | 'guardian.phoneDuplicate'
  | 'guardian.phoneInvalid'
  | 'guardian.phoneRequired'
  | 'guardian.relationTooLong'
  | 'guardians.required'
  | 'guardians.tooMany'
  | 'name.required'
  | 'name.tooLong'
  | 'revise.noChange'
  | 'revise.reasonRequired'
  | 'transfer.sameClazz';

export const STUDENT_NAME_MAX_LENGTH = 50;
export const STUDENT_GENDER_MAX_LENGTH = 32;

/**
 * 建档联系人的本地常量（与后端 / `#/api/enrollment-utils` 对齐）：
 * `MAX_REGISTER_GUARDIANS` = 5、`GuardianContact.MAX_NAME_LENGTH` = 50、`MAX_RELATION_LENGTH` = 16。
 *
 * ⚠️ **为什么这里复述一遍而不是 `import` 常量**：本文件在根 vitest（无 `#/` 别名）里被直接加载，
 * 只能 `import type`。因此 `api/enrollment-utils.ts` 的 `REGISTER_GUARDIANS_MAX` /
 * `GUARDIAN_NAME_MAX_LENGTH` / `GUARDIAN_RELATION_MAX_LENGTH` 与这三个值**必须同步改**。
 */
export const REGISTER_GUARDIANS_MAX = 5;
export const GUARDIAN_NAME_MAX_LENGTH = 50;
export const GUARDIAN_RELATION_MAX_LENGTH = 16;

/**
 * 手机号正则（**严格 11 位**）。
 *
 * 与 `api/enrollment-utils.ts` 的 `isMobilePhone` 逐字相同——同理不能运行期 `import`，
 * 所以是第二份。宽一格就会在真机上必现 `400 + 90001`（后端不做归一化：`+86` / 空格 /
 * 短横线 / 固话一律拒），窄一格则会拦住合法号码。
 */
const MOBILE_PHONE_PATTERN = /^1[3-9]\d{9}$/;

/**
 * 关键字长度上限，与后端 `StudentListKeyword.MAX_LENGTH`（= `Student.MAX_NAME_LENGTH`）对齐。
 *
 * 后端**不截断**：`trim` 后超长直接 `400 + 90001`（截断等于静默把用户搜的 60 字变成前 50 字）。
 * 所以输入框必须带 `maxlength`，否则用户只能撞一次 400 才知道写不下。
 */
export const STUDENT_KEYWORD_MAX_LENGTH = 50;

/** 年级覆盖长度上限，与后端 `ClazzMembership.MAX_GRADE_OVERRIDE_LENGTH`（列宽 `VARCHAR(32)`）对齐。 */
export const GRADE_OVERRIDE_MAX_LENGTH = 32;

/** 姓名的本地校验（trim 后非空 + 长度）。 */
export function validateStudentName(
  name: null | string | undefined,
): EnrollmentFormIssue[] {
  const trimmed = (name ?? '').trim();
  if (trimmed.length === 0) return ['name.required'];
  if (trimmed.length > STUDENT_NAME_MAX_LENGTH) return ['name.tooLong'];
  return [];
}

/** 性别的本地校验（**空串是合法的**：它表示"不填"，不是"置空"）。 */
export function validateStudentGender(
  gender: null | string | undefined,
): EnrollmentFormIssue[] {
  const trimmed = (gender ?? '').trim();
  if (trimmed.length > STUDENT_GENDER_MAX_LENGTH) return ['gender.tooLong'];
  return [];
}

/**
 * 出生日期的本地校验：不得晚于"业务今天"。
 *
 * `today` 由页面传入（页面用**浏览器本地日期**，与后端 `BusinessClock.today()` 的时区应当一致；
 * 若不一致，后端仍会拒——本地这道只是提前提示）。
 * 比较按 `YYYY-MM-DD` 字符串做字典序，与后端 `LocalDate` 比较等价（同为 ISO 定长格式）。
 */
export function validateStudentBirthDate(
  birthDate: null | string | undefined,
  today: string,
): EnrollmentFormIssue[] {
  const trimmed = (birthDate ?? '').trim();
  if (trimmed.length === 0) return [];
  return trimmed > today ? ['birthDate.future'] : [];
}

/**
 * 建档时家长联系人的本地校验（增量二：**至少 1 条**，见 `GUARDIAN-PLAN.md` §16.1 R11~R13）。
 *
 * 口径与后端同构，但**只拦"注定失败"的输入**：条数（≥1、≤5）、每条电话必填 + 格式、
 * 请求内不重复（按 trim 后的号码判同，与后端一致）、姓名 / 关系长度。
 * 跨学生复用同一个号码**合法**（多胞胎 / 兄弟姐妹）——这里只做**请求内**去重。
 *
 * 姓名的空白与清空语义由后端聚合决定（`GuardianContact.create` 会 trim），
 * 本函数不替它判"空姓名是不是没填"。
 */
export function validateRegisterGuardianContacts(
  guardians: RegisterGuardianContactForm[] | undefined,
): EnrollmentFormIssue[] {
  const rows = guardians ?? [];
  if (rows.length === 0) return ['guardians.required'];

  const issues: EnrollmentFormIssue[] = [];
  if (rows.length > REGISTER_GUARDIANS_MAX) issues.push('guardians.tooMany');

  const seen = new Set<string>();
  for (const row of rows) {
    const phone = (row.phone ?? '').trim();
    if (phone.length === 0) {
      issues.push('guardian.phoneRequired');
    } else if (!MOBILE_PHONE_PATTERN.test(phone)) {
      issues.push('guardian.phoneInvalid');
    } else if (seen.has(phone)) {
      issues.push('guardian.phoneDuplicate');
    } else {
      seen.add(phone);
    }
    if ((row.name ?? '').trim().length > GUARDIAN_NAME_MAX_LENGTH) {
      issues.push('guardian.nameTooLong');
    }
    if ((row.relation ?? '').trim().length > GUARDIAN_RELATION_MAX_LENGTH) {
      issues.push('guardian.relationTooLong');
    }
  }
  return issues;
}

/**
 * 学生档案字段的本地校验（姓名 / 性别 / 出生日期）。
 *
 * 与建档共用，但**不含家长联系人**：详情页的「更正档案」复用的是同一套字段口径，
 * 而更正命令（EC7）根本不接受联系人（联系人走端点 58/59/60 单独维护）。
 */
export function validateStudentProfile(
  form: {
    birthDate?: null | string;
    gender?: null | string;
    name: string;
  },
  today: string,
): EnrollmentFormIssue[] {
  return [
    ...validateStudentName(form.name),
    ...validateStudentGender(form.gender),
    ...validateStudentBirthDate(form.birthDate, today),
  ];
}

/** 建档表单的本地校验（把各类问题拼成一个列表，页面一次展示最早的那条）。 */
export function validateRegisterForm(
  form: RegisterStudentForm,
  today: string,
): EnrollmentFormIssue[] {
  return [
    ...validateStudentProfile(form, today),
    ...validateRegisterGuardianContacts(form.guardians),
  ];
}

/**
 * 学生列表的筛选条件 → 查询参数。
 *
 * `keyword` trim 后为空 ⇒ **不带该参数**（而不是带空串）：后端对空 `keyword` 的行为是
 * "按空关键字模糊匹配"，只会白扫一遍；`status` 也只在校验过的两态下才带上，
 * 避免把 `''`（"全部"）当成一个状态发出去。
 *
 * 🔴 `ALL` 不等于"全部"：端点 47 **没有**"状态不限"的写法——`status` 未传时，
 * 服务端的缺省在"列表检索"下是 `ACTIVE`（只有传了 `studentId` 才变成不限，见
 * `StudentListFilter.of`）。因此**列表页不得提供「全部」选项**，那会是一个筛不出
 * `LEFT` 的假选项；这里保留 `ALL` 分支只是为了把误传消化成"不带参数"。
 */
export function studentListQuery(filter: {
  clazzId?: null | string;
  keyword?: null | string;
  page?: number;
  size?: number;
  status?: 'ALL' | null | StudentStatus;
}): {
  clazzId?: string;
  keyword?: string;
  page?: number;
  size?: number;
  status?: StudentStatus;
} {
  const clazzId = (filter.clazzId ?? '').trim();
  const keyword = (filter.keyword ?? '').trim();
  const status =
    filter.status && filter.status !== 'ALL' ? filter.status : undefined;
  return {
    ...(clazzId.length > 0 ? { clazzId } : {}),
    ...(keyword.length > 0 ? { keyword } : {}),
    ...(filter.page === undefined ? {} : { page: filter.page }),
    ...(filter.size === undefined ? {} : { size: filter.size }),
    ...(status === undefined ? {} : { status }),
  };
}

/**
 * 学生列表行的"主班"列文案。
 *
 * RM7 的 `primaryClazzDisplayName` 是**服务端派生**的展示名（带年级前缀）；服务端明确
 * "同一时点命中多条主班 ⇒ 返回 null 并告警，不得任取一条"。因此这里**不做任何兜底猜测**：
 * 拿不到就给 `undefined`（页面显示 `—`），有 `primaryClazzId` 才允许跳转。
 */
export function primaryClazzCell(row: StudentView): {
  clazzId?: string;
  text?: string;
} {
  return {
    ...(row.primaryClazzId === null ? {} : { clazzId: row.primaryClazzId }),
    ...(row.primaryClazzDisplayName === null
      ? {}
      : { text: row.primaryClazzDisplayName }),
  };
}

/**
 * 建档成功后是否要提示"发现同名同生日的已离校记录"。
 *
 * 后端 `duplicateLeftHint` 是**提示不是拒绝**（EC1 明确不以姓名判重）。页面的义务是：
 * 把提示显示出来、并给出"去看那条记录"的入口，**不要**自作主张复用或阻止建档。
 */
export function duplicateLeftHintText(
  hint: null | {
    birthDate: null | string;
    name: string;
    studentId: string;
  },
): string | undefined {
  if (!hint) return undefined;
  return hint.birthDate
    ? `${hint.name}（${hint.birthDate}）`
    : `${hint.name}（未填出生日期）`;
}

/** 详情页档案更正表单的初始值（从当前档案拍快照）。 */
export function reviseFormFrom(row: {
  birthDate: null | string;
  gender: null | string;
  name: string;
}): ReviseStudentForm {
  return {
    birthDate: row.birthDate ?? '',
    gender: row.gender ?? '',
    name: row.name,
  };
}

/**
 * 档案更正表单 → 请求体（含"清空"标志与"无实际变化"的本地拦截）。
 *
 * 三条与后端逐字对齐的口径：
 * 1. `null` = 本次不修改；**置空**必须由 `clearGender` / `clearBirthDate` 表达（契约明写）；
 * 2. 至少一项实际变化，否则后端 `400 + 90001` ⇒ 本地先算出来并禁用保存；
 * 3. 只发**确实变化**的字段，不把"原值"回传一遍（回传原值不算变化，但会让事件里的种类更脏）。
 *
 * 返回 `null` 表示"无事可做"（无变化或 reason 为空），页面据此禁用按钮。
 */
export function buildRevisePayload(
  current: { birthDate: null | string; gender: null | string; name: string },
  form: ReviseStudentForm,
  reason: string,
): null | (ReviseStudentForm & { reason: string }) {
  const trimmedReason = reason.trim();
  if (trimmedReason.length === 0) return null;

  const nextName = (form.name ?? '').trim();
  const nextGender = (form.gender ?? '').trim();
  const nextBirthDate = (form.birthDate ?? '').trim();

  const payload: ReviseStudentForm & { reason: string } = {
    reason: trimmedReason,
  };

  if (nextName !== current.name && nextName.length > 0) {
    payload.name = nextName;
  }
  // 性别：原值非空而新值为空 ⇒ 明确"清空"；原值本来就空则什么都不用发
  if (nextGender !== (current.gender ?? '')) {
    if (nextGender.length === 0) {
      if (current.gender !== null) payload.clearGender = true;
    } else {
      payload.gender = nextGender;
    }
  }
  // 出生日期：同上口径
  if (nextBirthDate !== (current.birthDate ?? '')) {
    if (nextBirthDate.length === 0) {
      if (current.birthDate !== null) payload.clearBirthDate = true;
    } else {
      payload.birthDate = nextBirthDate;
    }
  }

  return hasReviseChange(payload) ? payload : null;
}

/** 请求体里是否存在"实际变化"（与后端"至少一项"的判据同形）。 */
export function hasReviseChange(payload: ReviseStudentForm): boolean {
  return (
    payload.clearBirthDate === true ||
    payload.clearGender === true ||
    (payload.birthDate ?? '').length > 0 ||
    (payload.gender ?? '').length > 0 ||
    (payload.name ?? '').length > 0
  );
}

/**
 * 归属行能不能"移出"（EC4）与"调班"（EC3）。
 *
 * 两条硬口径来自后端：
 * - **已闭合**（`validTo` 非空）是终态 ⇒ 一律拒绝（`400 + 50004`），页面把按钮禁用；
 * - 调班要求源关系**开放**；若同一学生同一班存在多条开放关系，后端也会拒（"先修正事实"），
 *   但这是服务端才知道的事实 ⇒ 页面不禁用，交给后端报错。
 */
export function membershipActions(membership: { validTo: null | string }): {
  canRemove: boolean;
  canTransfer: boolean;
} {
  const open = membership.validTo === null;
  return { canRemove: open, canTransfer: open };
}

/**
 * `YYYY-MM-DD` 加减天数（纯字符串日历运算，不引 dayjs，根 vitest 也能跑）。
 *
 * 按 UTC 毫秒算再取回 `ISO` 前 10 位：本地时区与夏令时都不会让日期漂一天。
 * 非 ISO 形态 ⇒ 原样返回（**不猜日期**），页面拿到非法值时选择器为空，最终由后端拒绝。
 */
export function addIsoDays(iso: string, days: number): string {
  const matched = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!matched) return iso;
  const base = Date.UTC(
    Number(matched[1]),
    Number(matched[2]) - 1,
    Number(matched[3]),
  );
  return new Date(base + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 调班生效日的**下界**：源关系生效日的次日（没有源就用今天）。
 *
 * 为什么不是"源生效日当天"：后端 EC3 先用 `source.validFrom <= effectiveFrom` 放行相等
 * （不倒签），随后把源段写成 `validTo = effectiveFrom − 1 天`，而
 * `ClazzMembership.closeForTransfer` 要求 `validTo >= validFrom`。两句话的交集是
 * **`effectiveFrom` 必须严格晚于源 `validFrom`**；选到源生效日当天必然 `400 + 90001`。
 *
 * 后端允许倒签（早于今天仍然合法），所以这里**不**再与今天取 max。
 */
export function transferEffectiveFromFloor(values: {
  fallbackToday: string;
  sourceValidFrom?: null | string;
}): string {
  return values.sourceValidFrom
    ? addIsoDays(values.sourceValidFrom, 1)
    : values.fallbackToday;
}

/**
 * 移出的结束日下界：该关系自己的生效日（允许"开当天就关"），没有源就用今天。
 *
 * `ClazzMembership.close` 的不变量是 `validTo >= validFrom`，等号合法，因此**不能**复用
 * 调班那个"+1 天"的下界。未来才生效的关系（`validFrom > 今天`）用默认的今天会被后端拒，
 * 页面提前抬到生效日能省一次必然失败的往返。
 */
export function closeValidToFloor(values: {
  fallbackToday: string;
  sourceValidFrom?: null | string;
}): string {
  return values.sourceValidFrom ?? values.fallbackToday;
}

/**
 * 离校日的下界：**全部**开放关系里最晚的那个 `validFrom`（没有开放关系就用今天）。
 *
 * 后端 EC6 在 `leftDate` 早于某条开放关系的 `validFrom` 时**拒绝整个命令**——
 * 否则 `validTo = leftDate` 会写出 `validFrom > validTo` 的非法区间。
 * 默认给今天时，只要学生有一条未来才生效的归属就必然失败，所以下界取最晚生效日。
 */
export function leaveDateFloor(values: {
  fallbackToday: string;
  openValidFroms?: (null | string | undefined)[];
}): string {
  // ISO 定长格式的字典序与日期序一致，取最大值即"最晚生效日"
  let latest: string | undefined;
  for (const value of values.openValidFroms ?? []) {
    if (value && (!latest || value > latest)) latest = value;
  }
  return latest ?? values.fallbackToday;
}

/**
 * 学生班级历史的时间轴排序与"结束日"展示。
 *
 * 后端已按 `validFrom` 升序返回；这里仍做一次防御性排序（同一天多行时按 `membershipId` 破平手），
 * 目的不是纠正服务端，而是让页面在**契约被破坏**时也不至于显示成乱序。
 * `ENDED` 只表示"截至 `asOfDate` 已结束"，**不代表已收口**（后端收口是显式运维动作）。
 */
export function sortHistory(
  items: StudentClazzHistoryItem[],
): StudentClazzHistoryItem[] {
  return [...items].toSorted((left, right) => {
    if (left.validFrom !== right.validFrom) {
      return left.validFrom < right.validFrom ? -1 : 1;
    }
    return left.membershipId.localeCompare(right.membershipId);
  });
}

/** 详情页顶部徽标用的"当前状态"：有开放关系 ⇒ 在读且已入班；否则只表示学籍状态。 */
export function membershipSummary(items: StudentClazzHistoryItem[]): {
  auxiliaryCount: number;
  openCount: number;
  primaryCount: number;
} {
  const open = items.filter((item) => item.validTo === null);
  return {
    auxiliaryCount: open.filter((item) => item.membershipType === 'AUXILIARY')
      .length,
    openCount: open.length,
    primaryCount: open.filter((item) => item.membershipType === 'PRIMARY')
      .length,
  };
}

/**
 * 默认的归属类型：学生已有开放主班时默认辅助班，否则主班。
 *
 * 依据 EC2 的不变量：同一学生同一时段**只能有一个主班**（`50003`）。
 * 默认值只影响"少点一次下拉"，服务端仍会拒重复主班。
 */
export function defaultMembershipType(
  items: Pick<StudentClazzHistoryItem, 'membershipType' | 'validTo'>[],
): MembershipType {
  const hasOpenPrimary = items.some(
    (item) => item.validTo === null && item.membershipType === 'PRIMARY',
  );
  return hasOpenPrimary ? 'AUXILIARY' : 'PRIMARY';
}

// ── 端点 62：就读轨迹的分组与展示口径（纯逻辑，无 Vue、无请求）────────────────

/** 一学年里的一个学期列（**同一学期两行 = 该生并行两个班**，如实并列，不合并）。 */
export interface StudyTimelineTermGroup {
  items: StudentStudyTimelineItem[];
  ordinalInYear: null | number;
  termFromDate: null | string;
  termId: null | string;
  termName: null | string;
  termToDate: null | string;
}

/** 一个学年桶：`year` 直接来自后端（`Int`），前端**不得自行推算学年或年级**。 */
export interface StudyTimelineYearGroup {
  terms: StudyTimelineTermGroup[];
  year: null | number;
}

/** 轨迹看板：学期轴上的学年分组 + "学期轴外"分区（`noTermCoverage`，**不得丢弃**）。 */
export interface StudyTimelineBoard {
  /** 轴外行数（分区里的行总数） */
  axisOffRowCount: number;
  offAxis: StudentStudyTimelineItem[];
  /** 轴上行数（= 各学年桶行数之和） */
  onAxisRowCount: number;
  yearGroups: StudyTimelineYearGroup[];
}

/**
 * 按 `year` 分组（与学期列表页既有「按 year 分组」约定同构：一学年两学期）。
 *
 * 三条硬口径：
 * 1. **不重排**——后端已按 `year → ordinalInYear → termId`（并列按 `validFrom →
 *    membershipId`）定好顺序，前端排序会把"同一学期并列两个班"打散；这里只做
 *    稳定分桶（`Map` 保持首次出现顺序）。
 * 2. **轴外分区**——`noTermCoverage === true` 的行（暑期 / 轴外入班）落到 `offAxis`，
 *    它的 `termId / year / campusName` 是 `null` 但 `clazzName / segmentFrom / segmentTo`
 *    必有值；契约上"落不到学年轴"的行只剩这一类，所以 `year === null` 或
 *    `termId === null` 的畸形轴上行也一并归到这里，**不静默丢行**。
 * 3. **不补轴**——学年桶只按实际出现的 `year` 建，不插空学年（后端不会返回空桶，
 *    前端凭空造一个"该校年无就读"的桶会误导）。
 */
export function groupStudyTimeline(
  items: readonly StudentStudyTimelineItem[],
): StudyTimelineBoard {
  const offAxis: StudentStudyTimelineItem[] = [];
  const yearGroups = new Map<string, StudyTimelineYearGroup>();
  const termGroups = new Map<string, StudyTimelineTermGroup>();
  let onAxisRowCount = 0;

  for (const item of items) {
    const placeable =
      !item.noTermCoverage && item.year !== null && item.termId !== null;
    if (!placeable) {
      offAxis.push(item);
      continue;
    }
    const yearKey = String(item.year);
    let yearGroup = yearGroups.get(yearKey);
    if (!yearGroup) {
      yearGroup = { terms: [], year: item.year };
      yearGroups.set(yearKey, yearGroup);
    }
    const termKey = `${yearKey}:${item.termId}`;
    let termGroup = termGroups.get(termKey);
    if (!termGroup) {
      termGroup = {
        items: [],
        ordinalInYear: item.ordinalInYear,
        termFromDate: item.termFromDate,
        termId: item.termId,
        termName: item.termName,
        termToDate: item.termToDate,
      };
      termGroups.set(termKey, termGroup);
      yearGroup.terms.push(termGroup);
    }
    termGroup.items.push(item);
    onAxisRowCount += 1;
  }

  const groups = [...yearGroups.values()];
  return {
    axisOffRowCount: offAxis.length,
    offAxis,
    onAxisRowCount,
    yearGroups: groups,
  };
}

/**
 * 年级域的越界提示文案（**只提示不报错**）。
 *
 * `graduationWarning === false` ⇒ 空串（页面据此不渲染标识）；为 `true` 时后端可能
 * 没带 `graduationWarningText`（该字段可空），此时回落到页面传入的 i18n 文案——
 * 这是**显示层**回落，不改写任何要提交回后端的东西。
 */
export function studyTimelineWarningText(
  item: Pick<
    StudentStudyTimelineItem,
    'graduationWarning' | 'graduationWarningText'
  >,
  fallback: string,
): string {
  if (!item.graduationWarning) return '';
  return item.graduationWarningText?.trim() || fallback;
}

/**
 * 年级展示文本：永远来自 `derivedGrade` / `derivedGradeLevel`（后端派生），
 * 越界时为 `null` ⇒ 空串（页面渲染成"未派生年级"，**不是 `—` 也不是 `0`**，
 * 且这个空串只用于显示，不会被送回后端）。
 */
export function studyTimelineGradeText(
  item: Pick<StudentStudyTimelineItem, 'derivedGrade' | 'derivedGradeLevel'>,
): string {
  return item.derivedGrade?.trim() || item.derivedGradeLevel?.trim() || '';
}

/**
 * 行主标题：`derivedDisplayName`（正常形如 `三年级·星光班`；越界时后端已回退成班名）。
 *
 * 畸形空值 ⇒ 回落班名再回落 `—`（仅显示层；`clazzName` 是必有值，所以实际到不了 `—`）。
 */
export function studyTimelineDisplayName(
  item: Pick<StudentStudyTimelineItem, 'clazzName' | 'derivedDisplayName'>,
): string {
  return item.derivedDisplayName.trim() || item.clazzName.trim() || '—';
}

/** 行 key：`Long` 一律按字符串比较（`membershipId` + `termId`，轴外用哨兵段）。 */
export function studyTimelineRowKey(item: StudentStudyTimelineItem): string {
  return `${item.membershipId}:${item.termId ?? 'off-axis'}:${item.segmentFrom}`;
}

/** 学期列的区间文本：轴外行两侧都是 `null` ⇒ 空串（页面据此不渲染区间）。 */
export function studyTimelineTermRange(
  term: Pick<StudyTimelineTermGroup, 'termFromDate' | 'termToDate'>,
): string {
  const from = term.termFromDate?.trim() ?? '';
  const to = term.termToDate?.trim() ?? '';
  if (!from && !to) return '';
  return `${from || '—'} ~ ${to || '—'}`;
}

/** 浏览器本地日期 → `YYYY-MM-DD`（页面表单的 `today` / 日期选择器上界）。 */
export function todayIso(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 收费校区只取两份读模型一致的有效主班。 */
export function profileMemberships(
  student: null | StudentView,
  history: StudentClazzHistoryItem[],
  ready: boolean,
) {
  const effective = ready
    ? history.filter((row) => row.effectiveStatus === 'ACTIVE')
    : [];
  const primary = effective.filter((row) => row.membershipType === 'PRIMARY');
  const auxiliary = effective.filter(
    (row) => row.membershipType === 'AUXILIARY',
  );
  const sole = primary.length === 1 ? primary[0] : undefined;
  const consistent = sole && sole.clazzId === student?.primaryClazzId;
  const inconsistent =
    ready &&
    !!student &&
    (primary.length === 1 ? !consistent : !!student.primaryClazzId);
  return {
    auxiliary,
    primary,
    inconsistent,
    campusId:
      student?.status === 'ACTIVE' && consistent ? sole.campusId : undefined,
  };
}
