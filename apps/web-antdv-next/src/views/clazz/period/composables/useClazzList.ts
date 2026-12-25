import type { Dayjs } from 'dayjs';

import type {
  ClazzSortItem,
  ClazzStatus,
  ClazzTimeStatus,
  ClazzType,
  ClazzView,
} from '#/api/clazz';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import {
  CLAZZ_SORT_FIELDS,
  gradeLevelOptions,
  listClazzesApi,
} from '#/api/clazz';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { useCampusStore } from '#/store/campus';

import { useAcademicTermOptions } from '../../composables/useAcademicTermOptions';
import {
  buildClazzListQuery,
  CLAZZ_LIST_PAGE_SIZE,
  gradeFilterHint,
  gradeFilterMode,
} from '../page-logic';
type ClazzSortField = (typeof CLAZZ_SORT_FIELDS)[number];
type SortDirection = 'asc' | 'desc';

interface ClazzFilterState {
  asOfDate: Dayjs | null;
  campusId: null | string;
  clazzType: '' | ClazzType;
  gradeLevel?: string;
  keyword: string;
  status: '' | ClazzStatus;
  termId: null | string;
  timeStatus: '' | ClazzTimeStatus;
}

export function useClazzList() {
  const currentCampus = useCampusStore();
  const access = useClazzAccess();
  const request = useLatestRequest();
  const loading = ref(false);
  const loadFailed = ref(false);
  const items = ref<ClazzView[]>([]);
  const page = ref(1);
  const total = ref('0');
  const totalPages = ref(0);
  const sortField = ref<ClazzSortField | null>(null);
  const sortDirection = ref<SortDirection>('asc');
  const filters = reactive<ClazzFilterState>({
    asOfDate: null,
    campusId: currentCampus.campusId,
    clazzType: '',
    gradeLevel: '',
    keyword: '',
    status: '',
    termId: null,
    timeStatus: '',
  });

  /** 筛选区所选校区的 `stage`：决定年级筛选控件形态（不猜学段）。 */
  const filterStage = computed(() => currentCampus.stage || null);
  const { options: filterTermOptions, load: loadTerms } =
    useAcademicTermOptions();

  const gradeFilterValue = computed(() => filters.gradeLevel ?? '');

  const gradeHint = computed(() =>
    gradeFilterHint({
      gradeLevel: gradeFilterValue.value,
      termId: filters.termId,
    }),
  );

  const filterGradeMode = computed(() => gradeFilterMode(filterStage.value));

  const gradeLevelSelectOptions = computed(() =>
    gradeLevelOptions(filterStage.value),
  );

  const hasActiveFilters = computed(() =>
    Boolean(
      filters.asOfDate ||
      filters.clazzType ||
      filters.keyword.trim() ||
      filters.status ||
      filters.termId ||
      filters.timeStatus ||
      gradeFilterValue.value.trim(),
    ),
  );

  function calendarDate(value: Dayjs | null | undefined): string | undefined {
    return value ? value.format('YYYY-MM-DD') : undefined;
  }

  function currentSortItem(): ClazzSortItem | null {
    if (!sortField.value) return null;
    return { direction: sortDirection.value, field: sortField.value };
  }

  async function loadList(): Promise<void> {
    request.invalidate();
    // T7 需要 org:clazz:read：缺码时连请求都不发——后端 @PreAuthorize 会回 403
    // （只有红 toast，没有 403 页面），而表格会渲染成"没有数据"，让人误以为数据是空的。
    // 与 views/campus/index.vue 同形态：不发请求、页面内警告替代表格。
    if (!access.canReadClazz.value) {
      items.value = [];
      total.value = '0';
      totalPages.value = 0;
      loadFailed.value = false;
      loading.value = false;
      return;
    }
    loading.value = true;
    loadFailed.value = false;
    await request.run(
      () =>
        listClazzesApi(
          buildClazzListQuery(
            {
              asOfDate: calendarDate(filters.asOfDate),
              campusId: filters.campusId,
              clazzType: filters.clazzType,
              gradeLevel: gradeFilterValue.value,
              keyword: filters.keyword,
              status: filters.status,
              termId: filters.termId,
              timeStatus: filters.timeStatus,
            },
            {
              page: page.value,
              size: CLAZZ_LIST_PAGE_SIZE,
              sort: currentSortItem(),
            },
          ),
        ),
      {
        onResult: (result) => {
          items.value = result.items;
          total.value = result.total;
          totalPages.value = result.totalPages;
        },
        onError: () => {
          loadFailed.value = true;
        },
        onSettled: () => {
          loading.value = false;
        },
      },
    );
  }

  function search(): void {
    page.value = 1;
    void loadList();
  }

  function resetFilters(): void {
    filters.asOfDate = null;
    filters.clazzType = '';
    filters.gradeLevel = '';
    filters.keyword = '';
    filters.status = '';
    filters.termId = null;
    filters.timeStatus = '';
    search();
  }

  function handlePageChange(nextPage: number): void {
    page.value = nextPage;
    void loadList();
  }

  interface AntdSorterState {
    field?: null | string | string[];
    order?: 'ascend' | 'descend' | null;
  }

  function isAntdSorterState(value: unknown): value is AntdSorterState {
    return typeof value === 'object' && value !== null;
  }

  function isClazzSortField(value: string): value is ClazzSortField {
    return CLAZZ_SORT_FIELDS.includes(value as ClazzSortField);
  }

  function handleTableChange(
    _pagination: unknown,
    _filters: unknown,
    sorter: unknown,
  ): void {
    const result = Array.isArray(sorter) ? sorter[0] : sorter;
    const sorterState = isAntdSorterState(result) ? result : null;
    const field = sorterState?.field;
    if (typeof field !== 'string' || !isClazzSortField(field)) {
      sortField.value = null;
      sortDirection.value = 'asc';
    } else {
      sortField.value = field;
      sortDirection.value = sorterState?.order === 'descend' ? 'desc' : 'asc';
    }
    page.value = 1;
    void loadList();
  }

  watch(
    access.canReadClazz,
    () => {
      void loadList();
    },
    { flush: 'sync' },
  );
  onMounted(() => {
    void loadTerms(currentCampus.campusId);
    void loadList();
  });
  return {
    loading,
    loadFailed,
    items,
    page,
    total,
    totalPages,
    sortField,
    sortDirection,
    filters,
    gradeHint,
    filterGradeMode,
    gradeLevelSelectOptions,
    filterTermOptions,
    hasActiveFilters,
    loadList,
    search,
    resetFilters,
    handlePageChange,
    handleTableChange,
  };
}
