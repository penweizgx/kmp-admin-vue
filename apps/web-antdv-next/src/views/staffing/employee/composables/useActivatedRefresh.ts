import { onActivated, onDeactivated, onMounted } from 'vue';

/**
 * keepAlive 列表页拉取调度：首次挂载拉取一次，仅在 `onDeactivated` 离开后再返回时于 `onActivated` 补拉一次。
 * 兼容关闭 KeepAlive 与页签刷新；详见 docs/frontend/design-notes.md#util-activated-refresh
 * @param load 拉取函数（不 await）
 */
export function useActivatedRefresh(load: () => void): void {
  /** 本实例是否已经历过一次"离开"（`onDeactivated`）。 */
  let leftOnce = false;

  onMounted(load);

  onActivated(() => {
    // 首次激活与首次挂载是同一次进入：`onMounted` 已经拉过，这里必须让路（防双请求）
    if (!leftOnce) return;
    load();
  });

  onDeactivated(() => {
    leftOnce = true;
  });
}
