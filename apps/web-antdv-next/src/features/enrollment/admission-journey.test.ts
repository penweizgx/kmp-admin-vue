import type { AdmissionJourney } from './admission-journey';

import { afterEach, describe, expect, it } from 'vitest';

import {
  findAdmissionJourney,
  forgetAdmissionJourney,
  rememberAdmissionJourney,
} from './admission-journey';

const value: AdmissionJourney = {
  admissionId: '91',
  campusId: '51',
  drawerScroll: 110,
  filters: { ageYears: 0, keyword: '小禾', stage: 'ENROLLED' },
  listScroll: 210,
  notesPage: 2,
  page: 2,
  rowAction: 'child',
  scope: { accountId: '71', campusId: '51', employeeId: '81', tenantId: '61' },
  sourcePath: '/enrollment/admissions',
  studentId: '101',
  token: 'origin',
};

afterEach(() => forgetAdmissionJourney());

describe('招生返回记录', () => {
  it('仅允许匹配身份与原目标读取，保留零周岁和第 3 页', () => {
    rememberAdmissionJourney(value);
    expect(findAdmissionJourney(value.scope, value)).toBe(value);
    expect(findAdmissionJourney(value.scope)?.filters.ageYears).toBe(0);
    expect(findAdmissionJourney(value.scope)?.page).toBe(2);
    expect(
      findAdmissionJourney(value.scope, { ...value, studentId: '102' }),
    ).toBeUndefined();
    expect(
      findAdmissionJourney(value.scope, { ...value, token: undefined }),
    ).toBeUndefined();
    for (const field of ['campusId', 'tenantId', 'accountId', 'employeeId']) {
      expect(
        findAdmissionJourney({ ...value.scope, [field]: '' }),
      ).toBeUndefined();
    }
  });

  it('仅消费指定记录，过期清理不会移除较新记录', () => {
    rememberAdmissionJourney(value);
    forgetAdmissionJourney('old');
    expect(findAdmissionJourney(value.scope)).toBe(value);
    forgetAdmissionJourney(value.token);
    expect(findAdmissionJourney(value.scope)).toBeUndefined();
  });
});
