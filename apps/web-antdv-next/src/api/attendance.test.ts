import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  batchChangeAttendanceApi,
  changeAttendanceApi,
  getAttendanceAccessScopeApi,
  getAttendanceDailyRosterApi,
  getAttendanceHistoryApi,
  getAttendanceStudentMonthApi,
} from './attendance';

const requestClient = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('#/api/request', () => ({ requestClient }));

beforeEach(() => requestClient.get.mockReset());

describe('考勤授权范围客户端', () => {
  it('保留大整数校区标识，只请求只读范围端点', async () => {
    const data = {
      campusId: '9223372036854775807',
      clazzes: [],
      scope: 'CAMPUS',
      today: '2026-11-25',
    };
    requestClient.get.mockResolvedValueOnce(data);
    await expect(getAttendanceAccessScopeApi(data.campusId)).resolves.toBe(
      data,
    );
    expect(requestClient.get).toHaveBeenCalledExactlyOnceWith(
      '/attendance/access-scope?campusId=9223372036854775807',
    );
  });
});

describe('考勤 D2 客户端路径与字段', () => {
  it('默认校区由后端解析，不发空campusId或要求组织列表', async () => {
    requestClient.get.mockResolvedValue({});
    await getAttendanceAccessScopeApi();
    expect(requestClient.get).toHaveBeenCalledWith('/attendance/access-scope');
  });
  it('月查询不需要先猜班级，日志默认一基分页', async () => {
    requestClient.get.mockResolvedValue({});
    await getAttendanceDailyRosterApi('20', '10', '2026-11-25');
    expect(requestClient.get).toHaveBeenLastCalledWith(
      '/attendance/clazzes/20/daily-roster?campusId=10&date=2026-11-25',
    );
    await getAttendanceStudentMonthApi('30', '2026-11', '10');
    expect(requestClient.get).toHaveBeenLastCalledWith(
      '/attendance/students/30/months/2026-11?campusId=10',
    );
    await getAttendanceHistoryApi('30', {
      campusId: '10',
      fromDate: '2026-11-25',
      toDate: '2026-11-25',
    });
    expect(requestClient.get).toHaveBeenLastCalledWith(
      '/attendance/students/30/attendance-history?campusId=10&fromDate=2026-11-25&toDate=2026-11-25&page=1&size=20',
    );
  });
  it('单写零版本和批量独立命令透传，取消提交明确null备注', async () => {
    requestClient.post.mockResolvedValue({});
    const body = {
      action: 'CANCEL' as const,
      campusId: '10',
      commandId: 'one',
      expectedVersion: '0',
      reason: '误签',
      remark: null,
      studentId: '30',
    };
    await changeAttendanceApi('20', '2026-11-25', body);
    expect(requestClient.post).toHaveBeenLastCalledWith(
      '/attendance/clazzes/20/days/2026-11-25/recognitions/change',
      body,
    );
    const item = {
      action: 'SIGN_IN' as const,
      commandId: 'two',
      expectedVersion: null,
      reason: null,
      remark: null,
      studentId: '31',
    };
    await batchChangeAttendanceApi('20', '2026-11-25', '10', [item]);
    expect(requestClient.post).toHaveBeenLastCalledWith(
      '/attendance/clazzes/20/days/2026-11-25/recognitions/batch-change',
      { campusId: '10', items: [item] },
    );
  });
});
