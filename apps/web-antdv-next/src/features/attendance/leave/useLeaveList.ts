import type { MaybeRefOrGetter } from 'vue';

import type { LeavePageResult } from '../../../api/attendance-leave-types';

import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';

import { createLatestRequest } from '../../../utils/async-request';

/**
 * 请假两个列表（申请 / 有效记录）的取数编排。
 *
 * 与日页同一口径：查询条件变化立即使旧请求失效，旧成功、旧失败都不得写回；
 * 失败保留上一页结果并暴露错误，页面据此显示"刷新重试"，**不把失败画成空列表**。
 * 分页由服务端负责（`page` 从 1 开始），本 composable 不做本地分页。
 *
 * `query` 为 `undefined`（可访问校区尚未解析）时清空数据、不发请求。
 */
export function useLeaveList<TQuery, TItem>(
  query: MaybeRefOrGetter<TQuery | undefined>,
  load: (query: TQuery, page: number) => Promise<LeavePageResult<TItem>>,
) {
  const request = createLatestRequest();
  const data = shallowRef<LeavePageResult<TItem>>();
  const status = ref<'error' | 'idle' | 'loading' | 'ready'>('idle');
  const error = shallowRef<unknown>();
  const page = ref(1);
  let disposed = false;
  const queryKey = computed(() => {
    const current = toValue(query);
    return current ? JSON.stringify(current) : undefined;
  });

  async function reload(target = page.value) {
    const current = toValue(query);
    if (!current || disposed) return;
    const next = Math.max(1, Math.trunc(target));
    page.value = next;
    status.value = 'loading';
    error.value = undefined;
    await request.run(() => load(current, next), {
      onError: (cause) => {
        error.value = cause;
        status.value = 'error';
      },
      onResult: (result) => {
        // 越界页（筛选后总数变少、或从详情返回时页码停在旧页）⇒ 回到最后一页重取。
        if (
          result.items.length === 0 &&
          result.totalPages > 0 &&
          next > result.totalPages
        ) {
          void reload(result.totalPages);
          return;
        }
        data.value = result;
        status.value = 'ready';
      },
    });
  }

  function changePage(next: number) {
    void reload(next);
  }

  function invalidate() {
    request.invalidate();
  }

  /** 筛选变化后从第 1 页重取（`reload` 保留给分页与刷新按钮）。 */
  function search() {
    void reload(1);
  }

  const stop = watch(
    queryKey,
    () => {
      request.invalidate();
      data.value = undefined;
      error.value = undefined;
      page.value = 1;
      status.value = 'idle';
      void reload(1);
    },
    { flush: 'sync', immediate: true },
  );

  onScopeDispose(() => {
    disposed = true;
    stop();
    request.invalidate();
  });

  return {
    changePage,
    data,
    error,
    invalidate,
    page,
    reload,
    search,
    status,
  };
}
