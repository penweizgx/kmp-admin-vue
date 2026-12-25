import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDebouncedRunner, createLatestRequest } from './async-request';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

afterEach(() => vi.useRealTimers());

describe('请求状态写回', () => {
  it('旧成功不能覆盖新结果或提前结束新请求', async () => {
    const request = createLatestRequest();
    const old = deferred<string>();
    const current = deferred<string>();
    const result = vi.fn();
    const settled = vi.fn();
    const first = request.run(() => old.promise, {
      onResult: result,
      onSettled: settled,
    });
    const second = request.run(() => current.promise, {
      onResult: result,
      onSettled: settled,
    });
    old.resolve('old');
    await first;
    expect(result).not.toHaveBeenCalled();
    expect(settled).not.toHaveBeenCalled();
    current.resolve('new');
    await second;
    expect(result).toHaveBeenCalledExactlyOnceWith('new');
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('旧失败不能覆盖新的成功状态', async () => {
    const request = createLatestRequest();
    const old = deferred<string>();
    const onError = vi.fn();
    const first = request.run(() => old.promise, {
      onResult: vi.fn(),
      onError,
    });
    await request.run(async () => 'new', { onResult: vi.fn() });
    old.reject(new Error('old error'));
    await first;
    expect(onError).not.toHaveBeenCalled();
  });

  it('防抖期间立即失效旧请求，停手后只发送最新查询', async () => {
    vi.useFakeTimers();
    const request = createLatestRequest();
    const old = deferred<string>();
    const onResult = vi.fn();
    const first = request.run(() => old.promise, { onResult });
    let keyword = 'a';
    const fetch = vi.fn(async () => keyword);
    const debounced = createDebouncedRunner(() => {
      void request.run(fetch, { onResult });
    });
    request.invalidate();
    keyword = 'b';
    debounced.schedule();
    old.resolve('a');
    await first;
    expect(onResult).not.toHaveBeenCalled();
    keyword = 'bc';
    debounced.schedule();
    await vi.advanceTimersByTimeAsync(300);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledExactlyOnceWith('bc');
  });
});
