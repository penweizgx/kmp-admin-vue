import { describe, expect, it } from 'vitest';

import {
  filterStudentCandidates,
  formatCoveredDates,
  formatLeaveRange,
  formatLeaveTime,
  mergeStudentNames,
  studentLabel,
  toLeaveConflictDays,
} from './model';

describe('请假展示模型', () => {
  it('合并名册姓名，缺名回落学号并明确标注', () => {
    const names = mergeStudentNames({}, [
      { name: '林知夏', studentId: '1' },
      { name: '', studentId: '2' },
      { name: null, studentId: '3' },
    ]);
    expect(names).toEqual({ 1: '林知夏' });
    expect(studentLabel('1', names)).toBe('林知夏');
    expect(studentLabel('9', names)).toBe('学号 9');
  });

  it('冲突明细按日期生成可定位行，归档月单独一行', () => {
    const days = toLeaveConflictDays(
      {
        campusId: '10',
        clazzId: '20',
        dates: ['2026-12-01'],
        months: ['2026-12'],
        reasonCode: 'ALREADY_PRESENT',
        studentId: '30',
      },
      {},
    );
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({
      currentAttendance: '已到校',
      date: '2026-12-01',
      openDay: { campusId: '10', clazzId: '20', studentId: '30' },
    });
    expect(days[1]).toMatchObject({
      archiveLocked: true,
      date: '2026-12-01',
    });
  });

  it('空明细仍给一行原因，避免出现空白冲突区', () => {
    const days = toLeaveConflictDays(
      { campusId: '10', dates: [], months: [], reasonCode: 'ON_LEAVE' },
      {},
    );
    expect(days).toHaveLength(1);
    expect(days[0]?.reasons.length).toBeGreaterThan(0);
  });

  it('时间与区间格式统一', () => {
    expect(formatLeaveTime('2026-11-27T08:15:30Z')).toBe('2026-11-27 08:15');
    expect(formatLeaveTime(null)).toBe('—');
    expect(formatLeaveRange('2026-12-01', '2026-12-01')).toBe('2026-12-01');
    expect(formatLeaveRange('2026-12-01', '2026-12-03')).toBe(
      '2026-12-01 ~ 2026-12-03',
    );
  });

  it('覆盖日超出上限折叠并标出总天数', () => {
    expect(formatCoveredDates([])).toBe('—');
    expect(formatCoveredDates(['2026-12-01'])).toBe('2026-12-01');
    const many = Array.from(
      { length: 10 },
      (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`,
    );
    expect(formatCoveredDates(many, 3)).toBe(
      '2026-12-01、2026-12-02、2026-12-03 …共 10 天',
    );
  });
});

describe('直接登记的学生候选', () => {
  it('按姓名或学号过滤并截断', () => {
    const students = [
      { name: '林知夏', studentId: '1' },
      { name: '何书言', studentId: '2' },
      { name: '', studentId: '3' },
    ];
    expect(
      filterStudentCandidates(students, '林').map((s) => s.studentId),
    ).toEqual(['1']);
    expect(
      filterStudentCandidates(students, '3').map((s) => s.studentId),
    ).toEqual(['3']);
    expect(filterStudentCandidates(students, '')).toHaveLength(3);
    expect(filterStudentCandidates(students, '', 2)).toHaveLength(2);
  });
});
