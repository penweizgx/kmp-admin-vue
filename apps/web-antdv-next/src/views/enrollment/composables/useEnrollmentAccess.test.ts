import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ENROLLMENT_ACCESS_CODES,
  ENROLLMENT_ACCESS_CONTROL,
  evaluateEnrollmentAccess,
  useEnrollmentAccess,
} from './useEnrollmentAccess';

const accessState = vi.hoisted(() => ({
  /** 故意放宽成 `unknown`：要覆盖"拿不到清单"（非数组）这一分支。 */
  accessCodes: [] as unknown,
}));

vi.mock('@vben/stores', () => ({
  useAccessStore: () => accessState,
}));

const ALL_CODES = Object.values(ENROLLMENT_ACCESS_CODES);

describe('学生档案权限判定', () => {
  beforeEach(() => {
    accessState.accessCodes = [];
  });

  it('招生与学籍权限清单与现行契约一致', () => {
    expect([...ALL_CODES].toSorted()).toEqual([
      'enroll:admission:manage',
      'enroll:admission:read',
      'enroll:expire:run',
      'enroll:guardian:manage',
      'enroll:guardian:read',
      'enroll:membership:manage',
      'enroll:roster:read',
      'enroll:student:manage',
      'enroll:student:read',
    ]);
    expect(ALL_CODES.every((code) => code.startsWith('enroll:'))).toBe(true);
  });

  it('招生读写不附带学生、名册或家长反查权限', () => {
    accessState.accessCodes = [
      ENROLLMENT_ACCESS_CODES.readAdmission,
      ENROLLMENT_ACCESS_CODES.manageAdmission,
    ];
    const access = useEnrollmentAccess();
    expect(access.canReadAdmission.value).toBe(true);
    expect(access.canManageAdmission.value).toBe(true);
    expect(access.canReadStudent.value).toBe(false);
    expect(access.canManageStudent.value).toBe(false);
    expect(access.canReadRoster.value).toBe(false);
    expect(access.canReadGuardian.value).toBe(false);
  });

  it('🔴 名册读码与学生读码是两个码，不得用任何一个代替另一个', () => {
    // 只持有"全校学生档案"读权 ⇒ 名册仍然拒绝（教师默认应只拿 roster:read）
    accessState.accessCodes = [ENROLLMENT_ACCESS_CODES.readStudent];
    let access = useEnrollmentAccess();
    expect(access.canReadStudent.value).toBe(true);
    expect(access.canReadRoster.value).toBe(false);

    // 反向：只持有"我班名册"读权 ⇒ 学生列表仍然拒绝
    accessState.accessCodes = [ENROLLMENT_ACCESS_CODES.readRoster];
    access = useEnrollmentAccess();
    expect(access.canReadRoster.value).toBe(true);
    expect(access.canReadStudent.value).toBe(false);
  });

  it('🔴 家长反查码（61）与学生读码是两个码，不得用任何一个代替另一个', () => {
    // 只持有"全校学生档案"读权 ⇒ 按号码反查仍然拒绝（横向拉名单是另一种能力）
    accessState.accessCodes = [ENROLLMENT_ACCESS_CODES.readStudent];
    let access = useEnrollmentAccess();
    expect(access.canReadStudent.value).toBe(true);
    expect(access.canReadGuardian.value).toBe(false);

    // 反向：只持有"家长反查"读权 ⇒ 学生列表仍然拒绝
    accessState.accessCodes = [ENROLLMENT_ACCESS_CODES.readGuardian];
    access = useEnrollmentAccess();
    expect(access.canReadGuardian.value).toBe(true);
    expect(access.canReadStudent.value).toBe(false);
  });

  it('持有码时对应操作被允许，未持有的仍拒绝（逐码判定）', () => {
    accessState.accessCodes = [
      ENROLLMENT_ACCESS_CODES.manageMembership,
      ENROLLMENT_ACCESS_CODES.manageStudent,
      ENROLLMENT_ACCESS_CODES.readStudent,
    ];
    const access = useEnrollmentAccess();

    expect(access.canManageMembership.value).toBe(true);
    expect(access.canManageStudent.value).toBe(true);
    expect(access.canReadStudent.value).toBe(true);
    expect(access.canReadRoster.value).toBe(false);
    expect(access.canExpireMemberships.value).toBe(false);
    expect(access.canManageGuardian.value).toBe(false);
    expect(access.canReadGuardian.value).toBe(false);
    expect(access.accessCodes.value).toEqual(accessState.accessCodes);
  });

  it('一个码都没有时全部拒绝（fail-closed）', () => {
    const access = useEnrollmentAccess();

    expect(access.canReadStudent.value).toBe(false);
    expect(access.canManageStudent.value).toBe(false);
    expect(access.canManageMembership.value).toBe(false);
    expect(access.canReadRoster.value).toBe(false);
    expect(access.canExpireMemberships.value).toBe(false);
    expect(access.canManageGuardian.value).toBe(false);
    expect(access.canReadGuardian.value).toBe(false);
  });

  it('清单缺失或被恢复成非数组时，不抛错且全部拒绝', () => {
    accessState.accessCodes = undefined;
    const access = useEnrollmentAccess();

    expect(access.accessCodes.value).toEqual([]);
    expect(access.canReadStudent.value).toBe(false);
  });

  it('门控口径是 fail-closed；纯判定函数仍可按调用方口径覆盖', () => {
    expect(ENROLLMENT_ACCESS_CONTROL.failOpen).toBe(false);
    expect(evaluateEnrollmentAccess(false)).toBe(false);
    expect(evaluateEnrollmentAccess(true)).toBe(true);
    expect(evaluateEnrollmentAccess(false, true)).toBe(true);
  });
});
