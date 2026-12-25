import type { MaybeRefOrGetter } from 'vue';

import type { AttendanceHistoryPage } from '../../../api/attendance-types';

import { onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';

import { createLatestRequest } from '../../../utils/async-request';

export interface AttendanceHistoryTarget {
  campusId: string;
  clazzId?: string;
  date: string;
  name: string;
  studentId: string;
}

export function useAttendanceHistory(
  source: MaybeRefOrGetter<AttendanceHistoryTarget | undefined>,
  load: (
    target: AttendanceHistoryTarget,
    page: number,
  ) => Promise<AttendanceHistoryPage>,
) {
  const request = createLatestRequest();
  const data = shallowRef<AttendanceHistoryPage>();
  const error = shallowRef<unknown>();
  const loading = ref(false);
  const page = ref(1);
  let disposed = false;

  async function reload(nextPage = page.value) {
    const current = toValue(source);
    if (!current || disposed) return;
    const target = { ...current };
    loading.value = true;
    error.value = undefined;
    await request.run(() => load(target, nextPage), {
      onError: (cause) => {
        data.value = undefined;
        error.value = cause;
      },
      onResult: (result) => {
        data.value = result;
        page.value = result.page;
      },
      onSettled: () => {
        loading.value = false;
      },
    });
  }
  const stop = watch(
    () => JSON.stringify(toValue(source)),
    () => {
      request.invalidate();
      data.value = undefined;
      error.value = undefined;
      loading.value = false;
      page.value = 1;
      void reload();
    },
    { flush: 'sync', immediate: true },
  );
  onScopeDispose(() => {
    disposed = true;
    stop();
    request.invalidate();
  });
  return { data, error, loading, page, reload };
}
