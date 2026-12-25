import { effectScope, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import {
  attendanceChangeStale,
  useAttendanceChange,
} from './useAttendanceChange';

const target = {
  campusId: '10',
  clazzId: '20',
  date: '2026-11-25',
  expectedVersion: '0',
  name: '甲',
  studentId: '30',
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, reject, resolve };
}
function setup(commit = vi.fn().mockResolvedValue({})) {
  const scope = effectScope();
  const key = ref<string | undefined>('tenant-1');
  const saved = vi.fn();
  let command = 0;
  const host = scope.run(() =>
    useAttendanceChange(key, commit, saved, () => `command-${++command}`),
  );
  if (!host) throw new Error('未创建操作作用域');
  return { commit, host, key, saved, scope };
}

describe('日认定操作表单编排', () => {
  it('已有取消根也携带零版本，后三种动作要求原因且取消不提交新备注', async () => {
    const { commit, host, scope } = setup();
    host.open(target, 'CANCEL', '旧备注');
    await host.submit();
    expect(commit).not.toHaveBeenCalled();
    host.reason.value = '误签';
    await host.submit();
    expect(commit).toHaveBeenCalledWith(target, {
      action: 'CANCEL',
      campusId: '10',
      commandId: 'command-1',
      expectedVersion: '0',
      reason: '误签',
      remark: null,
      studentId: '30',
    });
    scope.stop();
  });

  it('网络失败重试复用完整命令，改变备注后生成新命令', async () => {
    const commit = vi.fn().mockRejectedValue(new Error('网络未知'));
    const { host, scope } = setup(commit);
    host.open({ ...target, expectedVersion: null }, 'SIGN_IN');
    host.remark.value = '已到';
    await host.submit();
    await host.submit();
    expect(commit.mock.calls[1]).toEqual(commit.mock.calls[0]);
    host.remark.value = '备注更正';
    await host.submit();
    expect(commit.mock.calls[2]?.[1].commandId).toBe('command-2');
    scope.stop();
  });

  it('范围切换清空草稿和提交状态，旧成功不触发新页面刷新', async () => {
    const pending = deferred<unknown>();
    const { host, key, saved, scope } = setup(
      vi.fn().mockReturnValue(pending.promise),
    );
    host.open(target, 'CORRECT', '前值');
    host.reason.value = '修正原因';
    const submission = host.submit();
    key.value = 'tenant-2';
    expect(host.target.value).toBeUndefined();
    expect(host.reason.value).toBe('');
    expect(host.submitting.value).toBe(false);
    pending.resolve({});
    await submission;
    expect(saved).not.toHaveBeenCalled();
    scope.stop();
  });

  it('提交中不重复写入，销毁后旧失败不回灌', async () => {
    const pending = deferred<unknown>();
    const { commit, host, scope } = setup(
      vi.fn().mockReturnValue(pending.promise),
    );
    host.open(target, 'SUPPLEMENT');
    host.reason.value = '补记';
    const first = host.submit();
    await host.submit();
    expect(commit).toHaveBeenCalledTimes(1);
    scope.stop();
    pending.reject(new Error('旧失败'));
    await first;
    expect(host.error.value).toBeUndefined();
  });
});

describe('日认定冲突的刷新判定', () => {
  it('版本冲突与日事实冲突要求刷新重开，其余失败保留原命令重试', () => {
    expect(attendanceChangeStale(90_009)).toBe(true);
    expect(attendanceChangeStale(60_004)).toBe(true);
    expect(attendanceChangeStale(60_011)).toBe(false);
    expect(attendanceChangeStale(60_003)).toBe(false);
    expect(attendanceChangeStale(undefined)).toBe(false);
  });
});
