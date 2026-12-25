import { computed, ref } from 'vue';

import { useAccessStore, useUserStore } from '@vben/stores';

const revision = ref(0);

export function usePendingBillingReceipts(campus: () => string) {
  const access = useAccessStore();
  const user = useUserStore();
  const storageKey = computed(() =>
    JSON.stringify([
      'billing.pendingReceipts',
      access.currentTenantId,
      user.userInfo?.userId,
      campus(),
    ]),
  );

  const storageFailed = ref(false);
  function read(key: string): string[] {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
      storageFailed.value = !Array.isArray(value);
      return Array.isArray(value)
        ? value.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      storageFailed.value = true;
      return [];
    }
  }

  function update(key: string, entries: string[]) {
    try {
      if (entries.length > 0)
        sessionStorage.setItem(key, JSON.stringify(entries));
      else sessionStorage.removeItem(key);
    } catch {
      // 存储不可用时，本次页面仍保留已提交的操作编号。
    }
    revision.value++;
  }

  function remember(id: string) {
    const key = storageKey.value;
    update(key, [...new Set([...read(key), id])]);
    return () =>
      update(
        key,
        read(key).filter((entry) => entry !== id),
      );
  }

  function forget(id: string) {
    const key = storageKey.value;
    update(
      key,
      read(key).filter((entry) => entry !== id),
    );
  }

  const refreshedScope = computed(
    () => [storageKey.value, revision.value] as const,
  );
  const pending = computed(() => read(refreshedScope.value[0]));

  return {
    pending,
    storageFailed,
    remember,
    forget,
    refresh: () => revision.value++,
  };
}
