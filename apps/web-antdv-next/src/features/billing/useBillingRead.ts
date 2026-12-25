import type { WatchSource } from 'vue';

import { onScopeDispose, ref, shallowRef, watch } from 'vue';

export function useBillingRead<T, Key>(
  source: WatchSource<Key | undefined>,
  fetchValue: (key: Key) => Promise<T>,
  onError?: (error: unknown) => void,
) {
  const value = shallowRef<T>();
  const loading = ref(false);
  const failed = ref(false);
  const revision = ref(0);
  let request = 0;

  watch(
    [source, revision],
    async ([key], previous) => {
      const current = ++request;
      if (previous?.[0] !== key) value.value = undefined;
      loading.value = key !== undefined;
      failed.value = false;
      if (key === undefined) return;

      try {
        const result = await fetchValue(key);
        if (request === current) value.value = result;
      } catch (error) {
        if (request !== current) return;
        failed.value = true;
        onError?.(error);
      } finally {
        if (request === current) loading.value = false;
      }
    },
    { flush: 'sync', immediate: true },
  );

  onScopeDispose(() => {
    request++;
  });

  return { value, loading, failed, refresh: () => revision.value++ };
}
