import { describe, expect, it } from 'vitest';

import {
  attendanceSessionContext,
  hasAttendanceScopeRole,
} from './attendance-access';

describe('考勤会话定位', () => {
  it('从账号及租户生成代次，使用当前校区且不要求组织全量读取', () => {
    const first = attendanceSessionContext({
      accessCodes: ['attendance:scope:read'],
      accountId: '1',
      campusId: '7',
      employeeId: '2',
      tenantId: '3',
    });
    expect(first?.tenantId).toBe('3');
    expect(first?.campusId).toBe('7');
    expect(
      attendanceSessionContext({
        accessCodes: ['attendance:scope:read'],
        accountId: '1',
        tenantId: '3',
        campusId: '',
      }),
    ).toBeUndefined();
    const second = attendanceSessionContext({
      accessCodes: ['attendance:scope:read'],
      accountId: '4',
      campusId: '7',
      employeeId: '2',
      tenantId: '3',
    });
    expect(second?.identityKey).not.toBe(first?.identityKey);
    expect(
      attendanceSessionContext({
        accessCodes: [],
        campusId: '7',
        accountId: '1',
        tenantId: '3',
      }),
    ).toBeUndefined();
  });
});

it('日读权与名册权均不代替考勤范围资格', () => {
  expect(
    hasAttendanceScopeRole(['attendance:day:read', 'enroll:roster:read']),
  ).toBe(false);
  expect(hasAttendanceScopeRole(['attendance:campus:manage'])).toBe(true);
  expect(hasAttendanceScopeRole(['attendance:clazz:maintain'])).toBe(true);
});
