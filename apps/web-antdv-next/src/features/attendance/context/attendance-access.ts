import type { AttendanceScopeContext } from './useAttendanceScope';

export const ATTENDANCE_ACCESS_CODES = {
  audit: 'attendance:audit:read',
  daily: 'attendance:day:read',
  /** 请假类型、申请列表/详情、有效记录列表/详情（D3 只读）。 */
  leaveRead: 'attendance:leave:read',
  /** 通过 / 驳回请假申请（D3 审批）。 */
  leaveDecide: 'attendance:leave:decide',
  /** 直接登记、调整、销假、拆分、作废（D3 首批只有直接登记交付）。 */
  leaveManage: 'attendance:leave:manage',
  monthRead: 'attendance:month:read',
  monthArchive: 'attendance:month:archive',
  monthRequestUnlock: 'attendance:month:request-unlock',
  monthDecideUnlock: 'attendance:month:decide-unlock',
  reportRead: 'attendance:report:read',
  reportGenerate: 'attendance:report:generate',
  manage: 'attendance:day:manage',
  scope: 'attendance:scope:read',
  student: 'attendance:student:read',
} as const;

export function attendanceSessionContext(input: {
  accessCodes: readonly string[];
  accountId?: string;
  campusId: string;
  employeeId?: null | string;
  tenantId?: null | string;
}): AttendanceScopeContext | undefined {
  if (
    !input.accountId ||
    !input.campusId ||
    !input.tenantId ||
    !input.accessCodes.includes(ATTENDANCE_ACCESS_CODES.scope)
  )
    return;
  return {
    campusId: input.campusId,
    identityKey: JSON.stringify([
      input.campusId,
      input.accountId,
      input.employeeId,
      input.accessCodes.toSorted(),
    ]),
    tenantId: input.tenantId,
  };
}

/** 仅决定是否查询授权范围，班级与校区仍以服务端结果为准。 */
export function hasAttendanceScopeRole(codes: readonly string[]) {
  return (
    codes.includes('attendance:campus:manage') ||
    codes.includes('attendance:clazz:maintain')
  );
}
