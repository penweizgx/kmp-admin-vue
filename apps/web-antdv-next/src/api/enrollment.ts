/**
 * 学生档案与班级归属（enrollment）HTTP 契约：`/api/enrollment/**` 端点 47~62。
 * 口径：租户级、所有 id 为字符串（URL 编码）、仅 47/61 分页、写端点分可重放/终态/幂等三类；纯逻辑在 `./enrollment-utils`。
 * 详见 docs/frontend/contracts/enrollment.md 与 docs/frontend/design-notes.md#api-enrollment
 */
import type {
  AddGuardianContactRequest,
  AddGuardianContactResult,
  AssignStudentRequest,
  AssignStudentResult,
  ClazzRosterQuery,
  ClazzRosterView,
  ExpireDueRequest,
  ExpireDueResult,
  GuardianContactListView,
  GuardianSearchQuery,
  GuardianSearchResult,
  LeaveSchoolRequest,
  LeaveSchoolResult,
  RegisterStudentRequest,
  RegisterStudentResult,
  RemoveGuardianContactRequest,
  RemoveGuardianContactResult,
  RemoveStudentRequest,
  RemoveStudentResult,
  ReviseGuardianContactRequest,
  ReviseGuardianContactResult,
  ReviseStudentRequest,
  ReviseStudentResult,
  StudentClazzHistoryQuery,
  StudentClazzHistoryView,
  StudentListQuery,
  StudentPageResult,
  StudentPageShell,
  StudentStudyTimelineQuery,
  StudentStudyTimelineView,
  TransferStudentRequest,
  TransferStudentResult,
} from './enrollment-utils';

import type { InlineRequestErrorConfig } from '#/api/request';

import { requestClient } from '#/api/request';

import { buildQuery } from './clazz-utils';
import {
  guardianSearchQueryString,
  readClazzRosterShell,
  readGuardianContactListShell,
  readGuardianSearchShell,
  readStudentClazzHistoryShell,
  readStudentPageShell,
  readStudentStudyTimelineShell,
  studentListQueryString,
  studentStudyTimelineQueryString,
} from './enrollment-utils';

export * from './enrollment-utils';

/** 拼 `?query`；查询串为空时不留下裸 `?`。 */
function withQuery(path: string, search: string): string {
  return search ? `${path}?${search}` : path;
}

/** 端点 47：学生列表（服务端分页；这是本模块**唯一**分页端点）。 */
export async function listStudentsApi(
  query: StudentListQuery = {},
): Promise<StudentPageResult> {
  const search = studentListQueryString(query);
  const shell = await requestClient.get<StudentPageShell>(
    withQuery('/enrollment/students', search),
  );
  // 壳归一收口在纯函数里：页面永远拿到 items 数组 + total 字符串 + totalPages。
  return readStudentPageShell(shell, { page: query.page, size: query.size });
}

export async function listUnassignedStudentsApi(
  query: Pick<StudentListQuery, 'keyword' | 'page' | 'size'> = {},
): Promise<StudentPageResult> {
  const search = studentListQueryString(query);
  const shell = await requestClient.get<StudentPageShell>(
    withQuery('/enrollment/students/unassigned', search),
    { showErrorMessage: false } as InlineRequestErrorConfig,
  );
  return readStudentPageShell(shell, { page: query.page, size: query.size });
}

/** 端点 48：建档。 */
export async function registerStudentApi(
  data: RegisterStudentRequest,
): Promise<RegisterStudentResult> {
  return requestClient.post<RegisterStudentResult>(
    '/enrollment/students',
    data,
  );
}

/** 端点 49：入班（`membershipType` 由调用方显式给出）。 */
export async function assignStudentApi(
  data: AssignStudentRequest,
): Promise<AssignStudentResult> {
  return requestClient.post<AssignStudentResult>(
    '/enrollment/clazz-memberships',
    data,
  );
}

/** 端点 50：调班（`membershipId` 是**源**归属 id；请求体里没有它）。 */
export async function transferStudentApi(
  membershipId: string,
  data: TransferStudentRequest,
): Promise<TransferStudentResult> {
  return requestClient.post<TransferStudentResult>(
    `/enrollment/clazz-memberships/${encodeURIComponent(membershipId)}/transfer`,
    data,
  );
}

/** 端点 51：移出（终态写；同一 `membershipId` 重复提交一律 `50004`）。 */
export async function removeStudentApi(
  membershipId: string,
  data: RemoveStudentRequest,
): Promise<RemoveStudentResult> {
  return requestClient.post<RemoveStudentResult>(
    `/enrollment/clazz-memberships/${encodeURIComponent(membershipId)}/remove`,
    data,
  );
}

/** 端点 52：离校（终态写；返回被级联收口的归属列表）。 */
export async function leaveSchoolApi(
  studentId: string,
  data: LeaveSchoolRequest,
): Promise<LeaveSchoolResult> {
  return requestClient.post<LeaveSchoolResult>(
    `/enrollment/students/${encodeURIComponent(studentId)}/leave`,
    data,
  );
}

/** 端点 56：更正档案（已离校学生也允许更正）。 */
export async function reviseStudentApi(
  studentId: string,
  data: ReviseStudentRequest,
): Promise<ReviseStudentResult> {
  return requestClient.post<ReviseStudentResult>(
    `/enrollment/students/${encodeURIComponent(studentId)}/revise`,
    data,
  );
}

/** 端点 55：到期收口（`dryRun` 只回候选不写库）。 */
export async function expireDueMembershipsApi(
  data: ExpireDueRequest,
): Promise<ExpireDueResult> {
  return requestClient.post<ExpireDueResult>(
    '/enrollment/clazz-memberships/expire-due',
    data,
  );
}

/** 端点 53：班级名册（不分页）。只传有值的查询参数。 */
export async function getClazzRosterApi(
  clazzId: string,
  query: ClazzRosterQuery = {},
): Promise<ClazzRosterView> {
  const search = buildQuery({
    termId: query.termId,
    asOfDate: query.asOfDate,
  });
  const payload = await requestClient.get<unknown>(
    withQuery(
      `/enrollment/clazzes/${encodeURIComponent(clazzId)}/roster`,
      search,
    ),
  );
  return readClazzRosterShell(payload);
}

/** 端点 54：学生班级历史（不分页）。只传有值的查询参数。 */
export async function getStudentClazzHistoryApi(
  studentId: string,
  query: StudentClazzHistoryQuery = {},
): Promise<StudentClazzHistoryView> {
  const search = buildQuery({
    from: query.from,
    to: query.to,
    membershipType: query.membershipType,
    termId: query.termId,
    asOfDate: query.asOfDate,
  });
  const payload = await requestClient.get<unknown>(
    withQuery(
      `/enrollment/students/${encodeURIComponent(studentId)}/clazz-history`,
      search,
    ),
  );
  return readStudentClazzHistoryShell(payload);
}

// ── 端点 57~61：家长联系人 ──────────────────────────────────────────────────

/** 端点 57：一名学生的家长联系人清单（**不分页**，因此没有 `page` / `size`）。 */
export async function listGuardianContactsApi(
  studentId: string,
): Promise<GuardianContactListView> {
  const payload = await requestClient.get<unknown>(
    `/enrollment/students/${encodeURIComponent(studentId)}/guardians`,
  );
  return readGuardianContactListShell(payload);
}

/**
 * 端点 58：新增家长联系人。
 *
 * 学生不存在 ⇒ `50001`；同学生同电话已存在 ⇒ `90001`（**这个码没有单独分支**：
 * 页面的动作都是"重新取数 + 提示改号"，与其它参数问题一致）。
 */
export async function addGuardianContactApi(
  studentId: string,
  data: AddGuardianContactRequest,
): Promise<AddGuardianContactResult> {
  return requestClient.post<AddGuardianContactResult>(
    `/enrollment/students/${encodeURIComponent(studentId)}/guardians`,
    data,
  );
}

/**
 * 端点 59：更正家长联系人（**归属不可改**：要挪到另一个学生只能删掉再新增）。
 *
 * `name` / `phone` / `relation` 缺失 = 本次不修改；清空用 `clearName` / `clearRelation`，
 * **没有 `clearPhone`**。联系人不存在或已删除 ⇒ `50005`。
 */
export async function reviseGuardianContactApi(
  contactId: string,
  data: ReviseGuardianContactRequest,
): Promise<ReviseGuardianContactResult> {
  return requestClient.post<ReviseGuardianContactResult>(
    `/enrollment/guardians/${encodeURIComponent(contactId)}/revise`,
    data,
  );
}

/** 端点 60：删除家长联系人（逻辑删除、**终态写**：重复提交含同 `commandId` ⇒ `50005`）。 */
export async function removeGuardianContactApi(
  contactId: string,
  data: RemoveGuardianContactRequest,
): Promise<RemoveGuardianContactResult> {
  return requestClient.post<RemoveGuardianContactResult>(
    `/enrollment/guardians/${encodeURIComponent(contactId)}/remove`,
    data,
  );
}

/**
 * 端点 61：按联系电话反查关联的学生与家长（服务端分页，`phone` 必填精确匹配）。
 *
 * `phone` 缺失 / 非法 ⇒ `400 + 90001`（**不是**"查无结果"）：非法输入按构造不可能有命中，
 * 把输入错误答成"没有关联家长"会让用户以为号码真的没登记。
 */
export async function searchGuardiansByPhoneApi(
  query: GuardianSearchQuery,
): Promise<GuardianSearchResult> {
  const search = guardianSearchQueryString(query);
  const shell = await requestClient.get<unknown>(
    withQuery('/enrollment/guardians', search),
  );
  return readGuardianSearchShell(shell, {
    page: query.page,
    size: query.size,
  });
}

/**
 * 端点 62：学生就读轨迹（复用 `enroll:student:read`，不分页、无 `termId`，不重排后端序，轴外行保留）。
 * 错误码：学生不存在 `50001`、班级快照缺失 `20002`、参数非法 `400 + 90001`。
 * 详见 docs/frontend/design-notes.md#view-study-timeline
 */
export async function getStudentStudyTimelineApi(
  studentId: string,
  query: StudentStudyTimelineQuery = {},
): Promise<StudentStudyTimelineView> {
  const search = studentStudyTimelineQueryString(query);
  const payload = await requestClient.get<unknown>(
    withQuery(
      `/enrollment/students/${encodeURIComponent(studentId)}/study-timeline`,
      search,
    ),
  );
  // 归一收口在纯函数里：可空字段一律显式 `null`，页面拿不到 `undefined`。
  return readStudentStudyTimelineShell(payload);
}
