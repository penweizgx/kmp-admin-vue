import type { EmployeeActionPermissions } from '#/features/staffing/employee-rules';

import { computed } from 'vue';

import { useAccessStore } from '@vben/stores';

import { CAMPUS_ACCESS_CODES } from '#/features/campus/useCampusAccess';
import { CLAZZ_ACCESS_CODES } from '#/features/clazz/useClazzAccess';
import { ROLE_ACCESS_CODES } from '#/features/permission/useRoleAccess';

/** 员工与任教权限的统一出口；外部目录读权限引用各模块声明，缺码一律拒绝。契约见 docs/contracts/staffing.md。 */
export const EMPLOYEE_ACCESS_CODES = {
  assignOrg: 'staff:employee:assign-org',
  assignTeaching: 'staff:employee:assign-teaching',
  create: 'staff:employee:create',
  delete: 'staff:employee:delete',
  detail: 'staff:employee:detail',
  grantRole: 'staff:employee:grant-role',
  linkAccount: 'staff:employee:link-account',
  list: 'staff:employee:list',
  /** F4-A 的**班级维度**读码（消费方是班级详情页的任课教师区块，见文件头）。 */
  readTeaching: 'staff:teaching:read',
  releaseTeaching: 'staff:employee:release-teaching',
  resign: 'staff:employee:resign',
  revokeRole: 'staff:employee:revoke-role',
  transfer: 'staff:employee:transfer',
  unlinkAccount: 'staff:employee:unlink-account',
  update: 'staff:employee:update',
} as const;

export const EMPLOYEE_ACCESS_CONTROL = {
  /** 后端已接线 ⇒ 拿不到码就是真的不能做，见文件头「fail-closed」。 */
  failOpen: false,
} as const;

/** 单位下拉 / 部门多选（T17）的读码：`org:node:read`（校区模块的唯一登记处）。 */
export const EMPLOYEE_ORG_NODE_READ_CODE = CAMPUS_ACCESS_CODES.readCampus;

/** 任教班级下拉（T7）的读码：`org:clazz:read`（班级模块的唯一登记处）。 */
export const EMPLOYEE_CLAZZ_READ_CODE = CLAZZ_ACCESS_CODES.readClazz;

/** 可授予角色目录（RM4）的读码：`identity:role:read`（角色模块的唯一登记处）。 */
export const EMPLOYEE_ROLE_READ_CODE = ROLE_ACCESS_CODES.readRole;

export type EmployeeAccessCode =
  (typeof EMPLOYEE_ACCESS_CODES)[keyof typeof EMPLOYEE_ACCESS_CODES];

/** 员工视图侧的全部权限码：本文件登记的 14 个 + 三个引用来的读码。 */
export type EmployeeViewAccessCode =
  | EmployeeAccessCode
  | typeof EMPLOYEE_CLAZZ_READ_CODE
  | typeof EMPLOYEE_ORG_NODE_READ_CODE
  | typeof EMPLOYEE_ROLE_READ_CODE;

/** 纯判定入口，便于单测覆盖 fail-open / fail-closed 两种口径。 */
export function evaluateEmployeeAccess(
  hasCode: boolean,
  failOpen: boolean = EMPLOYEE_ACCESS_CONTROL.failOpen,
): boolean {
  return failOpen || hasCode;
}

/**
 * 读取权限清单，并把"清单缺失"归一成空数组。
 *
 * 清单来源是 `/api/identity/me` 的 `authorities`（`store/auth.ts` → `accessStore.accessCodes`）。
 * 未登录、尚未下发、被持久化恢复成非数组时一律按"一个码都没有"处理：
 * **既不能因为读不到清单而放行，也不能因此抛错**——这正是 fail-closed 的兜底语义。
 */
function toAccessCodes(source: unknown): string[] {
  return Array.isArray(source) ? (source as string[]) : [];
}

/**
 * 权限码 → 布尔。
 *
 * 组件只问语义（`canUpdateEmployee` 之类），**不出现权限码字面量**。
 */
export function useEmployeeAccess() {
  const accessStore = useAccessStore();

  const accessCodes = computed(() => toAccessCodes(accessStore.accessCodes));

  function granted(code: EmployeeViewAccessCode): boolean {
    return evaluateEmployeeAccess(accessCodes.value.includes(code));
  }

  /** 员工列表（`staff:employee:list`）：没有它连列表请求都不该发。 */
  const canListEmployees = computed(() => granted(EMPLOYEE_ACCESS_CODES.list));
  /** 员工详情（`staff:employee:detail`）：信息量比列表大，因此是**另一个码**。 */
  const canReadEmployee = computed(() => granted(EMPLOYEE_ACCESS_CODES.detail));
  const canCreateEmployee = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.create),
  );
  const canUpdateEmployee = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.update),
  );
  const canTransferEmployee = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.transfer),
  );
  const canAssignOrg = computed(() => granted(EMPLOYEE_ACCESS_CODES.assignOrg));
  const canGrantRole = computed(() => granted(EMPLOYEE_ACCESS_CODES.grantRole));
  const canRevokeRole = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.revokeRole),
  );
  const canAssignTeaching = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.assignTeaching),
  );
  const canReleaseTeaching = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.releaseTeaching),
  );
  const canResignEmployee = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.resign),
  );
  const canDeleteEmployee = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.delete),
  );
  const canLinkAccount = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.linkAccount),
  );
  const canUnlinkAccount = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.unlinkAccount),
  );

  /** 单位 / 部门下拉（T17）能不能取数：缺它时不发请求。 */
  const canReadOrgNode = computed(() => granted(EMPLOYEE_ORG_NODE_READ_CODE));
  /** 任教班级下拉（T7）能不能取数：缺它时不发请求。 */
  const canReadClazz = computed(() => granted(EMPLOYEE_CLAZZ_READ_CODE));
  /**
   * 班级任教名单读侧（`staff:teaching:read`，F4-A）：缺它时班级详情页的
   * 「任课教师」区块**不发请求**，用权限文案替代数据区（不是把 403 渲染成"没有数据"）。
   */
  const canReadClazzTeaching = computed(() =>
    granted(EMPLOYEE_ACCESS_CODES.readTeaching),
  );
  /** 可授予角色目录（RM4）能不能取数：缺它时授权表单只剩"自由输入 code"，因此不给入口。 */
  const canReadRoleCatalog = computed(() => granted(EMPLOYEE_ROLE_READ_CODE));

  /**
   * 交给 `evaluateEmployeeActions` 的权限子集。
   *
   * 刻意只列**写操作 + 两个账号操作**：读权限不参与"按钮能不能点"的判定
   * （读权限的缺失由页面用 Alert 表达，而不是把按钮灰掉）。
   */
  const actionPermissions = computed<EmployeeActionPermissions>(() => ({
    assignOrg: canAssignOrg.value,
    assignTeaching: canAssignTeaching.value,
    delete: canDeleteEmployee.value,
    grantRole: canGrantRole.value,
    linkAccount: canLinkAccount.value,
    releaseTeaching: canReleaseTeaching.value,
    resign: canResignEmployee.value,
    revokeRole: canRevokeRole.value,
    transfer: canTransferEmployee.value,
    unlinkAccount: canUnlinkAccount.value,
    update: canUpdateEmployee.value,
  }));

  return {
    accessCodes,
    actionPermissions,
    canAssignOrg,
    canAssignTeaching,
    canCreateEmployee,
    canDeleteEmployee,
    canGrantRole,
    canLinkAccount,
    canListEmployees,
    canReadClazz,
    canReadClazzTeaching,
    canReadEmployee,
    canReadOrgNode,
    canReadRoleCatalog,
    canReleaseTeaching,
    canResignEmployee,
    canRevokeRole,
    canTransferEmployee,
    canUnlinkAccount,
    canUpdateEmployee,
  };
}
