import type { AcademicTermView } from '#/api/clazz';

import { computed, ref, watch } from 'vue';

import { listAcademicTermsApi } from '#/api/clazz';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';

import { CLAZZ_TERM_PICKER_SIZE } from '../period/page-logic';
import { toTermGroups } from '../utils/term-options';

/** 每个筛选或表单独立持有候选项，切换校区立即清空并作废旧请求。 */
export function useAcademicTermOptions() {
  const access = useClazzAccess();
  const request = useLatestRequest();
  const terms = ref<AcademicTermView[]>([]);
  const options = computed(() => toTermGroups(terms.value));
  function clear() {
    request.invalidate();
    terms.value = [];
  }
  async function load(campusId?: null | string) {
    clear();
    if (!access.canReadTerm.value) return;
    await request.run(
      () =>
        listAcademicTermsApi({
          campusId: campusId ?? undefined,
          size: CLAZZ_TERM_PICKER_SIZE,
        }),
      {
        onResult: (result) => {
          terms.value = result.items;
        },
      },
    );
  }
  watch(access.canReadTerm, clear, { flush: 'sync' });
  return { clear, load, options, terms };
}
