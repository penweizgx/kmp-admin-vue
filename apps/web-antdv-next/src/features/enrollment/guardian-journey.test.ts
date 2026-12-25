import { afterEach, describe, expect, it } from 'vitest';

import {
  findGuardianJourney,
  forgetGuardianJourney,
  rememberGuardianJourney,
} from './guardian-journey';

const scope = {
  accountId: '1',
  campusId: '11',
  employeeId: '2',
  tenantId: '3',
};
afterEach(forgetGuardianJourney);

describe('家长查询现场', () => {
  it('只在同一工作区恢复手机号与所选学生', () => {
    const journey = {
      page: 2,
      phone: '13800000001',
      scope,
      studentId: '4',
      token: 'opaque',
    };
    rememberGuardianJourney(journey);
    expect(findGuardianJourney(scope)).toEqual(journey);
    expect(findGuardianJourney({ ...scope, campusId: '22' })).toBeUndefined();
    expect(
      findGuardianJourney({ ...scope, tenantId: 'other' }),
    ).toBeUndefined();
    forgetGuardianJourney();
    expect(findGuardianJourney(scope)).toBeUndefined();
  });
});
