/** 员工 HTTP 请求及 DTO 导出；接口权威见相邻 kmp3/docs/API.md，摘要见 docs/contracts/staffing.md。 */
import type {
  AccountLinkReceipt,
  AssignEmployeeOrgRequest,
  AssignTeachingRequest,
  DeleteEmployeeRequest,
  EmployeeCommandReceipt,
  EmployeeListQuery,
  EmployeePageResult,
  EmployeePageShell,
  EmployeeRolesRequest,
  EmployeeView,
  ModifyEmployeeProfileRequest,
  OnboardEmployeeRequest,
  ReleaseTeachingRequest,
  ResignEmployeeRequest,
  RevokeEmployeeAccountLinkRequest,
  TransferEmployeeRequest,
} from './employee-utils';

import { requestClient } from '#/api/request';

import {
  employeePageQueryString,
  readEmployeePageShell,
  toEmployeePageParams,
} from './employee-utils';

export type {
  AccountLinkReceipt,
  AssignEmployeeOrgRequest,
  AssignTeachingRequest,
  DeleteEmployeeRequest,
  EmployeeCommandReceipt,
  EmployeeGender,
  EmployeeListQuery,
  EmployeeNodeRef,
  EmployeePageParams,
  EmployeePageResult,
  EmployeePageState,
  EmployeeRolesRequest,
  EmployeeSortDirection,
  EmployeeSortField,
  EmployeeSortItem,
  EmployeeStatus,
  EmployeeView,
  ModifyEmployeeProfileRequest,
  OnboardEmployeeRequest,
  ReleaseTeachingRequest,
  ResignEmployeeRequest,
  RevokeEmployeeAccountLinkRequest,
  TeachingAssignmentView,
  TeachingType,
  TransferEmployeeRequest,
} from './employee-utils';

/** 1. 员工列表（`staff:employee:list`）—— **服务端分页 + 排序**。 */
export async function listEmployeesApi(
  query: EmployeeListQuery = {},
): Promise<EmployeePageResult> {
  const params = toEmployeePageParams(query);
  const shell = await requestClient.get<EmployeePageShell>(
    `/staffing/employees?${employeePageQueryString(params)}`,
  );
  return readEmployeePageShell(shell, {
    page: params.page,
    size: params.size,
  });
}

/** 2. 员工详情（`staff:employee:detail`；不存在 ⇒ `400 + 30001`）。 */
export async function getEmployeeApi(
  employeeId: string,
): Promise<EmployeeView> {
  return requestClient.get<EmployeeView>(
    `/staffing/employees/${encodeURIComponent(employeeId)}`,
  );
}

/**
 * 3. 员工建档（`staff:employee:create`）。
 *
 * 错误：`30005` 单位不合法 / `30006` 部门不合法 / `30007` 角色 code 不存在 /
 * `30009` 手机号被占 / `30013` 传了派生角色 / `90008` 身份证号是空白串。
 */
export async function onboardEmployeeApi(
  data: OnboardEmployeeRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    '/staffing/employees',
    data,
  );
}

/** 4. 员工改档（`staff:employee:update`；**整体替换**，`onboardedAt` 必填）。 */
export async function modifyEmployeeProfileApi(
  employeeId: string,
  data: ModifyEmployeeProfileRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/profile`,
    data,
  );
}

/** 5. 员工调岗（`staff:employee:transfer`；清空原单位下的部门挂载，任教段不动）。 */
export async function transferEmployeeApi(
  employeeId: string,
  data: TransferEmployeeRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/transfer`,
    data,
  );
}

/** 6. 部门挂载（`staff:employee:assign-org`；整体替换，空数组 = 全部摘除）。 */
export async function assignEmployeeOrgApi(
  employeeId: string,
  data: AssignEmployeeOrgRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/assign-org`,
    data,
  );
}

/** 7. 授予角色（`staff:employee:grant-role`；幂等；教师角色被拒 `30013`）。 */
export async function grantEmployeeRolesApi(
  employeeId: string,
  data: EmployeeRolesRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/roles/grant`,
    data,
  );
}

/** 8. 撤销角色（`staff:employee:revoke-role`；幂等；**只作用于显式角色**）。 */
export async function revokeEmployeeRolesApi(
  employeeId: string,
  data: EmployeeRolesRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/roles/revoke`,
    data,
  );
}

/** 9. 分配任教（`staff:employee:assign-teaching`；可跨校区；重复 ⇒ `30011`）。 */
export async function assignTeachingApi(
  employeeId: string,
  data: AssignTeachingRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/teachings`,
    data,
  );
}

/** 10. 解除任教（`staff:employee:release-teaching`；无开放段 ⇒ `30012`）。 */
export async function releaseTeachingApi(
  employeeId: string,
  data: ReleaseTeachingRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/teachings/release`,
    data,
  );
}

/**
 * 11. 注销（`staff:employee:resign`；**终止态**）。
 *
 * 级联：截断全部开放任教段 + 作废有效账号关联。重复注销 ⇒ `400 + 90008`（不可重试）。
 * 请求体可省略 ⇒ 不传 `data` 时不带体。
 */
export async function resignEmployeeApi(
  employeeId: string,
  data?: ResignEmployeeRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/resign`,
    data,
  );
}

/**
 * 12. 彻底删除（`staff:employee:delete`；软删 + 级联）。
 *
 * 建档 1 小时内可直接删；超过 1 小时须**已注销**，否则 `400 + 30010`。
 * 界面可用性直接读详情的 `canPurgeDirectly`。
 */
export async function deleteEmployeeApi(
  employeeId: string,
  data?: DeleteEmployeeRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/delete`,
    data,
  );
}

/** 13. 绑定 / 代建账号（`staff:employee:link-account`；**请求体省略**）。 */
export async function linkEmployeeAccountApi(
  employeeId: string,
): Promise<AccountLinkReceipt> {
  return requestClient.post<AccountLinkReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/account-link`,
  );
}

/** 14. 解除账号关联（`staff:employee:unlink-account`；关联不存在 ⇒ `30002`）。 */
export async function unlinkEmployeeAccountApi(
  employeeId: string,
  data?: RevokeEmployeeAccountLinkRequest,
): Promise<EmployeeCommandReceipt> {
  return requestClient.post<EmployeeCommandReceipt>(
    `/staffing/employees/${encodeURIComponent(employeeId)}/account-link/remove`,
    data,
  );
}
