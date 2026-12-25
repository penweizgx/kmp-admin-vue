import type {
  EmployeePageResult,
  EmployeePageState,
  EmployeeView,
} from '#/api/employee-utils';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createDebouncedRunner,
  createLatestRequestGate,
  SEARCH_DEBOUNCE_MS as EMPLOYEE_KEYWORD_DEBOUNCE_MS,
} from '../../../../utils/async-request';
import {
  EMPLOYEE_LIST_MAX_ATTEMPTS,
  loadEmployeeListPage,
} from './list-request';

/**
 * 列表取数调度的三类用例：**请求序号闸门（竞态）** / 越界页回退 / 关键字防抖。
 *
 * ## 为什么竞态用例要"手工控制两次响应的到达顺序"
 *
 * 真机上"先发后到"是概率事件（取决于网络与会话池），用真实计时器去碰它只会得到一条
 * **不稳定**的用例。这里让每次 `fetchPage` 返回一个**由用例自己 resolve 的 promise**，
 * 于是"哪一次先到"变成**完全确定**的输入——这正是要证的那条规则：
 * **只有最新一次请求能写状态**。
 */

/** 手工控制的 promise（"什么时候到"由用例决定）。 */
interface Deferred<T> {
  promise: Promise<T>;
  reject: (reason?: unknown) => void;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let reject!: (reason?: unknown) => void;
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res, rej) => {
    reject = rej;
    resolve = res;
  });
  return { promise, reject, resolve };
}

/** 只用到 `name`：断言的对象是"哪一批行被写回"，不是行的形状。 */
function rows(names: string[]): EmployeeView[] {
  return names.map((name) => ({ name }) as EmployeeView);
}

function pageResult(
  names: string[],
  overrides: Partial<EmployeePageResult> = {},
): EmployeePageResult {
  return {
    items: rows(names),
    page: 1,
    size: 20,
    total: String(names.length),
    totalNumber: names.length,
    totalPages: 1,
    ...overrides,
  };
}

/** 一个"假页面"：一个列表 + 一个闸门，与真实 `index.vue` 的持有方式一致。 */
function fakePage() {
  const applied: string[][] = [];
  const errors: unknown[] = [];
  let settled = 0;
  let visible: string[] = [];
  let visiblePage = 1;

  // 不加类型标注：回调参数自己标，形状由 `loadEmployeeListPage` 的入参类型保证
  const hooks = {
    onError: (error: unknown) => {
      errors.push(error);
    },
    onResult: (result: EmployeePageResult, page: number) => {
      applied.push(result.items.map((item) => item.name));
      visible = result.items.map((item) => item.name);
      visiblePage = page;
    },
    onSettled: () => {
      settled += 1;
    },
  };

  return {
    applied,
    errors,
    gate: createLatestRequestGate(),
    hooks,
    get settled(): number {
      return settled;
    },
    get visible(): string[] {
      return visible;
    },
    get visiblePage(): number {
      return visiblePage;
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('列表取数：请求序号闸门', () => {
  it('号是单调递增的，只有最后一次开的号仍然有效', () => {
    const gate = createLatestRequestGate();
    const first = gate.begin();
    expect(gate.isLatest(first)).toBe(true);

    const second = gate.begin();
    // ⚠️ 开新号**立刻**让旧号作废：哪怕新请求是另一条路径（改筛选）发起的
    expect(gate.isLatest(first)).toBe(false);
    expect(gate.isLatest(second)).toBe(true);

    const third = gate.begin();
    expect(gate.isLatest(second)).toBe(false);
    expect(gate.isLatest(third)).toBe(true);
  });

  it('先发后到：旧关键字的响应晚到时不覆盖新关键字的结果（三个写回口一个都不碰）', async () => {
    const page = fakePage();
    const calls: string[] = [];
    const pending = new Map<string, Deferred<EmployeePageResult>>();

    const fetchPage = (query: EmployeePageState) => {
      const keyword = query.keyword ?? '';
      calls.push(keyword);
      const waiting = deferred<EmployeePageResult>();
      pending.set(keyword, waiting);
      return waiting.promise;
    };

    // 用户敲 `张`（先发）→ 300ms 防抖还没停手又敲成 `李四`（后发）
    const older = loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { keyword: '张', page: 1 },
    });
    const newer = loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { keyword: '李四', page: 1 },
    });
    expect(calls).toEqual(['张', '李四']);

    // 后发的先到 ⇒ 界面显示"李四"那批
    pending.get('李四')?.resolve(pageResult(['李四']));
    await expect(newer).resolves.toMatchObject({ applied: true, stale: false });
    expect(page.visible).toEqual(['李四']);

    // 先发的后到 ⇒ **必须被丢弃**：输入框里是"李四"，表里也必须是"李四"
    pending.get('张')?.resolve(pageResult(['张三']));
    const olderOutcome = await older;
    expect(olderOutcome).toMatchObject({ applied: false, stale: true });
    expect(page.visible).toEqual(['李四']);
    expect(page.applied).toEqual([['李四']]);
    // 过期的响应连 onSettled 都不许拿到：否则 loading 会在新请求还在飞时就收掉
    expect(page.settled).toBe(1);
  });

  it('先发后错：旧请求的失败不许把界面切成"加载失败"', async () => {
    const page = fakePage();
    const pending: Array<Deferred<EmployeePageResult>> = [];
    const fetchPage = () => {
      const waiting = deferred<EmployeePageResult>();
      pending.push(waiting);
      return waiting.promise;
    };

    const older = loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { keyword: '张', page: 1 },
    });
    const newer = loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { keyword: '李四', page: 1 },
    });

    pending[1]?.resolve(pageResult(['李四']));
    pending[0]?.reject(new Error('Network Error'));

    await expect(newer).resolves.toMatchObject({ applied: true });
    await expect(older).resolves.toMatchObject({ applied: false, stale: true });
    // 过期那次 reject 被吞掉：既没有 onError（红条），也没有多余的 onSettled
    expect(page.errors).toEqual([]);
    expect(page.visible).toEqual(['李四']);
    expect(page.settled).toBe(1);
  });

  it('最新一次请求的失败会照常写回（不是"所有失败都吞掉"）', async () => {
    const page = fakePage();
    const failure = new Error('Network Error');
    const outcome = await loadEmployeeListPage({
      fetchPage: () => Promise.reject(failure),
      gate: page.gate,
      hooks: page.hooks,
      query: { page: 2 },
    });

    expect(outcome).toMatchObject({ applied: false, stale: false });
    expect(outcome.error).toBe(failure);
    expect(page.errors).toEqual([failure]);
    expect(page.settled).toBe(1);
  });
});

describe('列表取数：越界页回退', () => {
  it('越界时夹回真实最后一页再取一次，且最终页码是夹紧后的页码', async () => {
    const page = fakePage();
    const asked: number[] = [];
    const fetchPage = (query: EmployeePageState) => {
      asked.push(query.page ?? 0);
      // 第 3 页越界（后端回 `200 + items: []` + 真实 total/totalPages，page 原值回显）
      return Promise.resolve(
        query.page === 3
          ? pageResult([], {
              page: 3,
              total: '4',
              totalNumber: 4,
              totalPages: 1,
            })
          : pageResult(['张三'], {
              page: 1,
              total: '4',
              totalNumber: 4,
              totalPages: 1,
            }),
      );
    };

    const outcome = await loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { page: 3 },
    });

    expect(asked).toEqual([3, 1]);
    expect(outcome).toMatchObject({ applied: true, page: 1, stale: false });
    expect(page.visible).toEqual(['张三']);
    expect(page.visiblePage).toBe(1);
  });

  it('页码有效时只发一次请求（回退不是每次都走）', async () => {
    const page = fakePage();
    let calls = 0;
    const outcome = await loadEmployeeListPage({
      fetchPage: () => {
        calls += 1;
        return Promise.resolve(pageResult(['张三'], { totalPages: 7 }));
      },
      gate: page.gate,
      hooks: page.hooks,
      query: { page: 2 },
    });

    expect(calls).toBe(1);
    expect(outcome).toMatchObject({ applied: true, page: 2 });
  });

  it('重取后仍越界时不再发第三次请求，也不再把页码指到一个从未取过的页', async () => {
    const page = fakePage();
    const asked: number[] = [];
    const fetchPage = (query: EmployeePageState) => {
      asked.push(query.page ?? 0);
      // 第 3 页说"最后一页是 1"，夹回第 1 页后又变成"最后一页是 0"（数据在两次请求之间被清空）
      return Promise.resolve(
        pageResult([], {
          page: query.page,
          total: '0',
          totalNumber: 0,
          totalPages: 0,
        }),
      );
    };

    const outcome = await loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { page: 3 },
    });

    expect(EMPLOYEE_LIST_MAX_ATTEMPTS).toBe(2);
    expect(asked).toEqual([3, 1]);
    // 第二轮仍对不上 ⇒ 就停在这一轮实际取过的第 1 页（不写成 clamp 出来的 1 之外的值）
    expect(outcome).toMatchObject({ applied: true, page: 1 });
    expect(page.visible).toEqual([]);
  });

  it('越界回退的那一次请求同样是"最新请求"，过期时整体丢弃（含已夹紧的页码）', async () => {
    const page = fakePage();
    const pending: Array<Deferred<EmployeePageResult>> = [];
    const fetchPage = () => {
      const waiting = deferred<EmployeePageResult>();
      pending.push(waiting);
      return waiting.promise;
    };

    const clamped = loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { page: 3 },
    });
    // 第一次响应说第 3 页越界 ⇒ 会夹回第 1 页再取一次（第 2 个 pending）
    pending[0]?.resolve(
      pageResult([], { page: 3, total: '0', totalNumber: 0, totalPages: 0 }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(pending).toHaveLength(2);

    // 此时用户改了关键字 ⇒ 新请求开新号，正在进行的那一轮整体作废
    const newer = loadEmployeeListPage({
      fetchPage,
      gate: page.gate,
      hooks: page.hooks,
      query: { keyword: '李四', page: 1 },
    });
    pending[2]?.resolve(pageResult(['李四']));
    pending[1]?.resolve(pageResult(['张三']));

    await expect(newer).resolves.toMatchObject({ applied: true });
    await expect(clamped).resolves.toMatchObject({
      applied: false,
      stale: true,
    });
    expect(page.visible).toEqual(['李四']);
  });
});

describe('列表取数：关键字防抖', () => {
  it('停手 300ms 才真的触发，且连续输入只跑最后一次', () => {
    vi.useFakeTimers();
    const runs: string[] = [];
    let typed = '';
    const runner = createDebouncedRunner(() => runs.push(typed));

    expect(EMPLOYEE_KEYWORD_DEBOUNCE_MS).toBe(300);
    expect(runner).toHaveProperty('schedule');

    typed = '张';
    runner.schedule();
    vi.advanceTimersByTime(200);
    typed = '张三';
    runner.schedule();
    vi.advanceTimersByTime(299);
    expect(runs).toEqual([]); // 还在打字窗口内（299ms < 300ms）

    vi.advanceTimersByTime(1);
    // 只跑最后那一次，且读到的是**触发时**的输入（不是 schedule 时的快照）
    expect(runs).toEqual(['张三']);
  });

  it('取消之后不再触发（组件卸载 / 立刻重新加载时用）', () => {
    vi.useFakeTimers();
    let runs = 0;
    const runner = createDebouncedRunner(() => {
      runs += 1;
    });

    runner.schedule();
    runner.cancel();
    vi.advanceTimersByTime(EMPLOYEE_KEYWORD_DEBOUNCE_MS * 2);
    expect(runs).toBe(0);

    runner.schedule();
    vi.advanceTimersByTime(EMPLOYEE_KEYWORD_DEBOUNCE_MS);
    expect(runs).toBe(1);
  });
});
