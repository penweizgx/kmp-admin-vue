<script lang="ts" setup>
import type { EmployeeView } from '#/api/employee';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Select } from 'antdv-next';

import {
  createTeacherSearchState,
  formatTeacherOptionLabel,
  mergeTeacherSearchPage,
  teacherSearchQuery,
} from '#/api/clazz-teaching';
import { listEmployeesApi } from '#/api/employee';
import { describeEmployeeError } from '#/api/employee-utils';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import {
  createDebouncedRunner,
  createLatestRequestGate,
  SEARCH_DEBOUNCE_MS as EMPLOYEE_KEYWORD_DEBOUNCE_MS,
} from '#/utils/async-request';

/** 教师候选采用服务端搜索和分页；只接受当前关键词的最新响应。 */
defineOptions({ name: 'ClazzTeachingEmployeeSelect' });

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    modelValue?: null | string;
    placeholder?: string;
  }>(),
  { disabled: false, modelValue: null, placeholder: undefined },
);

const emit = defineEmits<{
  (event: 'resolved', employee: EmployeeView | null): void;
  (event: 'update:modelValue', value: null | string): void;
}>();

const currentCampus = useCampusStore();
const access = useEmployeeAccess();

/** 下拉里的「加载更多」哨兵值：它**不是**员工 id，选中它只触发翻页。 */
const LOAD_MORE_VALUE = '__clazz_teaching_load_more__';

const state = ref(createTeacherSearchState());
const loading = ref(false);
const failed = ref(false);
const failureMessage = ref('');
const selected = ref<EmployeeView | null>(null);
/**
 * 「关键字已变、防抖还没到点」的独立标记（见 `onSearch` 里的说明）。
 *
 * 它兼职三件事：挡住防抖窗口内的**重复自动取数**（`onDropdownVisible`）、
 * 挡住窗口内的**翻页**（`loadMore`），以及让进度文案知道自己已经过期。
 */
const searchPending = ref(false);

/** 闸门与页面同生命周期：`begin()` 必须在**任何 await 之前**（见 `list-request.ts` 文件头）。 */
const gate = createLatestRequestGate();
const debounced = createDebouncedRunner(
  () => void load(1),
  EMPLOYEE_KEYWORD_DEBOUNCE_MS,
);

onBeforeUnmount(() => {
  debounced.cancel();
  gate.begin();
});

async function load(page: number): Promise<void> {
  if (!access.canListEmployees.value) return;
  const token = gate.begin();
  loading.value = true;
  failed.value = false;
  try {
    const query = teacherSearchQuery(state.value, page);
    const result = await listEmployeesApi({
      ...query,
      unitId: currentCampus.campusId,
    });
    // 过期的响应**一个状态都不许写**（连 loading 都不收，否则转圈会提前消失）
    if (!gate.isLatest(token)) return;
    state.value = mergeTeacherSearchPage(state.value, result);
  } catch (error) {
    if (!gate.isLatest(token)) return;
    failed.value = true;
    failureMessage.value = describeEmployeeError(error).message;
  } finally {
    if (gate.isLatest(token)) {
      loading.value = false;
      searchPending.value = false;
    }
  }
}

watch(
  access.canListEmployees,
  (allowed) => {
    if (allowed) return;
    gate.begin();
    debounced.cancel();
    state.value = createTeacherSearchState();
    selected.value = null;
    loading.value = false;
    searchPending.value = false;
    failed.value = false;
  },
  { flush: 'sync' },
);

function onDropdownVisible(visible: boolean): void {
  // 首次打开才取数据；之后由搜索 / 翻页驱动，不在每次展开时重发
  if (
    visible &&
    state.value.page === 0 &&
    !loading.value &&
    !searchPending.value
  ) {
    void load(1);
  }
}

function onSearch(value: string): void {
  const keyword = value.trim();
  // 归一后没变（例如只多打了个空格）就不请求、也不清结果
  if (keyword === state.value.keyword) return;
  // 换关键字 ⇒ 旧关键字的页码与"还能翻页"都不再成立，先按"这个关键字还没有数据"记。
  // 旧结果**先留着**，等第 1 页回来时被整体替换，界面不闪空。
  gate.begin();
  state.value = { ...state.value, hasMore: false, keyword };
  // ⚠️ 「防抖窗口内」必须用**独立标记**表示，不能拿 `page === 0` 兼职：
  // 真机上这么写过，结果 antd 在输入过程中会再报一次 `dropdownVisibleChange(true)`，
  // 于是 `onDropdownVisible` 看到 `page === 0` 立刻又发一次 1 页请求 ⇒ **同一个关键字发两次**
  // （真机抓包实测：一次输入打出两个完全相同的 `/api/staffing/employees?keyword=…&page=1`）。
  searchPending.value = true;
  debounced.schedule();
}

function loadMore(): void {
  // 防抖窗口内（`searchPending`）或第 1 页还没取过都不许翻页：否则会拿着**新**关键字
  // 去取**旧**页码，直接跳过第 1 页（静默漏人）
  if (
    searchPending.value ||
    state.value.page === 0 ||
    !state.value.hasMore ||
    loading.value
  )
    return;
  void load(state.value.page + 1);
}

/** 滚动到底部（留 8px 余量）自动续取；「加载更多」选项是同一件事的显式入口。 */
function onPopupScroll(event: Event): void {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  if (target.scrollTop + target.clientHeight >= target.scrollHeight - 8) {
    loadMore();
  }
}

function onChange(value: unknown): void {
  if (value === LOAD_MORE_VALUE) {
    loadMore();
    return;
  }
  const raw = value === undefined || value === null ? null : String(value);
  emit('update:modelValue', raw);
  const hit = state.value.employees.find((item) => item.employeeId === raw);
  if (hit) selected.value = hit;
  emit('resolved', raw === null ? null : (hit ?? null));
}

const options = computed(() => {
  const items = state.value.employees.map((employee) => ({
    label: formatTeacherOptionLabel(employee),
    value: employee.employeeId,
  }));
  // 已选中的人要一直留在选项里：换关键字后他可能不在当前页，
  // 否则 `Select` 会退化成显示裸 id（那比"看不见名字"更糟）。
  const current = selected.value;
  if (
    current &&
    !state.value.employees.some(
      (item) => item.employeeId === current.employeeId,
    )
  ) {
    items.unshift({
      label: formatTeacherOptionLabel(current),
      value: current.employeeId,
    });
  }
  if (state.value.hasMore) {
    items.push({
      label: $t('page.clazz.teaching.searchLoadMore'),
      value: LOAD_MORE_VALUE,
    });
  }
  return items;
});

/**
 * 进度文案。
 *
 * 搜索进行中（防抖 + 请求）一律显示"搜索中…"：此时 `employees` / `total` / `page`
 * 都还属于**上一个关键字**，写成"已加载 3 / 共 3 人（第 1 页）"是对当前关键字的**错误陈述**。
 */
const progressText = computed(() =>
  searchPending.value
    ? $t('page.clazz.teaching.searchPending')
    : $t('page.clazz.teaching.searchProgress', {
        loaded: state.value.employees.length,
        page: state.value.page === 0 ? 1 : state.value.page,
        total: state.value.total,
      }),
);
</script>

<template>
  <div class="w-full">
    <Select
      :disabled="disabled || !access.canListEmployees"
      :filter-option="false"
      :loading="loading"
      :options="options"
      :placeholder="
        placeholder ?? $t('page.clazz.teaching.employeePlaceholder')
      "
      :value="modelValue ?? undefined"
      class="w-full"
      show-search
      @change="onChange"
      @dropdown-visible-change="onDropdownVisible"
      @popup-scroll="onPopupScroll"
      @search="onSearch"
    >
      <template #notFoundContent>
        <span v-if="failed">{{ failureMessage }}</span>
        <span v-else>{{ $t('page.clazz.teaching.searchEmpty') }}</span>
      </template>
    </Select>

    <div class="text-muted-foreground mt-1 text-xs">
      {{ progressText }}
    </div>
    <div class="text-muted-foreground text-xs">
      {{ $t('page.clazz.teaching.searchKeywordHint') }}
    </div>

    <Alert
      v-if="!access.canListEmployees"
      class="mt-2"
      :message="$t('page.clazz.teaching.noEmployeeListPermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="failed"
      class="mt-2"
      :message="failureMessage"
      show-icon
      type="error"
    />
  </div>
</template>
