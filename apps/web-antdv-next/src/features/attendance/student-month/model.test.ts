import { describe, expect, it } from 'vitest';

import {
  buildStudentAttendanceWeeks,
  formatStudentAttendanceRate,
} from './model';

describe('学生考勤月历', () => {
  it('无效的自然月不生成日历', () => {
    expect(buildStudentAttendanceWeeks('2026-13', [])).toEqual([]);
  });

  it('按周一开始排布闰年二月且保留周末', () => {
    const weeks = buildStudentAttendanceWeeks('2024-02', []);

    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.slice(0, 4)).toEqual([
      null,
      null,
      null,
      { date: '2024-02-01', day: 1 },
    ]);
    expect(weeks[4]?.slice(3)).toEqual([
      { date: '2024-02-29', day: 29 },
      null,
      null,
      null,
    ]);
  });

  it('保持已返回的考勤详情，缺少详情的日期不推断状态', () => {
    const weeks = buildStudentAttendanceWeeks('2026-11', [
      { clazzName: 'A 班', date: '2026-11-12', status: 'leave' },
      { clazzName: 'B 班', date: '2026-11-16', status: 'present' },
      { date: '2026-11-29', status: 'nonAttendance' },
      { date: '2026-12-01', status: 'pending' },
    ]);
    const days = weeks.flat();

    expect(days.find((cell) => cell?.date === '2026-11-12')?.detail).toEqual({
      clazzName: 'A 班',
      date: '2026-11-12',
      status: 'leave',
    });
    expect(days.find((cell) => cell?.date === '2026-11-16')?.detail).toEqual({
      clazzName: 'B 班',
      date: '2026-11-16',
      status: 'present',
    });
    expect(
      days.find((cell) => cell?.date === '2026-11-29')?.detail?.status,
    ).toBe('nonAttendance');
    expect(
      days.find((cell) => cell?.date === '2026-11-15')?.detail,
    ).toBeUndefined();
    expect(days.some((cell) => cell?.date === '2026-12-01')).toBe(false);
  });

  it('区分真实零出勤率和零应考勤日的不适用', () => {
    expect(formatStudentAttendanceRate(null, 'zh-CN', '不适用')).toBe('不适用');
    expect(formatStudentAttendanceRate(0, 'zh-CN', '不适用')).toBe('0%');
    expect(formatStudentAttendanceRate(66.67, 'en-US', 'Not applicable')).toBe(
      '66.67%',
    );
  });
});
