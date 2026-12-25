import type {
  AttendanceDailyRoster,
  AttendanceStudentMonth,
} from '../../api/attendance-types';

import { describe, expect, it } from 'vitest';

import {
  attendanceBatchModel,
  attendanceDailyModel,
  attendanceStudentMonthModel,
} from './attendance-adapters';
import { getDailyRosterCheckInSelection } from './daily-roster/model';

const daily: AttendanceDailyRoster = {
  calendarDay: {
    attendanceDay: true,
    date: '2026-11-25',
    remark: null,
    type: 'WORKING',
  },
  campusId: '10',
  clazzId: '20',
  date: '2026-11-25',
  today: '2026-11-25',
  items: [
    {
      actions: [
        {
          action: 'SIGN_IN',
          allowed: false,
          reasonCode: 'NO_SINGLE_PERMISSION',
        },
        { action: 'BATCH_SIGN_IN', allowed: true, reasonCode: null },
      ],
      clazzId: '20',
      clazzName: '本班',
      monthLock: { archiveVersion: null, locked: false },
      recognition: {
        actorId: '40',
        actorName: null,
        attendanceId: '50',
        leaveApplicationId: null,
        leaveRecordId: null,
        recognizedAt: null,
        remark: null,
        result: null,
        version: '0',
      },
      status: 'PENDING_SIGN_IN',
      studentId: '30',
      studentName: '甲',
    },
  ],
  summary: {
    expectedCount: 1,
    leaveCount: 0,
    pendingCount: 1,
    presentCount: 0,
    unprocessedAbsenceCount: 0,
  },
};

describe('真实考勤 DTO 展示适配', () => {
  it('取消根零版本不丢失，批量能力不要求单人签到能力', () => {
    const row = attendanceDailyModel(daily, () => '不可操作').rows[0];
    expect(row?.recognitionVersion).toBe('0');
    expect(row?.batchCheckInAllowed).toBe(true);
    expect(row?.actions).toEqual([
      { action: 'checkIn', allowed: false, disabledReason: '不可操作' },
    ]);
    expect(
      getDailyRosterCheckInSelection(row ? [row] : [], ['30']).selected,
    ).toEqual(['30']);
    const denied = row
      ? {
          ...row,
          batchCheckInAllowed: false,
          actions: [{ action: 'checkIn' as const, allowed: true }],
        }
      : undefined;
    expect(
      getDailyRosterCheckInSelection(denied ? [denied] : [], ['30']).selected,
    ).toEqual([]);
  });

  it('非考勤日保留旧事实提示，缺姓名用已授权学生ID兜底', () => {
    const dto: AttendanceDailyRoster = {
      ...daily,
      items: daily.items.map((item) => ({
        ...item,
        recognition: item.recognition
          ? { ...item.recognition, result: 'PRESENT' }
          : null,
        status: 'NON_ATTENDANCE_DAY',
        studentName: null,
      })),
    };
    const row = attendanceDailyModel(dto, () => '').rows[0];
    expect(row?.status).toBe('nonAttendance');
    expect(row?.historicalStatus).toBe('present');
    expect(row?.name).toBe('30');
  });

  it('学生月只展示返回日期和获准动作，日目标保留真实原班而不借当前班重写', () => {
    const dto: AttendanceStudentMonth = {
      authorizedRanges: [
        {
          clazzId: '19',
          clazzName: '原班',
          fromDate: '2026-11-01',
          membershipId: '70',
          toDate: '2026-11-15',
        },
      ],
      campusId: '10',
      mode: 'LIVE',
      month: '2026-11',
      studentId: '30',
      studentName: '甲',
      today: '2026-11-25',
      summary: {
        attendanceRatePercent: null,
        expectedDays: 0,
        leaveDays: 0,
        pendingDays: 0,
        presentDays: 0,
        unprocessedAbsenceDays: 0,
      },
      days: [
        {
          actions: [
            { action: 'CORRECT', allowed: true, reasonCode: null },
            { action: 'CANCEL', allowed: false, reasonCode: 'LOCKED' },
            { action: 'BATCH_SIGN_IN', allowed: true, reasonCode: null },
          ],
          calendarDay: daily.calendarDay,
          clazzId: '19',
          clazzName: '原班',
          date: '2026-11-01',
          monthLock: { archiveVersion: null, locked: false },
          recognition: daily.items[0]?.recognition ?? null,
          status: 'PRESENT',
        },
      ],
    };
    const state = attendanceStudentMonthModel(dto);
    expect(state.kind).toBe('ready');
    if (state.kind !== 'ready') throw new Error('缺少月视图');
    expect(state.days).toHaveLength(1);
    expect(state.days[0]).toMatchObject({
      actions: ['correct'],
      clazzId: '19',
      date: '2026-11-01',
      recognitionVersion: '0',
    });
    expect(state.summary?.attendanceRatePercent).toBeNull();
  });
});

describe('批量失败定位', () => {
  it('越权项不补造日期，版本冲突不标记可原命令重试，依赖失败保留服务端定位', () => {
    const rows = attendanceBatchModel({
      failedCount: 3,
      succeededCount: 0,
      items: [
        {
          studentId: '30',
          code: 403,
          msg: '无权',
          retryable: false,
          data: null,
        },
        {
          studentId: '31',
          code: 90_009,
          msg: '版本已变',
          retryable: false,
          data: {
            campusId: '10',
            clazzId: '20',
            dates: [{ date: '2026-11-25', reasonCode: 'VERSION_CHANGED' }],
          },
        },
        {
          studentId: '32',
          code: 60_011,
          msg: '依赖读取失败',
          retryable: true,
          data: {
            campusId: '10',
            clazzId: '20',
            dates: [{ date: '2026-11-24', reasonCode: 'UPSTREAM_UNAVAILABLE' }],
          },
        },
      ],
    });
    expect(rows[0]).toMatchObject({
      outcome: 'failure',
      retryable: false,
      target: undefined,
    });
    expect(rows[1]).toMatchObject({ outcome: 'failure', retryable: false });
    expect(rows[2]).toMatchObject({
      outcome: 'failure',
      retryable: true,
      target: {
        campusId: '10',
        clazzId: '20',
        date: '2026-11-24',
        studentId: '32',
      },
    });
  });
});
