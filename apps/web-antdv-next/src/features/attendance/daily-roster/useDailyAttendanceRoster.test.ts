import type { DailyRosterStudent } from './model';
import type {
  DailyAttendanceGateway,
  DailyAttendanceQuery,
} from './useDailyAttendanceRoster';

import { effectScope, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { useDailyAttendanceRoster } from './useDailyAttendanceRoster';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, reject, resolve };
}

const query: DailyAttendanceQuery = {
  campusId: '10',
  clazzId: '20',
  date: '2026-11-25',
  tenantId: '1',
};
const students: DailyRosterStudent[] = [
  {
    actions: [{ action: 'checkIn', allowed: true }],
    name: '甲',
    status: 'pending',
    studentId: '30',
  },
  {
    actions: [{ action: 'checkIn', allowed: true }],
    name: '乙',
    status: 'pending',
    studentId: '31',
  },
  {
    actions: [{ action: 'checkIn', allowed: false }],
    name: '丙',
    status: 'present',
    studentId: '32',
  },
];
const ready = (rows = students) => ({
  data: { attendanceDay: true, rows },
  kind: 'ready' as const,
});
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

function setup(gateway: DailyAttendanceGateway, initial = query) {
  const source = ref<DailyAttendanceQuery | undefined>(initial);
  const scope = effectScope();
  let command = 0;
  const host = scope.run(() =>
    useDailyAttendanceRoster(
      source,
      gateway,
      () => `test-command-${++command}`,
    ),
  );
  if (!host) throw new Error('未创建考勤作用域');
  return { host, scope, source };
}

describe('日考勤宿主编排', () => {
  it('校区或租户切换立即清空旧选择及数据，旧成功不能结束新加载', async () => {
    const old = deferred<Awaited<ReturnType<DailyAttendanceGateway['load']>>>();
    const current =
      deferred<Awaited<ReturnType<DailyAttendanceGateway['load']>>>();
    const load = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const { host, scope, source } = setup({ checkIn: vi.fn(), load });
    source.value = { ...query, campusId: '11', tenantId: '2' };
    old.resolve(ready());
    await flush();
    expect(host.status.value).toBe('loading');
    expect(host.data.value).toBeUndefined();
    current.resolve(ready([]));
    await flush();
    expect(host.status.value).toBe('ready');
    expect(host.data.value?.rows).toEqual([]);
    expect(load.mock.calls[1]?.[0]).toEqual(source.value);
    scope.stop();
  });

  it('切换日期后旧失败不能覆盖新名册', async () => {
    const old = deferred<Awaited<ReturnType<DailyAttendanceGateway['load']>>>();
    const load = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(ready());
    const { host, scope, source } = setup({ checkIn: vi.fn(), load });
    source.value = { ...query, date: '2026-11-24' };
    await flush();
    old.reject(new Error('旧查询失败'));
    await flush();
    expect(host.status.value).toBe('ready');
    expect(host.error.value).toBeUndefined();
    scope.stop();
  });

  it('按可用动作筛选和去重，部分成功保留逐人回执并刷新名册', async () => {
    const checkIn = vi.fn().mockResolvedValue([
      { name: '甲', outcome: 'success', studentId: '30' },
      {
        name: '乙',
        outcome: 'failure',
        reason: '稍后重试',
        retryable: true,
        studentId: '31',
      },
    ]);
    const load = vi.fn().mockResolvedValue(ready());
    const { host, scope } = setup({ checkIn, load });
    await flush();
    host.selectStudents(['30', '30', '31', '32', '999']);
    expect(host.selectedStudentIds.value).toEqual(['30', '31']);
    await host.checkIn();
    await flush();
    expect(checkIn).toHaveBeenCalledExactlyOnceWith(query, [
      { commandId: 'test-command-1', studentId: '30' },
      { commandId: 'test-command-2', studentId: '31' },
    ]);
    expect(host.batchResult.value).toHaveLength(2);
    expect(host.selectedStudentIds.value).toEqual(['31']);
    expect(load).toHaveBeenCalledTimes(2);
    expect(host.submitting.value).toBe(false);
    checkIn.mockResolvedValueOnce([
      { name: '乙', outcome: 'success', studentId: '31' },
    ]);
    await host.checkIn(['31'], true);
    await flush();
    expect(checkIn).toHaveBeenLastCalledWith(query, [
      { commandId: 'test-command-2', studentId: '31' },
    ]);
    expect(host.batchResult.value.map((item) => item.studentId)).toEqual([
      '30',
      '31',
    ]);
    expect(host.selectedStudentIds.value).toEqual([]);
    scope.stop();
  });

  it('提交中拒绝重复操作，失败保留名册和选择供重试', async () => {
    const pending = deferred<never>();
    const checkIn = vi.fn().mockReturnValue(pending.promise);
    const { host, scope } = setup({
      checkIn,
      load: vi.fn().mockResolvedValue(ready()),
    });
    await flush();
    host.selectStudents(['30']);
    const first = host.checkIn();
    await host.checkIn();
    expect(checkIn).toHaveBeenCalledTimes(1);
    pending.reject(new Error('网络失败'));
    await first;
    expect(host.status.value).toBe('ready');
    expect(host.data.value?.rows).toHaveLength(3);
    expect(host.selectedStudentIds.value).toEqual(['30']);
    expect(host.submissionError.value).toEqual(new Error('网络失败'));
    await host.checkIn(['31']);
    expect(checkIn).toHaveBeenCalledTimes(1);
    expect(host.unresolvedIds.value).toEqual(['30']);
    checkIn.mockResolvedValueOnce([
      { name: '甲', outcome: 'success', studentId: '30' },
    ]);
    await host.checkIn();
    expect(checkIn.mock.calls[1]?.[1]).toEqual(checkIn.mock.calls[0]?.[1]);
    scope.stop();
  });

  it('切换班级后旧提交回执和收尾不影响新提交', async () => {
    const old =
      deferred<Awaited<ReturnType<DailyAttendanceGateway['checkIn']>>>();
    const current =
      deferred<Awaited<ReturnType<DailyAttendanceGateway['checkIn']>>>();
    const checkIn = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const load = vi.fn().mockResolvedValue(ready());
    const { host, scope, source } = setup({ checkIn, load });
    await flush();
    const first = host.checkIn(['30']);
    source.value = { ...query, clazzId: '21' };
    await flush();
    const second = host.checkIn(['31']);
    old.resolve([{ name: '甲', outcome: 'success', studentId: '30' }]);
    await first;
    expect(host.submitting.value).toBe(true);
    expect(host.batchResult.value).toEqual([]);
    expect(load).toHaveBeenCalledTimes(2);
    current.resolve([{ name: '乙', outcome: 'success', studentId: '31' }]);
    await second;
    expect(host.batchResult.value[0]?.studentId).toBe('31');
    scope.stop();
  });

  it('无权限与请求失败分别反馈，失去上下文后不发请求', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ kind: 'forbidden' })
      .mockRejectedValueOnce(new Error('上游失败'));
    const { host, scope, source } = setup({ checkIn: vi.fn(), load });
    await flush();
    expect(host.status.value).toBe('forbidden');
    await host.checkIn(['30']);
    expect(host.submitting.value).toBe(false);
    await host.reload();
    expect(host.status.value).toBe('error');
    source.value = undefined;
    expect(host.status.value).toBe('idle');
    expect(host.error.value).toBeUndefined();
    await host.reload();
    expect(load).toHaveBeenCalledTimes(2);
    scope.stop();
  });

  it('刷新无权限或失败时清除旧批量结果，不能保留旧冲突跳转', async () => {
    const checkIn = vi
      .fn()
      .mockResolvedValue([
        { name: '甲', outcome: 'failure', reason: '锁定', studentId: '30' },
      ]);
    const load = vi
      .fn()
      .mockResolvedValueOnce(ready())
      .mockResolvedValueOnce({ kind: 'forbidden' });
    const { host, scope } = setup({ checkIn, load });
    await flush();
    await host.checkIn(['30']);
    await flush();
    expect(host.status.value).toBe('forbidden');
    expect(host.batchResult.value).toEqual([]);
    load
      .mockResolvedValueOnce(ready())
      .mockRejectedValueOnce(new Error('失败'));
    await host.reload();
    await host.checkIn(['30']);
    await flush();
    expect(host.status.value).toBe('error');
    expect(host.batchResult.value).toEqual([]);
    scope.stop();
  });

  it('销毁后在途结果不再写回，也不能手动重载', async () => {
    const pending =
      deferred<Awaited<ReturnType<DailyAttendanceGateway['load']>>>();
    const load = vi.fn().mockReturnValue(pending.promise);
    const { host, scope } = setup({ checkIn: vi.fn(), load });
    scope.stop();
    pending.resolve(ready());
    await flush();
    expect(host.data.value).toBeUndefined();
    await host.reload();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
