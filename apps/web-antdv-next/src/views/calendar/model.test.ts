import type { CalendarCampus } from '../../api/campus-calendar';

import { describe, expect, it } from 'vitest';

import {
  CALENDAR_PERMISSIONS,
  calendarDayCount,
  calendarFields,
  calendarProblem,
  calendarWriteActions,
  chinaDate,
  chinaTimeFilter,
  createChangeDraft,
  fitsCalendarText,
  isCalendarDate,
  monthBounds,
  monthColumn,
  needsRemark,
  shiftCalendarMonth,
  uniqueDates,
} from './model';

const active: CalendarCampus = {
  campusId: '9007199254740993',
  canManage: true,
  canRead: true,
  canReadLogs: true,
  lifecycle: 'ACTIVE',
  name: '测试校区',
};

function failure(code: number, data?: unknown) {
  return { response: { data: { code, data, msg: '不得根据消息判断错误' } } };
}

describe('校区日历日期工具', () => {
  it('以中国零点判断日期并保持跨年日期字符串', () => {
    expect(chinaDate(new Date('2026-12-31T15:59:59Z'))).toBe('2026-12-31');
    expect(chinaDate(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01-01');
    expect(calendarDayCount('2026-12-31', '2027-01-02')).toBe(3);
    expect(calendarDayCount('2027-01-02', '2026-12-31')).toBe(0);
    expect(chinaTimeFilter('2026-12-31T23:59')).toBe(
      '2026-12-31T23:59:00+08:00',
    );
  });

  it('校验实际日期、闰年和月份边界', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2027-02-29')).toBe(false);
    expect(isCalendarDate('2028-2-29')).toBe(false);
    expect(monthBounds('2028-02')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(monthColumn('2026-12')).toBe(2);
    expect(shiftCalendarMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftCalendarMonth('9999-12', 1)).toBe('9999-12');
  });

  it('选定日期去重并规范化文本长度', () => {
    expect(uniqueDates(['2027-01-01', '2026-12-31', '2027-01-01'])).toEqual([
      '2026-12-31',
      '2027-01-01',
    ]);
    expect(fitsCalendarText('日'.repeat(341))).toBe(true);
    expect(fitsCalendarText('日'.repeat(342))).toBe(false);
    expect(needsRemark({ type: 'DESIGNATED_NORMAL_DAY' })).toBe(true);
    expect(needsRemark({ type: 'WINTER_BREAK' })).toBe(false);
  });
});

describe('校区日历维护契约', () => {
  it('单日编辑显式保留空修订，批量操作不发送修订', () => {
    const definition = { remark: ' 放假 ', type: 'WINTER_BREAK' } as const;
    const selection = { dates: ['2026-12-03'] };
    expect(createChangeDraft('SET', selection, definition, null)).toEqual({
      action: 'SET',
      definition: { remark: '放假', type: 'WINTER_BREAK' },
      expectedDefinitionRevision: null,
      selection,
    });
    expect(createChangeDraft('DELETE', selection, definition)).toEqual({
      action: 'DELETE',
      selection,
    });
  });

  it('区分校区范围、动作权限、停用及平台只读', () => {
    const both = [CALENDAR_PERMISSIONS.set, CALENDAR_PERMISSIONS.delete];
    expect(calendarWriteActions(active, both, false)).toEqual([
      'SET',
      'DELETE',
    ]);
    expect(
      calendarWriteActions(active, [CALENDAR_PERMISSIONS.delete], false),
    ).toEqual(['DELETE']);
    expect(calendarWriteActions(active, both, true)).toEqual([]);
    expect(
      calendarWriteActions({ ...active, canManage: false }, both, false),
    ).toEqual([]);
    expect(
      calendarWriteActions({ ...active, lifecycle: 'INACTIVE' }, both, false),
    ).toEqual([]);
    expect(
      calendarWriteActions({ ...active, lifecycle: 'DELETED' }, both, false),
    ).toEqual([]);
  });

  it('根据结构化错误区分详情并发、确认并发及结果不确定', () => {
    expect(
      calendarProblem(failure(90_009, { reason: 'DETAIL_REVISION_CHANGED' })),
    ).toBe('detailStale');
    expect(
      calendarProblem(failure(90_009, { reason: 'HISTORY_CHANGED' })),
    ).toBe('stale');
    expect(
      calendarProblem(failure(90_008, { reason: 'CAMPUS_INACTIVE' })),
    ).toBe('inactive');
    expect(calendarProblem(failure(403))).toBe('forbidden');
    expect(calendarProblem(failure(500))).toBe('uncertain');
    expect(calendarProblem(new Error('network error'))).toBe('uncertain');
    expect(
      calendarFields(
        failure(90_001, { fieldErrors: { first: '无效选项', second: 4 } }),
      ),
    ).toEqual(['无效选项']);
  });
});
