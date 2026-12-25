import { describe, expect, it } from 'vitest';

import { toLeaveConflictRows } from './model';

const sourceClass = {
  campusId: '10',
  clazzId: '9007199254740993',
  studentId: '9007199254740994',
};

describe('leave approval conflict rows', () => {
  it('locates a cross-month request by each conflict date in chronological order', () => {
    const nextMonth = {
      archiveLocked: true,
      date: '2026-12-01',
      openArchive: sourceClass,
      reasons: ['请先撤销当月归档'],
    };
    const previousMonth = {
      currentAttendance: '到校',
      date: '2026-11-30',
      openDay: sourceClass,
      reasons: ['已有到校认定'],
    };
    const days = [nextMonth, previousMonth];

    expect(toLeaveConflictRows(days, '10')).toMatchObject([
      {
        currentAttendance: '到校',
        date: '2026-11-30',
        dayTarget: { ...sourceClass, date: '2026-11-30' },
        reasons: ['已有到校认定'],
      },
      {
        archiveLocked: true,
        archiveTarget: { ...sourceClass, month: '2026-12' },
        date: '2026-12-01',
        reasons: ['请先撤销当月归档'],
      },
    ]);
    expect(days).toEqual([nextMonth, previousMonth]);
  });

  it('preserves separate attendance and archive permissions and targets', () => {
    const archiveClass = { ...sourceClass, clazzId: '9007199254740995' };
    const reasons = ['已有有效请假记录', '当月考勤已归档'];
    const [row] = toLeaveConflictRows(
      [
        {
          archiveLocked: true,
          currentAttendance: '请假',
          date: '2026-11-14',
          hasActiveLeave: true,
          openArchive: archiveClass,
          openDay: sourceClass,
          reasons,
        },
      ],
      '10',
    );

    expect(row).toEqual({
      archiveLocked: true,
      archiveTarget: { ...archiveClass, month: '2026-11' },
      currentAttendance: '请假',
      date: '2026-11-14',
      dayTarget: { ...sourceClass, date: '2026-11-14' },
      hasActiveLeave: true,
      reasons,
    });
  });

  it('does not assume permission to open a view from visible conflict details', () => {
    const [row] = toLeaveConflictRows(
      [
        {
          archiveLocked: true,
          date: '2026-11-14',
          hasActiveLeave: true,
          reasons: ['需由授权人员处理'],
        },
      ],
      '10',
    );

    expect(row?.archiveTarget).toBeUndefined();
    expect(row?.dayTarget).toBeUndefined();
    expect(row?.reasons).toEqual(['需由授权人员处理']);
  });

  it('suppresses a stale campus target independently of the current campus link', () => {
    const day = {
      date: '2026-11-14',
      openArchive: { ...sourceClass, campusId: '11' },
      openDay: sourceClass,
      reasons: ['请先处理考勤'],
    };
    const [row] = toLeaveConflictRows([day], '10');

    expect(row?.archiveTarget).toBeUndefined();
    expect(row?.dayTarget).toEqual({ ...sourceClass, date: '2026-11-14' });
    expect(toLeaveConflictRows([day], '11')[0]?.dayTarget).toBeUndefined();
  });

  it('keeps the blocking reason when an invalid day cannot resolve its month', () => {
    const [row] = toLeaveConflictRows(
      [
        {
          date: '2026-02-30',
          openArchive: sourceClass,
          openDay: sourceClass,
          reasons: ['日期冲突'],
        },
      ],
      '10',
    );

    expect(row?.archiveTarget).toBeUndefined();
    expect(row?.dayTarget).toBeUndefined();
    expect(row?.reasons).toEqual(['日期冲突']);
  });

  it('returns an empty row list when approval has no dated conflict', () => {
    expect(toLeaveConflictRows([], '10')).toEqual([]);
  });
});
