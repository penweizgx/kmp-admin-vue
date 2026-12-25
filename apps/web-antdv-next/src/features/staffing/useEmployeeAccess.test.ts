import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLE_ACCESS_CODES } from '#/features/permission/useRoleAccess';

import { CAMPUS_ACCESS_CODES } from '../campus/useCampusAccess';
import {
  CLAZZ_ACCESS_CODES,
  CLAZZ_CAMPUS_READ_CODE,
} from '../clazz/useClazzAccess';
import {
  EMPLOYEE_ACCESS_CODES,
  EMPLOYEE_ACCESS_CONTROL,
  EMPLOYEE_CLAZZ_READ_CODE,
  EMPLOYEE_ORG_NODE_READ_CODE,
  EMPLOYEE_ROLE_READ_CODE,
  evaluateEmployeeAccess,
  useEmployeeAccess,
} from './useEmployeeAccess';

const accessState = vi.hoisted(() => ({
  /** 故意放宽成 `unknown`：要覆盖"拿不到清单"（非数组）这一分支。 */
  accessCodes: [] as unknown,
}));

vi.mock('@vben/stores', () => ({
  useAccessStore: () => accessState,
}));

const ALL_CODES = Object.values(EMPLOYEE_ACCESS_CODES);

/** `/staffing/employees` 命名空间里的码。 */
const EMPLOYEE_NAMESPACE_CODES = ALL_CODES.filter((code) =>
  code.startsWith('staff:employee:'),
);

describe('员工管理权限判定', () => {
  beforeEach(() => {
    accessState.accessCodes = [];
  });

  it('员工命名空间只含后端声明的 14 个 staff:employee:* 码', () => {
    expect([...EMPLOYEE_NAMESPACE_CODES].toSorted()).toEqual([
      'staff:employee:assign-org',
      'staff:employee:assign-teaching',
      'staff:employee:create',
      'staff:employee:delete',
      'staff:employee:detail',
      'staff:employee:grant-role',
      'staff:employee:link-account',
      'staff:employee:list',
      'staff:employee:release-teaching',
      'staff:employee:resign',
      'staff:employee:revoke-role',
      'staff:employee:transfer',
      'staff:employee:unlink-account',
      'staff:employee:update',
    ]);
    expect(new Set(EMPLOYEE_NAMESPACE_CODES).size).toBe(14);
  });

  it('登记处另有第 15 个码：F4-A 的班级维度读码 staff:teaching:read', () => {
    // 它不属于 /employees 命名空间（端点是 GET /staffing/clazzes/{clazzId}/teachings，
    // 消费方是班级详情页的任课教师区块），但同属 staffing 上下文 ⇒ 登记在同一处，
    // 免得同一上下文的码分两处登记后漂移。
    expect(EMPLOYEE_ACCESS_CODES.readTeaching).toBe('staff:teaching:read');
    expect(ALL_CODES).toHaveLength(15);
    expect(new Set(ALL_CODES).size).toBe(15);
  });

  it('已拆掉的旧码 staff:employee:read / manage 不在登记处', () => {
    expect(ALL_CODES).not.toContain('staff:employee:read');
    expect(ALL_CODES).not.toContain('staff:employee:manage');
  });

  it('持码时只有对应操作放行，读码不隐含写权限', () => {
    accessState.accessCodes = [
      EMPLOYEE_ACCESS_CODES.list,
      EMPLOYEE_ACCESS_CODES.detail,
      EMPLOYEE_ACCESS_CODES.update,
    ];
    const access = useEmployeeAccess();

    expect(access.canListEmployees.value).toBe(true);
    expect(access.canReadEmployee.value).toBe(true);
    expect(access.canUpdateEmployee.value).toBe(true);
    // 没持有的码仍然拒绝：逐码判定，不互相放行
    expect(access.canCreateEmployee.value).toBe(false);
    expect(access.canTransferEmployee.value).toBe(false);
    expect(access.canAssignOrg.value).toBe(false);
    expect(access.canGrantRole.value).toBe(false);
    expect(access.canRevokeRole.value).toBe(false);
    expect(access.canAssignTeaching.value).toBe(false);
    expect(access.canReleaseTeaching.value).toBe(false);
    expect(access.canResignEmployee.value).toBe(false);
    expect(access.canDeleteEmployee.value).toBe(false);
    expect(access.canLinkAccount.value).toBe(false);
    expect(access.canUnlinkAccount.value).toBe(false);
    expect(access.canReadClazzTeaching.value).toBe(false);
  });

  it('一个码都没有时全部拒绝（fail-closed）', () => {
    const access = useEmployeeAccess();

    const booleans = [
      access.canListEmployees,
      access.canReadEmployee,
      access.canCreateEmployee,
      access.canUpdateEmployee,
      access.canTransferEmployee,
      access.canAssignOrg,
      access.canGrantRole,
      access.canRevokeRole,
      access.canAssignTeaching,
      access.canReleaseTeaching,
      access.canResignEmployee,
      access.canDeleteEmployee,
      access.canLinkAccount,
      access.canUnlinkAccount,
      access.canReadOrgNode,
      access.canReadClazz,
      access.canReadClazzTeaching,
      access.canReadRoleCatalog,
    ];
    expect(booleans.map((item) => item.value)).toEqual(
      booleans.map(() => false),
    );
  });

  it('拿不到权限清单时同样拒绝，不因为读不到清单而放行或抛错', () => {
    // 未登录 / 尚未下发 / 被持久化恢复成非数组——三种都按"没有码"处理
    for (const missing of [undefined, null, 'staff:employee:list']) {
      accessState.accessCodes = missing;
      const access = useEmployeeAccess();

      expect(access.canListEmployees.value).toBe(false);
      expect(access.canCreateEmployee.value).toBe(false);
      expect(access.canDeleteEmployee.value).toBe(false);
      expect(access.accessCodes.value).toEqual([]);
    }
  });

  it('fail-closed 真值表：只有持码才放行', () => {
    expect(evaluateEmployeeAccess(false, false)).toBe(false);
    expect(evaluateEmployeeAccess(true, false)).toBe(true);
    // 显式 fail-open 仍可表达（保留给单测与将来需求），但生产常量已关闭
    expect(evaluateEmployeeAccess(false, true)).toBe(true);
    expect(evaluateEmployeeAccess(true, true)).toBe(true);
    expect(EMPLOYEE_ACCESS_CONTROL.failOpen).toBe(false);
  });

  it('三个读码引用各自的登记处，不在本文件复制字面量', () => {
    expect(EMPLOYEE_ORG_NODE_READ_CODE).toBe('org:node:read');
    expect(EMPLOYEE_ORG_NODE_READ_CODE).toBe(CAMPUS_ACCESS_CODES.readCampus);
    expect(EMPLOYEE_CLAZZ_READ_CODE).toBe('org:clazz:read');
    expect(EMPLOYEE_CLAZZ_READ_CODE).toBe(CLAZZ_ACCESS_CODES.readClazz);
    expect(EMPLOYEE_ROLE_READ_CODE).toBe('identity:role:read');
    expect(EMPLOYEE_ROLE_READ_CODE).toBe(ROLE_ACCESS_CODES.readRole);
  });

  it('校区下拉同源：班级侧引用的校区读码与员工侧引用的是同一个', () => {
    expect(EMPLOYEE_ORG_NODE_READ_CODE).toBe(CLAZZ_CAMPUS_READ_CODE);
  });

  it('缺哪个读码就拒绝哪个数据源，逐码判定不互相放行', () => {
    // 只有组织节点读码：班级下拉与角色目录都必须拒绝，否则会各自吃一次 403
    accessState.accessCodes = [EMPLOYEE_ORG_NODE_READ_CODE];
    let access = useEmployeeAccess();
    expect(access.canReadOrgNode.value).toBe(true);
    expect(access.canReadClazz.value).toBe(false);
    expect(access.canReadRoleCatalog.value).toBe(false);

    accessState.accessCodes = [EMPLOYEE_CLAZZ_READ_CODE];
    access = useEmployeeAccess();
    expect(access.canReadClazz.value).toBe(true);
    expect(access.canReadOrgNode.value).toBe(false);

    accessState.accessCodes = [EMPLOYEE_ROLE_READ_CODE];
    access = useEmployeeAccess();
    expect(access.canReadRoleCatalog.value).toBe(true);
    expect(access.canReadClazz.value).toBe(false);
  });

  it('actionPermissions 只暴露 11 个写操作，且与语义化布尔量逐条一致', () => {
    accessState.accessCodes = [
      EMPLOYEE_ACCESS_CODES.list,
      EMPLOYEE_ACCESS_CODES.detail,
      EMPLOYEE_ACCESS_CODES.assignTeaching,
      EMPLOYEE_ACCESS_CODES.releaseTeaching,
    ];
    const access = useEmployeeAccess();

    expect(access.actionPermissions.value).toEqual({
      assignOrg: false,
      assignTeaching: true,
      delete: false,
      grantRole: false,
      linkAccount: false,
      releaseTeaching: true,
      resign: false,
      revokeRole: false,
      transfer: false,
      unlinkAccount: false,
      update: false,
    });
    // 读权限不出现在写操作判定里
    expect(Object.keys(access.actionPermissions.value)).not.toContain('list');
    expect(Object.keys(access.actionPermissions.value)).not.toContain('detail');
  });

  it('持登记处全部码时 11 个写操作全部放行', () => {
    accessState.accessCodes = [...ALL_CODES];
    const access = useEmployeeAccess();

    expect(Object.values(access.actionPermissions.value).every(Boolean)).toBe(
      true,
    );
    expect(access.canReadClazzTeaching.value).toBe(true);
    expect(access.canReadOrgNode.value).toBe(false);
    expect(access.canReadClazz.value).toBe(false);
    expect(access.canReadRoleCatalog.value).toBe(false);
  });

  it('班级任教读码不隐含任教写权限，反之亦然', () => {
    accessState.accessCodes = [EMPLOYEE_ACCESS_CODES.readTeaching];
    let access = useEmployeeAccess();
    expect(access.canReadClazzTeaching.value).toBe(true);
    expect(access.canAssignTeaching.value).toBe(false);
    expect(access.canReleaseTeaching.value).toBe(false);
    expect(access.canListEmployees.value).toBe(false);

    accessState.accessCodes = [
      EMPLOYEE_ACCESS_CODES.assignTeaching,
      EMPLOYEE_ACCESS_CODES.releaseTeaching,
    ];
    access = useEmployeeAccess();
    expect(access.canAssignTeaching.value).toBe(true);
    expect(access.canReleaseTeaching.value).toBe(true);
    expect(access.canReadClazzTeaching.value).toBe(false);
  });
});
