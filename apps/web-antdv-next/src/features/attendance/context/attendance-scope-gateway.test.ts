import { beforeEach, describe, expect, it, vi } from 'vitest';

import { attendanceScopeGateway } from './attendance-scope-gateway';

const getAttendanceAccessScopeApi = vi.hoisted(() => vi.fn());
vi.mock('#/api/attendance', () => ({ getAttendanceAccessScopeApi }));
vi.mock('#/api/types', async () => import('../../../api/types'));

beforeEach(() => getAttendanceAccessScopeApi.mockReset());

describe('考勤范围适配', () => {
  it('只把明确权限业务码转为禁止，不从错误文案判权限', async () => {
    getAttendanceAccessScopeApi.mockRejectedValueOnce({
      response: { data: { code: 403, data: null, msg: '无权' } },
    });
    await expect(
      attendanceScopeGateway.load({ tenantId: '1', campusId: '2' }),
    ).resolves.toEqual({ kind: 'forbidden' });
    const error = new Error('无权限');
    getAttendanceAccessScopeApi.mockRejectedValueOnce(error);
    await expect(
      attendanceScopeGateway.load({ tenantId: '1', campusId: '2' }),
    ).rejects.toBe(error);
  });

  it('上游失败不转为空范围，成功保留真实范围字段', async () => {
    const error = {
      response: { data: { code: 60_011, data: null }, status: 503 },
    };
    getAttendanceAccessScopeApi.mockRejectedValueOnce(error);
    await expect(
      attendanceScopeGateway.load({ tenantId: '1', campusId: '2' }),
    ).rejects.toBe(error);
    const data = {
      campusId: '2',
      clazzes: [{ clazzId: '3', closed: true, displayName: '历史班' }],
      scope: 'CLAZZ',
      today: '2026-11-25',
    };
    getAttendanceAccessScopeApi.mockResolvedValueOnce(data);
    await expect(
      attendanceScopeGateway.load({ tenantId: '1', campusId: '2' }),
    ).resolves.toEqual({ data, kind: 'ready' });
  });
});
