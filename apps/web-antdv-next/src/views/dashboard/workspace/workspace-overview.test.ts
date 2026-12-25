import { describe, expect, it } from 'vitest';

import {
  billingRecordQuery,
  readAttendanceOverview,
  summarizeOverview,
  upcomingRange,
} from './workspace-overview';

describe('工作台', () => {
  it('无考勤范围时清空概况，服务故障仍可重试', async () => {
    const reject = (code: number) => () =>
      Promise.reject(
        Object.assign(new Error('考勤概况读取失败'), {
          response: { data: { code } },
        }),
      );
    await expect(readAttendanceOverview(reject(403), '1')).resolves.toBeNull();
    await expect(
      readAttendanceOverview(reject(500), '1'),
    ).rejects.toMatchObject({
      response: { data: { code: 500 } },
    });
  });

  it('计算合计到校率，未完成班级优先且零分母不算零率', async () => {
    const base = {
      campusId: '1',
      today: '2026-12-18',
      scope: 'CAMPUS' as const,
      calendarDay: {
        attendanceDay: true,
        date: '2026-12-18',
        remark: null,
        type: 'WORKING' as const,
      },
    };
    const read = () => Promise.resolve({ ...base, clazzes: [] });
    await expect(readAttendanceOverview(read, '2')).resolves.toBeNull();
    await expect(readAttendanceOverview(read, '1')).resolves.toMatchObject({
      campusId: '1',
    });
    const summary = {
      expectedCount: 30,
      leaveCount: 0,
      pendingCount: 0,
      presentCount: 30,
      unprocessedAbsenceCount: 0,
    };
    const result = summarizeOverview({
      ...base,
      clazzes: [
        { clazzId: '1', displayName: '一班', studentCount: 30, summary },
        {
          clazzId: '2',
          displayName: '二班',
          studentCount: 30,
          summary: { ...summary, presentCount: 26, pendingCount: 4 },
        },
      ],
    });
    expect(result).toMatchObject({
      rate: '93.3',
      pending: 4,
      unfinished: 1,
      students: 60,
    });
    expect(result.classes.map((row) => row.clazzId)).toEqual(['2', '1']);
    expect(summarizeOverview({ ...base, clazzes: [] }).rate).toBeUndefined();
  });
  it('按校区当地日生成流水和跨月校历查询', () => {
    expect(billingRecordQuery({ id: '5', today: '2026-12-30' })).toEqual({
      campus: '5',
      from: '2026-12-30',
      to: '2026-12-30',
      status: 'VALID',
    });
    expect(upcomingRange('2026-12-30')).toEqual({
      from: '2026-12-31',
      to: '2027-01-02',
    });
  });
});
