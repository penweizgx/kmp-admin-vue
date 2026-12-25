import type {
  StudentAttendanceContext,
  StudentAttendanceGateway,
} from './useStudentMonthAttendance';

import { effectScope, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { useStudentMonthAttendance } from './useStudentMonthAttendance';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, reject, resolve };
}

const context: StudentAttendanceContext = {
  campusId: '10',
  studentId: '30',
  tenantId: '1',
  today: '2026-12-01',
};
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
const ready = { days: [], kind: 'ready' as const };

function setup(gateway: StudentAttendanceGateway, initial = context) {
  const source = ref<StudentAttendanceContext | undefined>(initial);
  const scope = effectScope();
  const host = scope.run(() => useStudentMonthAttendance(source, gateway));
  if (!host) throw new Error('未创建考勤作用域');
  return { host, scope, source };
}

describe('学生月考勤宿主编排', () => {
  it('从服务端校区当地日期初始化，显式初始月份优先', async () => {
    const load = vi.fn().mockResolvedValue(ready);
    const first = setup({ load });
    expect(first.host.month.value).toBe('2026-12');
    expect(load.mock.calls[0]?.[0]).toMatchObject({
      month: '2026-12',
      studentId: '30',
    });
    const second = setup({ load }, { ...context, initialMonth: '2025-02' });
    expect(second.host.month.value).toBe('2025-02');
    first.scope.stop();
    second.scope.stop();
    await flush();
  });

  it('切月时失效旧成功，清除单日选择并校验自然日', async () => {
    const pending =
      deferred<Awaited<ReturnType<StudentAttendanceGateway['load']>>>();
    const load = vi
      .fn()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ kind: 'empty' });
    const { host, scope } = setup({ load });
    host.selectDate('2026-12-25');
    host.selectDate('2026-11-25');
    expect(host.selectedDate.value).toBe('2026-12-25');
    host.selectMonth('2026-02');
    expect(host.selectedDate.value).toBeUndefined();
    host.selectDate('2026-02-30');
    expect(host.selectedDate.value).toBeUndefined();
    await flush();
    pending.resolve(ready);
    await flush();
    expect(host.state.value.kind).toBe('empty');
    host.selectMonth('bad');
    expect(load).toHaveBeenCalledTimes(2);
    scope.stop();
  });

  it('同范围刷新只接受最新请求，旧失败不能破坏新状态', async () => {
    const old =
      deferred<Awaited<ReturnType<StudentAttendanceGateway['load']>>>();
    const current =
      deferred<Awaited<ReturnType<StudentAttendanceGateway['load']>>>();
    const load = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const { host, scope } = setup({ load });
    const refresh = host.reload();
    old.reject(new Error('旧失败'));
    await flush();
    expect(host.state.value.kind).toBe('loading');
    current.resolve(ready);
    await refresh;
    expect(host.state.value.kind).toBe('ready');
    scope.stop();
  });

  it('切学生后再切回也不会接受第一次查询的结果', async () => {
    const first =
      deferred<Awaited<ReturnType<StudentAttendanceGateway['load']>>>();
    const load = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ kind: 'forbidden' });
    const { host, scope, source } = setup({ load });
    host.selectMonth('2026-11');
    source.value = { ...context, studentId: '31' };
    source.value = { ...context };
    await flush();
    first.resolve(ready);
    await flush();
    expect(host.state.value.kind).toBe('forbidden');
    expect(host.month.value).toBe('2026-12');
    scope.stop();
  });

  it('档案与名册抽屉独立保存月份和错误，单个入口可重试', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('档案考勤失败'))
      .mockResolvedValue(ready);
    const profile = setup({ load });
    const drawer = setup({ load });
    await flush();
    expect(profile.host.state.value).toEqual({
      kind: 'error',
      message: '档案考勤失败',
    });
    expect(drawer.host.state.value.kind).toBe('ready');
    drawer.host.selectMonth('2026-10');
    expect(profile.host.month.value).toBe('2026-12');
    await profile.host.reload();
    expect(profile.host.state.value.kind).toBe('ready');
    expect(drawer.host.month.value).toBe('2026-10');
    profile.scope.stop();
    drawer.scope.stop();
  });

  it('校区跨日刷新保留用户正在浏览的历史月份和日期', async () => {
    const load = vi.fn().mockResolvedValue(ready);
    const { host, scope, source } = setup({ load });
    host.selectMonth('2026-10');
    host.selectDate('2026-10-15');
    source.value = { ...context, today: '2026-12-02' };
    await flush();
    expect(host.month.value).toBe('2026-10');
    expect(host.selectedDate.value).toBe('2026-10-15');
    expect(load.mock.lastCall?.[0].month).toBe('2026-10');
    scope.stop();
    host.selectDate('2026-10-16');
    expect(host.selectedDate.value).toBe('2026-10-15');
  });

  it('清空校区上下文和销毁均失效在途请求', async () => {
    const pending =
      deferred<Awaited<ReturnType<StudentAttendanceGateway['load']>>>();
    const load = vi.fn().mockReturnValue(pending.promise);
    const { host, scope, source } = setup({ load });
    source.value = undefined;
    pending.resolve(ready);
    await flush();
    expect(host.state.value.kind).toBe('empty');
    expect(host.month.value).toBe('');
    scope.stop();
    await host.reload();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
