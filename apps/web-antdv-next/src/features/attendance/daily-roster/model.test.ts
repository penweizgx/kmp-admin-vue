import type { DailyRosterStudent } from './model';

import { describe, expect, it } from 'vitest';

import {
  batchFeedback,
  getDailyRosterCheckInSelection,
  isDailyRosterWriteAction,
  rosterProgress,
  summarizeDailyRosterBatch,
} from './model';

const roster: DailyRosterStudent[] = [
  {
    actions: [{ action: 'checkIn', allowed: true }],
    name: '甲',
    status: 'pending',
    studentId: '9007199254740994',
  },
  {
    actions: [
      { action: 'viewMonth', allowed: true },
      { action: 'checkIn', allowed: false },
    ],
    name: '乙',
    status: 'leave',
    studentId: '2',
  },
  {
    actions: [
      { action: 'checkIn', allowed: false, disabledReason: '归档锁定' },
    ],
    archived: true,
    name: '丙',
    status: 'pending',
    studentId: '3',
  },
  {
    actions: [{ action: 'checkIn', allowed: true }],
    name: '丁',
    status: 'pending',
    studentId: '4',
  },
];

describe('日考勤名册', () => {
  it('批量选择仅纳入可签到且在当前名单中的学生', () => {
    expect(
      getDailyRosterCheckInSelection(roster, [
        '9007199254740994',
        '2',
        '3',
        '9',
      ]),
    ).toEqual({
      allSelected: false,
      eligible: ['9007199254740994', '4'],
      partiallySelected: true,
      selected: ['9007199254740994'],
    });
  });

  it('全选只针对当下名单中的可签到学生，空名册不视作全选', () => {
    expect(
      getDailyRosterCheckInSelection(roster, ['4', '9007199254740994'])
        .allSelected,
    ).toBe(true);
    expect(getDailyRosterCheckInSelection([], ['4'])).toEqual({
      allSelected: false,
      eligible: [],
      partiallySelected: false,
      selected: [],
    });
  });

  it('重试仅包含服务端允许重试的失败学生', () => {
    expect(
      summarizeDailyRosterBatch([
        { name: '甲', outcome: 'success', studentId: '9007199254740994' },
        {
          name: '乙',
          outcome: 'failure',
          reason: '需处理有效请假',
          studentId: '2',
        },
        { name: '丙', outcome: 'failure', reason: '归档锁定', studentId: '3' },
        {
          name: '丁',
          outcome: 'failure',
          reason: '请求未完成',
          retryable: true,
          studentId: '4',
        },
      ]),
    ).toEqual({ failedCount: 3, retryStudentIds: ['4'], successfulCount: 1 });
  });

  it('写入进行中禁用写操作，保留查看历史和打开月视图的入口', () => {
    expect(isDailyRosterWriteAction('checkIn')).toBe(true);
    expect(isDailyRosterWriteAction('cancelCheckIn')).toBe(true);
    expect(isDailyRosterWriteAction('viewHistory')).toBe(false);
    expect(isDailyRosterWriteAction('viewMonth')).toBe(false);
  });
});

it('全班进度仅计到校及请假，零应到和非考勤日不计比例', () => {
  const summary = {
    expectedCount: 6,
    pendingCount: 2,
    unprocessedAbsenceCount: 1,
    presentCount: 2,
    leaveCount: 1,
  };
  expect(rosterProgress(summary, true)).toEqual({ confirmed: 3, total: 6 });
  expect(rosterProgress(summary, false)).toBeUndefined();
  expect(
    rosterProgress({ ...summary, expectedCount: 0 }, true),
  ).toBeUndefined();
  expect(rosterProgress(undefined, true)).toBeUndefined();
});
it('先列失败，只重试可见且仍有批签能力的失败者', () => {
  const result = batchFeedback(
    [
      { studentId: '1', name: '甲', outcome: 'success' },
      ...['2', '3', '4'].map((studentId) => ({
        studentId,
        name: '乙',
        outcome: 'failure' as const,
        reason: '冲突',
        retryable: studentId !== '4',
      })),
    ],
    ['1', '2', '4'],
  );
  expect(result.ordered.map((row) => row.studentId)).toEqual([
    '2',
    '3',
    '4',
    '1',
  ]);
  expect(result.retryStudentIds).toEqual(['2']);
});
