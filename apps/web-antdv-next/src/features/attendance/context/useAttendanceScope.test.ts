import type {
  AttendanceScopeContext,
  AttendanceScopeData,
  AttendanceScopeGateway,
} from './useAttendanceScope';

import { effectScope, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { useDailyAttendanceRoster } from '../daily-roster/useDailyAttendanceRoster';
import { useStudentMonthAttendance } from '../student-month/useStudentMonthAttendance';
import { useAttendanceScope } from './useAttendanceScope';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, reject, resolve };
}

const context: AttendanceScopeContext = {
  campusId: '10',
  identityKey: 'account-1',
  tenantId: '1',
};
const data: AttendanceScopeData = {
  campusId: '10',
  clazzes: [
    { clazzId: '20', closed: false, displayName: '当前班' },
    { clazzId: '21', closed: true, displayName: '历史班' },
  ],
  scope: 'CLAZZ',
  today: '2026-11-25',
};
const ready = (value = data) => ({ data: value, kind: 'ready' as const });
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

function setup(
  gateway: AttendanceScopeGateway,
  initial: AttendanceScopeContext | undefined = context,
) {
  const source = ref<AttendanceScopeContext | undefined>(initial);
  const scope = effectScope();
  const host = scope.run(() => useAttendanceScope(source, gateway));
  if (!host) throw new Error('未创建考勤范围');
  return { host, scope, source };
}

describe('考勤对象范围消费', () => {
  it('未解析、禁止、失败及合法空班级分别反馈', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ kind: 'forbidden' })
      .mockRejectedValueOnce(new Error('上游失败'))
      .mockResolvedValueOnce(ready({ ...data, clazzes: [], scope: 'CAMPUS' }));
    const { host, scope, source } = setup({ load });
    await flush();
    expect(host.status.value).toBe('forbidden');
    await host.reload();
    expect(host.status.value).toBe('error');
    await host.reload();
    expect(host.status.value).toBe('ready');
    expect(host.clazzOptions.value).toEqual([]);
    expect(host.dailyQuery.value).toBeUndefined();
    source.value = undefined;
    expect(host.status.value).toBe('unresolved');
    expect(host.error.value).toBeUndefined();
    await host.reload();
    expect(load).toHaveBeenCalledTimes(3);
    scope.stop();
  });

  it('只使用服务端班级列表，校区模式也不能补造其他班级或排除历史班', async () => {
    const { host, scope } = setup({
      load: vi.fn().mockResolvedValue(ready({ ...data, scope: 'CAMPUS' })),
    });
    await flush();
    expect(host.clazzOptions.value).toEqual(data.clazzes);
    host.selectClazz('21');
    host.selectDate('2024-02-29');
    expect(host.dailyQuery.value).toEqual({
      campusId: '10',
      clazzId: '21',
      date: '2024-02-29',
      tenantId: '1',
    });
    host.openStudent('30');
    expect(host.studentContext.value).toMatchObject({
      clazzId: '21',
      initialMonth: '2024-02',
      studentId: '30',
    });
    host.selectClazz('999');
    expect(host.clazzId.value).toBeUndefined();
    expect(host.studentContext.value).toBeUndefined();
    expect(host.studentId.value).toBeUndefined();
    scope.stop();
  });

  it('选择无效日期清空日请求和详情，不把浏览器日期作为回退', async () => {
    const { host, scope } = setup({ load: vi.fn().mockResolvedValue(ready()) });
    await flush();
    host.selectClazz('20');
    expect(host.date.value).toBe('2026-11-25');
    host.openStudent('30');
    host.selectDate('2026-02-30');
    host.openStudent('30');
    expect(host.studentId.value).toBeUndefined();
    expect(host.dailyQuery.value).toBeUndefined();
    expect(host.studentContext.value).toBeUndefined();
    scope.stop();
  });

  it('无效路由定位清除已有有效目标，不遗留旧名册或学生上下文', async () => {
    const { host, scope } = setup({ load: vi.fn().mockResolvedValue(ready()) });
    await flush();
    expect(
      host.selectLocation({
        campusId: '10',
        clazzId: '20',
        date: '2026-11-25',
      }),
    ).toBe(true);
    host.openStudent('30');
    expect(host.dailyQuery.value).toBeDefined();
    expect(
      host.selectLocation({
        campusId: '11',
        clazzId: '20',
        date: '2026-11-25',
      }),
    ).toBe(false);
    expect(host.dailyQuery.value).toBeUndefined();
    expect(host.studentContext.value).toBeUndefined();
    scope.stop();
  });

  it('返回跨校区数据或无效当地日期明确失败，不接受为授权范围', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(ready({ ...data, campusId: '11' }))
      .mockResolvedValueOnce(ready({ ...data, today: '2026-02-30' }));
    const { host, scope } = setup({ load });
    await flush();
    expect(host.status.value).toBe('error');
    expect(host.clazzOptions.value).toEqual([]);
    await host.reload();
    expect(host.status.value).toBe('error');
    scope.stop();
  });

  it('同租户校区切换身份也会立即作废范围，切回不接受第一次旧请求', async () => {
    const old = deferred<Awaited<ReturnType<AttendanceScopeGateway['load']>>>();
    const load = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue(ready({ ...data, clazzes: [] }));
    const { host, scope, source } = setup({ load });
    source.value = { ...context, identityKey: 'account-2' };
    source.value = { ...context };
    await flush();
    old.resolve(ready());
    await flush();
    expect(host.clazzOptions.value).toEqual([]);
    expect(load).toHaveBeenCalledTimes(3);
    expect(load.mock.lastCall?.[0]).toEqual({ campusId: '10', tenantId: '1' });
    scope.stop();
  });

  it('连续刷新旧失败不覆盖新范围，刷新期间不能继续使用旧选择', async () => {
    const old = deferred<Awaited<ReturnType<AttendanceScopeGateway['load']>>>();
    const current =
      deferred<Awaited<ReturnType<AttendanceScopeGateway['load']>>>();
    const load = vi
      .fn()
      .mockResolvedValueOnce(ready())
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const { host, scope } = setup({ load });
    await flush();
    host.selectClazz('20');
    host.openStudent('30');
    const first = host.reload();
    expect(host.dailyQuery.value).toBeUndefined();
    expect(host.studentContext.value).toBeUndefined();
    const second = host.reload();
    old.reject(new Error('旧失败'));
    await first;
    expect(host.status.value).toBe('loading');
    current.resolve(ready());
    await second;
    expect(host.status.value).toBe('ready');
    expect(host.error.value).toBeUndefined();
    expect(host.clazzId.value).toBeUndefined();
    scope.stop();
  });

  it('范围失效联动日名册和学生月查询，旧结果与服务端禁止动作均不会被放行', async () => {
    const source = ref<AttendanceScopeContext | undefined>(context);
    const scope = effectScope();
    const pendingMonth = deferred<{ days: []; kind: 'ready' }>();
    const pendingBatch = deferred<[]>();
    const checkIn = vi.fn().mockReturnValue(pendingBatch.promise);
    const monthLoad = vi.fn().mockReturnValue(pendingMonth.promise);
    const hosts = scope.run(() => {
      const access = useAttendanceScope(source, {
        load: vi.fn().mockResolvedValue(ready()),
      });
      const daily = useDailyAttendanceRoster(
        access.dailyQuery,
        {
          checkIn,
          load: vi.fn().mockResolvedValue({
            data: {
              attendanceDay: true,
              rows: [
                {
                  actions: [{ action: 'checkIn', allowed: true }],
                  name: '甲',
                  status: 'pending',
                  studentId: '30',
                },
                {
                  actions: [{ action: 'checkIn', allowed: false }],
                  name: '乙',
                  status: 'pending',
                  studentId: '31',
                },
              ],
            },
            kind: 'ready',
          }),
        },
        () => 'command',
      );
      const month = useStudentMonthAttendance(access.studentContext, {
        load: monthLoad,
      });
      return { access, daily, month };
    });
    if (!hosts) throw new Error('未创建考勤宿主');
    await flush();
    hosts.access.selectClazz('20');
    await flush();
    hosts.access.openStudent('30');
    hosts.daily.selectStudents(['30', '31']);
    const submission = hosts.daily.checkIn();
    expect(checkIn.mock.lastCall?.[1]).toEqual([
      { commandId: 'command', studentId: '30' },
    ]);
    source.value = { ...context, campusId: '11' };
    expect(hosts.daily.selectedStudentIds.value).toEqual([]);
    expect(hosts.daily.data.value).toBeUndefined();
    expect(hosts.month.state.value.kind).toBe('empty');
    pendingBatch.resolve([]);
    pendingMonth.resolve({ days: [], kind: 'ready' });
    await submission;
    await flush();
    expect(hosts.daily.batchResult.value).toEqual([]);
    expect(hosts.month.state.value.kind).toBe('empty');
    scope.stop();
  });

  it('卸载后旧范围不再写回，选择和重新查询也不生效', async () => {
    const pending =
      deferred<Awaited<ReturnType<AttendanceScopeGateway['load']>>>();
    const load = vi.fn().mockReturnValue(pending.promise);
    const { host, scope } = setup({ load });
    scope.stop();
    pending.resolve(ready());
    await flush();
    host.selectClazz('20');
    host.selectDate('2026-01-01');
    host.openStudent('30');
    await host.reload();
    expect(host.clazzOptions.value).toEqual([]);
    expect(host.clazzId.value).toBeUndefined();
    expect(host.studentId.value).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
