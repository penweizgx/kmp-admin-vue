import type { ClassMonthMatrixInput } from './model';

import { describe, expect, it } from 'vitest';

import { buildClassMonthMatrix } from './model';

describe('buildClassMonthMatrix', () => {
  it('按应考勤日期建列并将调班、入校事件留在真实日期', () => {
    const input: ClassMonthMatrixInput = {
      attendanceDates: ['2026-11-16', '2026-11-12'],
      month: '2026-11',
      status: 'pendingArchive',
      students: [
        {
          archiveStatus: 'archived',
          days: [
            { canViewDetails: true, date: '2026-11-12', status: 'present' },
            { canViewDetails: true, date: '2026-11-13', status: 'present' },
          ],
          events: [
            { date: '2026-11-12', kind: 'entered' },
            { date: '2026-11-12', kind: 'transferredIn' },
            { date: '2026-11-15', kind: 'transferredOut' },
            { date: '2026-11-16', kind: 'left' },
          ],
          id: '9223372036854775807',
          name: '学生甲',
        },
      ],
    };

    const view = buildClassMonthMatrix(input);

    expect(input.attendanceDates).toEqual(['2026-11-16', '2026-11-12']);
    expect(view.columns).toEqual([
      { date: '2026-11-12', day: 12, weekday: '周四' },
      { date: '2026-11-16', day: 16, weekday: '周一' },
    ]);
    expect(view.rows).toEqual([
      {
        archiveStatus: 'archived',
        cells: [
          {
            date: '2026-11-12',
            day: {
              canViewDetails: true,
              date: '2026-11-12',
              status: 'present',
            },
            events: [
              { date: '2026-11-12', kind: 'entered' },
              { date: '2026-11-12', kind: 'transferredIn' },
            ],
          },
          {
            date: '2026-11-16',
            day: undefined,
            events: [{ date: '2026-11-16', kind: 'left' }],
          },
        ],
        id: '9223372036854775807',
        name: '学生甲',
        otherEvents: [{ date: '2026-11-15', kind: 'transferredOut' }],
      },
    ]);
  });

  it('在零应考勤日时保留学生行、归档状态及学籍事件', () => {
    const event = { date: '2026-02-01', kind: 'transferredIn' } as const;
    const view = buildClassMonthMatrix({
      attendanceDates: [],
      month: '2026-02',
      status: 'noAttendanceDays',
      students: [
        {
          archiveStatus: 'unarchived',
          days: [],
          events: [event],
          id: '1',
          name: '学生乙',
        },
      ],
    });

    expect(view.columns).toEqual([]);
    expect(view.rows).toEqual([
      {
        archiveStatus: 'unarchived',
        cells: [],
        id: '1',
        name: '学生乙',
        otherEvents: [event],
      },
    ]);
  });

  it('在同月标题状态下保留每个学生单独的归档及日详情状态', () => {
    const view = buildClassMonthMatrix({
      attendanceDates: ['2026-11-12'],
      month: '2026-11',
      status: 'inProgress',
      students: [
        {
          archiveStatus: 'archived',
          days: [
            { canViewDetails: false, date: '2026-11-12', status: 'suspension' },
          ],
          events: [],
          id: '1',
          name: '学生甲',
        },
        {
          archiveStatus: 'reopened',
          days: [
            {
              canViewDetails: true,
              date: '2026-11-12',
              status: 'unprocessedAbsence',
            },
          ],
          events: [],
          id: '2',
          name: '学生乙',
        },
      ],
    });

    expect(view.status).toBe('inProgress');
    expect(view.rows.map((row) => row.archiveStatus)).toEqual([
      'archived',
      'reopened',
    ]);
    expect(view.rows.map((row) => row.cells[0]?.day?.canViewDetails)).toEqual([
      false,
      true,
    ]);
    expect(view.rows.map((row) => row.cells[0]?.day?.status)).toEqual([
      'suspension',
      'unprocessedAbsence',
    ]);
  });
});
