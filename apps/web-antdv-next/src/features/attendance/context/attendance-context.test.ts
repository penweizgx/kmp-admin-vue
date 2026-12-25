import { describe, expect, it } from 'vitest';

import {
  attendanceDayQuery,
  attendanceMonthOf,
  attendanceMonthQuery,
  parseAttendanceDate,
  parseAttendanceDayQuery,
  parseAttendanceMonth,
  parseAttendanceMonthQuery,
  sameAttendanceContext,
  sameAttendanceScope,
} from './attendance-context';

const location = {
  campusId: '10',
  clazzId: '9007199254740993',
  studentId: '9223372036854775807',
};

describe('attendance calendar values', () => {
  it('keeps leap days and the local month at a year boundary', () => {
    expect(parseAttendanceDate('2028-02-29')).toBe('2028-02-29');
    expect(attendanceMonthOf('2026-12-31')).toBe('2026-12');
    expect(attendanceMonthOf('2027-01-01')).toBe('2027-01');
  });

  it.each([
    '2026-02-29',
    '2026-04-31',
    '2026-01-00',
    '2026-13-01',
    '2026-1-01',
    '0000-01-01',
    '2026-11-24T00:00:00+08:00',
    ['2026-11-24'],
    null,
  ])('rejects invalid calendar date %j', (value) => {
    expect(parseAttendanceDate(value)).toBeUndefined();
    expect(attendanceMonthOf(value)).toBeUndefined();
  });

  it.each([
    '2026-00',
    '2026-13',
    '2026-1',
    '2026-11-01',
    '0000-01',
    ['2026-11'],
  ])('rejects invalid calendar month %j', (value) => {
    expect(parseAttendanceMonth(value)).toBeUndefined();
  });
});

describe('attendance deep links', () => {
  it('keeps long IDs as strings for transfers and archive conflicts', () => {
    const target = { ...location, date: '2026-11-14' };

    expect(parseAttendanceDayQuery(attendanceDayQuery(target), '10')).toEqual({
      status: 'valid',
      target,
    });
  });

  it('roundtrips a class month without a student filter', () => {
    const target = {
      campusId: '10',
      clazzId: location.clazzId,
      month: '2026-11',
    };

    expect(attendanceMonthQuery(target)).toEqual(target);
    expect(
      parseAttendanceMonthQuery(attendanceMonthQuery(target), '10'),
    ).toEqual({
      status: 'valid',
      target,
    });
  });

  it('omits unrelated route values and unset student filters', () => {
    const target = {
      campusId: '10',
      clazzId: location.clazzId,
      date: '2026-11-14',
    };

    expect(attendanceDayQuery(target)).toEqual(target);
    expect(
      parseAttendanceDayQuery(
        { ...target, tenantId: '99', redirect: '/other' },
        '10',
      ),
    ).toEqual({
      status: 'valid',
      target,
    });
  });

  it.each([
    { campusId: ['10', '10'] },
    { clazzId: ['1', '2'] },
    { date: ['2026-11-14', '2026-11-14'] },
    { studentId: ['1', '2'] },
    { studentId: null },
    { studentId: '9223372036854775808' },
    { clazzId: 123 },
    { clazzId: '0' },
  ])('rejects an invalid day query patch %j', (patch) => {
    expect(
      parseAttendanceDayQuery(
        { ...location, date: '2026-11-14', ...patch },
        '10',
      ),
    ).toEqual({
      status: 'invalid',
    });
  });

  it('rejects month parameters with more than one value', () => {
    expect(
      parseAttendanceMonthQuery(
        { ...location, month: ['2026-11', '2026-12'] },
        '10',
      ),
    ).toEqual({
      status: 'invalid',
    });
  });

  it('keeps both day and month queries scoped to the active campus', () => {
    expect(
      parseAttendanceDayQuery({ ...location, date: '2026-11-14' }, '11'),
    ).toEqual({
      status: 'campus-mismatch',
    });
    expect(
      parseAttendanceMonthQuery({ ...location, month: '2026-11' }, '11'),
    ).toEqual({
      status: 'campus-mismatch',
    });
  });
});

describe('attendance state scope', () => {
  const scope = { campusId: '10', tenantId: '20' };

  it.each([{ tenantId: '30' }, { campusId: '11' }])(
    'invalidates scope on %j',
    (patch) => {
      expect(sameAttendanceScope(scope, { ...scope })).toBe(true);
      expect(sameAttendanceScope(scope, { ...scope, ...patch })).toBe(false);
      expect(sameAttendanceContext(scope, { ...scope, ...patch })).toBe(false);
    },
  );

  it.each([
    { clazzId: '1' },
    { date: '2026-11-24' },
    { month: '2026-11' },
    { studentId: '2' },
  ])('invalidates the view selection on %j', (patch) => {
    expect(sameAttendanceScope(scope, { ...scope, ...patch })).toBe(true);
    expect(sameAttendanceContext(scope, { ...scope })).toBe(true);
    expect(sameAttendanceContext(scope, { ...scope, ...patch })).toBe(false);
  });
});
