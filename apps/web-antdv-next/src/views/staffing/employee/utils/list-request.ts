import type {
  EmployeePageResult,
  EmployeePageState,
} from '#/api/employee-utils';
import type { LatestRequestGate } from '#/utils/async-request';

import { clampEmployeePage, normalizeEmployeePage } from '#/api/employee-utils';

/** 服务端越界页最多回退并重取一次；所有状态写回受同一请求序号保护。 */
/**
 * 一次逻辑加载最多发几次请求：**2**（首次 + 越界夹紧后的重取一次）。
 *
 * 上界存在的意义是"不无限重试"：数据一直在变时，夹紧 → 重取 → 又越界是可能的，
 * 但用户要的是尽快看到一屏可信的结果，而不是把请求打到天荒地老。
 */
export const EMPLOYEE_LIST_MAX_ATTEMPTS = 2;

/**
 * 一次加载的三个写回口。
 *
 * ⚠️ **三个回调都只在"本次请求仍是最新"时被调用**——"只有最新请求能写状态"这条规则
 * 由 `loadEmployeeListPage` 统一执行，**不委托给调用方**：调用方忘了判一次，就又是一次
 * 静默覆盖。过期的请求连 `onSettled` 都不会拿到（否则 `loading` 会提前收掉）。
 */
export interface EmployeeListLoadHooks {
  /** 失败（网络 / 业务错误）；只有最新请求的失败会走到这里。 */
  onError: (error: unknown) => void;
  /** 成功：`page` 是**最终应当展示的页码**（可能因越界回退而与请求值不同）。 */
  onResult: (result: EmployeePageResult, page: number) => void;
  /** 收尾（成功与失败都走）——页面在这里收 `loading`。 */
  onSettled?: () => void;
}

/** `loadEmployeeListPage` 的入参。 */
export interface EmployeeListLoadOptions {
  /** 真正发请求的函数（页面传 `listEmployeesApi`，用例传可控的假实现）。 */
  fetchPage: (query: EmployeePageState) => Promise<EmployeePageResult>;
  /** 与页面共享的闸门（**同一个页面实例复用同一个闸门**，否则序号互不可见）。 */
  gate: LatestRequestGate;
  hooks: EmployeeListLoadHooks;
  /** 本次要取的页与筛选（`page` 必填：调用方已把界面状态拼好）。 */
  query: EmployeePageState & { page: number };
}

/** 一次加载的结果（供页面与用例断言）。 */
export interface EmployeeListLoadOutcome {
  /** 结果是否已交给调用方（`false` = 过期丢弃，或失败）。 */
  applied: boolean;
  /** 失败时的异常（仅最新请求的失败会回传）。 */
  error?: unknown;
  /** 最终应当展示的页码（越界时是夹紧后的页码）。 */
  page: number;
  /** 成功时的分页外壳读取结果。 */
  result?: EmployeePageResult;
  /**
   * 本次请求已被更新的一次取代 ⇒ 页面**一个状态都不许写**（含 `loading` / 错误态）。
   * `onResult` / `onError` / `onSettled` 一个都不会被调用，所以正常情况下页面无需再看它。
   */
  stale: boolean;
}

/** 轮内单次请求的结局。 */
type AttemptOutcome =
  | { kind: 'failed'; error: unknown }
  | { kind: 'ok'; result: EmployeePageResult }
  | { kind: 'stale' };

/**
 * 加载一页（**唯一**允许触发列表请求的入口）。
 *
 * 三件事，顺序固定：**开号 → 取数（最多两次）→ 只有最新一次能写回**。
 */
export async function loadEmployeeListPage(
  options: EmployeeListLoadOptions,
): Promise<EmployeeListLoadOutcome> {
  const { fetchPage, gate, hooks, query } = options;
  // 开号必须在**任何 await 之前**：否则两个"同时"发起的加载会拿到同一个序号
  const token = gate.begin();
  let page = normalizeEmployeePage(query.page);

  const fetchOnce = async (): Promise<AttemptOutcome> => {
    try {
      const result = await fetchPage({ ...query, page });
      if (!gate.isLatest(token)) return { kind: 'stale' };
      return { kind: 'ok', result };
    } catch (error) {
      // 过期的**失败**同样要丢掉：让它去写 loadFailed / 清空列表，就是在用旧请求的失败
      // 覆盖新请求（新请求可能正好是成功的）。
      if (!gate.isLatest(token)) return { kind: 'stale' };
      return { error, kind: 'failed' };
    }
  };

  const settle = (outcome: AttemptOutcome): EmployeeListLoadOutcome => {
    if (outcome.kind === 'stale') return { applied: false, page, stale: true };
    if (outcome.kind === 'failed') {
      hooks.onError(outcome.error);
      hooks.onSettled?.();
      return { applied: false, error: outcome.error, page, stale: false };
    }
    hooks.onResult(outcome.result, page);
    hooks.onSettled?.();
    return { applied: true, page, result: outcome.result, stale: false };
  };

  const first = await fetchOnce();
  if (first.kind !== 'ok') return settle(first);

  // 越界 ⇒ 夹回真实最后一页**再取一次**（就一次，见文件头第二节）
  const clamped = clampEmployeePage(page, first.result.totalPages);
  if (clamped === page) return settle(first);

  page = clamped;
  return settle(await fetchOnce());
}
