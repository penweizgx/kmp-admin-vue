<script lang="ts" setup>
import type { FormInstance, TableColumnsType } from 'antdv-next';
import type { Dayjs } from 'dayjs';

import type {
  AcademicTermListQuery,
  AcademicTermType,
  AcademicTermView,
  ClazzTimeStatus,
  TermYearGroup,
} from '#/api/clazz';
import type { KmpStatusTone } from '#/ui2/components';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  AutoComplete,
  Button,
  DatePicker,
  DateRangePicker,
  Drawer,
  Empty,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Pagination,
  Popover,
  Select,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import {
  ACADEMIC_TERM_SORT_FIELDS,
  buildTermCreateRequest,
  collectYearCandidates,
  createAcademicTermApi,
  groupTermsByYear,
  listAcademicTermsApi,
  promotionYearRangeValid,
} from '#/api/clazz';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { useOptionalDictStore } from '#/store/dict';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import { applyFieldErrors, describeClazzError } from '../utils/form-errors';

defineOptions({ name: 'ClazzTermListPage' });

type TermSortField = (typeof ACADEMIC_TERM_SORT_FIELDS)[number];
type SortDirection = 'asc' | 'desc';
type TermDateRange = [Dayjs, Dayjs];

/**
 * 服务端默认排序是 `(year desc, fromDate asc)`，同一学年在结果里连续 ⇒ 前端只做分组渲染。
 * 分组要求"同一学年连续"，因此一次取满（后端 `size` 上限 200）；超过 200 条时给跨页提示。
 */
const GROUP_PAGE_SIZE = 200;

interface TermFilterState {
  asOfDate: Dayjs | null;
  campusId: null | string;
  keyword: string;
  termType: '' | AcademicTermType;
  timeStatus: '' | ClazzTimeStatus;
  year: null | number;
}

interface TermCreateFormState {
  campusId: null | string;
  name: string;
  range: TermDateRange | undefined;
  schemeVersion: null | number;
  termType: AcademicTermType | null;
  /** 学年是「输入 + 候选下拉」：表单内保持字符串，提交前解析成 number。 */
  year: string;
}

const dictStore = useOptionalDictStore();
const filterPopoverOpen = ref(false);

const TERM_TYPE_FALLBACKS: Record<string, string> = {
  FREE: $t('page.clazz.term.field.typeFree'),
  PROMOTING: $t('page.clazz.term.field.typePromotion'),
  PROMOTION: $t('page.clazz.term.field.typePromotion'),
};

const TIME_STATUS_META: Record<string, { label: string; tone: KmpStatusTone }> =
  {
    ACTIVE: { label: '进行中', tone: 'info' },
    CURRENT: { label: '当前学期', tone: 'info' },
    ENDED: { label: '已结束', tone: 'neutral' },
    PLANNED: { label: '未开始', tone: 'warning' },
    UPCOMING: { label: '未开始', tone: 'warning' },
  };

function localizeTermType(code?: null | string): string {
  if (!code) return '—';
  const fallback = TERM_TYPE_FALLBACKS[code.toUpperCase()] ?? code;
  return dictStore?.getLabel('academic_term_type', code, fallback) ?? fallback;
}

function resolveTimeStatusPill(code?: null | string): {
  label: string;
  tone: KmpStatusTone;
} {
  if (!code) return { label: '—', tone: 'neutral' };
  const normalized = code.toUpperCase();
  const fallback = TIME_STATUS_META[normalized] ?? {
    label: code,
    tone: 'neutral' as KmpStatusTone,
  };
  return {
    label:
      dictStore?.getLabel('clazz_time_status', code, fallback.label) ??
      fallback.label,
    tone: fallback.tone,
  };
}

const termTypeOptions = computed(() => [
  { label: localizeTermType('PROMOTION'), value: 'PROMOTION' },
  { label: localizeTermType('FREE'), value: 'FREE' },
]);

const timeStatusPresets = computed<
  { label: string; value: '' | ClazzTimeStatus }[]
>(() => [
  { label: $t('page.clazz.common.all'), value: '' },
  { label: resolveTimeStatusPill('ACTIVE').label, value: 'ACTIVE' },
  { label: resolveTimeStatusPill('PLANNED').label, value: 'PLANNED' },
  { label: resolveTimeStatusPill('ENDED').label, value: 'ENDED' },
]);

const router = useRouter();
const currentCampus = useCampusStore();
const access = useClazzAccess();

const loading = ref(false);
const loadFailed = ref(false);
const items = ref<AcademicTermView[]>([]);
const page = ref(1);
const total = ref('0');
const totalPages = ref(0);
const sortField = ref<null | TermSortField>(null);
const sortDirection = ref<SortDirection>('asc');

const filters = reactive<TermFilterState>({
  asOfDate: null,
  campusId: currentCampus.campusId,
  keyword: '',
  termType: '',
  timeStatus: '',
  year: null,
});

const createOpen = ref(false);
const creating = ref(false);
const createFormRef = ref<FormInstance | null>(null);
const createForm = reactive<TermCreateFormState>({
  campusId: currentCampus.campusId,
  name: '',
  range: undefined,
  schemeVersion: null,
  termType: null,
  year: '',
});

/** 学年候选与推定值都取自服务端（**前端不本地复算推定值**）。 */
const yearContextItems = ref<AcademicTermView[]>([]);
const suggestedYear = ref<null | number>(null);

const groups = computed<TermYearGroup<AcademicTermView>[]>(() =>
  groupTermsByYear(items.value),
);

const hasFilters = computed(() =>
  Boolean(
    filters.asOfDate ||
    filters.keyword.trim() ||
    filters.termType ||
    filters.timeStatus ||
    filters.year !== null,
  ),
);

interface TermFilterChip {
  key: 'asOfDate' | 'termType' | 'year';
  label: string;
  value: string;
}

const activeSecondaryChips = computed<TermFilterChip[]>(() => {
  const chips: TermFilterChip[] = [];
  if (filters.year !== null) {
    chips.push({
      key: 'year',
      label: $t('page.clazz.common.year'),
      value: String(filters.year),
    });
  }
  if (filters.termType) {
    chips.push({
      key: 'termType',
      label: $t('page.clazz.term.termType'),
      value: localizeTermType(filters.termType),
    });
  }
  if (filters.asOfDate) {
    chips.push({
      key: 'asOfDate',
      label: $t('page.clazz.term.asOfDate'),
      value: filters.asOfDate.format('YYYY-MM-DD'),
    });
  }
  return chips;
});

function applyTimeStatusPreset(timeStatus: '' | ClazzTimeStatus): void {
  filters.timeStatus = timeStatus;
  search();
}

function applySecondaryFilters(): void {
  filterPopoverOpen.value = false;
  search();
}

function removeSecondaryChip(key: TermFilterChip['key']): void {
  if (key === 'year') filters.year = null;
  else if (key === 'termType') filters.termType = '';
  else if (key === 'asOfDate') filters.asOfDate = null;
  search();
}

function clearSecondaryFilters(): void {
  filters.year = null;
  filters.termType = '';
  filters.asOfDate = null;
  filterPopoverOpen.value = false;
  search();
}

const yearOptions = computed(() =>
  collectYearCandidates(yearContextItems.value, suggestedYear.value).map(
    (year) => ({ label: String(year), value: String(year) }),
  ),
);

const tableColumns = computed<TableColumnsType<AcademicTermView>>(() => [
  {
    key: 'name',
    title: $t('page.clazz.common.name'),
  },
  {
    dataIndex: 'year',
    key: 'year',
    sorter: true,
    sortOrder: sortField.value === 'year' ? tableSortOrder() : null,
    title: $t('page.clazz.common.year'),
  },
  {
    dataIndex: 'ordinalInYear',
    key: 'ordinalInYear',
    sorter: true,
    sortOrder: sortField.value === 'ordinalInYear' ? tableSortOrder() : null,
    title: $t('page.clazz.common.ordinalInYear'),
  },
  {
    dataIndex: 'termType',
    key: 'termType',
    sorter: true,
    sortOrder: sortField.value === 'termType' ? tableSortOrder() : null,
    title: $t('page.clazz.term.termType'),
  },
  {
    key: 'dateRange',
    sorter: true,
    sortOrder: sortField.value === 'fromDate' ? tableSortOrder() : null,
    title: `${$t('page.clazz.term.fromDate')} ~ ${$t('page.clazz.term.toDate')}`,
  },
  {
    key: 'yearWarning',
    title: $t('page.clazz.status.YEAR_WARNING'),
    width: 130,
  },
  { key: 'timeStatus', title: $t('page.clazz.common.timeStatus') },
  { key: 'scope', title: $t('page.clazz.term.scope') },
  { key: 'schemeVersion', title: $t('page.clazz.common.schemeVersion') },
  { fixed: 'right', key: 'actions', title: $t('page.clazz.common.actions') },
]);

function tableSortOrder() {
  return sortDirection.value === 'desc' ? 'descend' : 'ascend';
}

function isTermSortField(value: string): value is TermSortField {
  return ACADEMIC_TERM_SORT_FIELDS.includes(value as TermSortField);
}

interface AntdSorterState {
  field?: null | string | string[];
  order?: 'ascend' | 'descend' | null;
}

function isAntdSorterState(value: unknown): value is AntdSorterState {
  return typeof value === 'object' && value !== null;
}

function handleTableChange(
  _pagination: unknown,
  _filters: unknown,
  sorter: unknown,
): void {
  const result = Array.isArray(sorter) ? sorter[0] : sorter;
  const sorterState = isAntdSorterState(result) ? result : null;
  const field = sorterState?.field;
  if (typeof field !== 'string' || !isTermSortField(field)) {
    sortField.value = null;
    sortDirection.value = 'asc';
  } else {
    sortField.value = field;
    sortDirection.value = sorterState?.order === 'descend' ? 'desc' : 'asc';
  }
  page.value = 1;
  void loadList();
}

function calendarDate(value: Dayjs | null | undefined): string | undefined {
  return value ? value.format('YYYY-MM-DD') : undefined;
}

function buildListQuery(): AcademicTermListQuery {
  return {
    asOfDate: calendarDate(filters.asOfDate),
    // 传 campusId = 返回「该校区可用集合」= 校区级 ∪ 租户级；前端不自己合并两个来源
    campusId: filters.campusId?.trim() || undefined,
    keyword: filters.keyword.trim() || undefined,
    page: page.value,
    size: GROUP_PAGE_SIZE,
    sort: sortField.value
      ? [{ direction: sortDirection.value, field: sortField.value }]
      : undefined,
    termType: filters.termType || undefined,
    timeStatus: filters.timeStatus || undefined,
    year: filters.year ?? undefined,
  };
}

async function loadList(): Promise<void> {
  // T1 需要 org:term:read：缺码时连请求都不发——后端 @PreAuthorize 会回 403
  // （只有红 toast，没有 403 页面），而表格会渲染成"没有数据"，让人误以为数据是空的。
  // 与 views/campus/index.vue 同形态：不发请求、页面内警告替代列表。
  if (!access.canReadTerm.value) {
    items.value = [];
    total.value = '0';
    totalPages.value = 0;
    loadFailed.value = false;
    loading.value = false;
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  try {
    const result = await listAcademicTermsApi(buildListQuery());
    items.value = result.items;
    total.value = result.total;
    totalPages.value = result.totalPages;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

/**
 * 学年候选与推定值。
 *
 * 候选 = 该校区**可用集合**里现有 `year` 倒序 ∪ 推定值；推定值一律取服务端回显的
 * `suggestedYear`（**前端不本地复算**：算法依赖分页 + 校区级/租户级合并口径）。
 *
 * ⚠️ 它也是一次 T1 请求 ⇒ 与列表同受 `org:term:read` 门控（缺码时同样不发）。
 */
async function loadYearContext(campusId: null | string): Promise<void> {
  if (!access.canReadTerm.value) {
    yearContextItems.value = [];
    suggestedYear.value = null;
    return;
  }
  try {
    const result = await listAcademicTermsApi({
      campusId: campusId ?? undefined,
      size: GROUP_PAGE_SIZE,
    });
    yearContextItems.value = result.items;
    suggestedYear.value =
      result.items.find((item) => typeof item.suggestedYear === 'number')
        ?.suggestedYear ?? null;
  } catch {
    yearContextItems.value = [];
    suggestedYear.value = null;
  }
}

function search(): void {
  page.value = 1;
  void loadList();
}

function resetFilters(): void {
  filters.asOfDate = null;
  filters.keyword = '';
  filters.termType = '';
  filters.timeStatus = '';
  filters.year = null;
  search();
}

function handlePageChange(nextPage: number): void {
  page.value = nextPage;
  void loadList();
}

function openDetail(record: AcademicTermView): void {
  void router.push(`/clazz/term/${record.termId}`);
}

function groupTitle(group: TermYearGroup<AcademicTermView>): string {
  if (group.year === null) return $t('page.clazz.term.unassignedYear');
  return $t('page.clazz.term.yearGroupSummary', {
    count: group.items.length,
    year: group.year,
  });
}

function groupWarningText(
  group: TermYearGroup<AcademicTermView>,
): string | undefined {
  return (
    group.items.find((item) => item.yearWarning)?.yearWarningText ?? undefined
  );
}

function applySuggestedYear(): void {
  createForm.year =
    typeof suggestedYear.value === 'number' ? String(suggestedYear.value) : '';
}

function openCreate(): void {
  // 按钮已按 canManageTerm 禁用 + tooltip；函数入口再兜底一次，防止模板外的调用绕过
  if (!access.canManageTerm.value) return;
  createForm.name = '';
  createForm.range = undefined;
  createForm.schemeVersion = null;
  createForm.termType = null;
  createForm.year = '';
  createOpen.value = true;
  void loadYearContext(currentCampus.campusId).then(() => {
    if (createForm.termType === 'PROMOTION') applySuggestedYear();
  });
}

// 切换即重置：自由型清空 year（残留值会被后端 90001 拒），升级型预填推定值
watch(
  () => createForm.termType,
  (next, previous) => {
    if (next === previous) return;
    if (next === 'FREE') {
      createForm.year = '';
      return;
    }
    if (next === 'PROMOTION' && !createForm.year.trim()) {
      applySuggestedYear();
    }
  },
);

function parsedYear(): null | number {
  const raw = createForm.year.trim();
  if (!raw) return null;
  return /^\d{4}$/.test(raw) ? Number(raw) : null;
}

async function submitCreate(): Promise<void> {
  if (!access.canManageTerm.value) return;
  try {
    await createFormRef.value?.validate();
  } catch {
    return;
  }

  const fromDate = createForm.range?.[0]?.format('YYYY-MM-DD');
  const toDate = createForm.range?.[1]?.format('YYYY-MM-DD');
  const name = createForm.name.trim();
  const termType = createForm.termType;

  if (!termType) {
    message.warning($t('page.clazz.term.form.termTypeRequired'));
    return;
  }
  if (!name) {
    message.warning($t('page.clazz.term.form.nameRequired'));
    return;
  }
  if (!fromDate || !toDate) {
    message.warning($t('page.clazz.term.form.dateRequired'));
    return;
  }
  if (fromDate > toDate) {
    message.warning($t('page.clazz.term.form.dateOrder'));
    return;
  }
  if (createForm.schemeVersion === null) {
    message.warning($t('page.clazz.term.form.schemeVersionRequired'));
    return;
  }

  const year = termType === 'PROMOTION' ? parsedYear() : null;
  if (termType === 'PROMOTION' && createForm.year.trim() && year === null) {
    message.warning($t('page.clazz.term.form.yearRange'));
    return;
  }
  // 唯一的 year 硬校验：起止日期年份必须落在 {year, year+1}；前端先拦，后端 90001 兜底
  if (
    termType === 'PROMOTION' &&
    year !== null &&
    !promotionYearRangeValid(year, fromDate, toDate)
  ) {
    message.warning($t('page.clazz.term.form.yearRange'));
    return;
  }

  creating.value = true;
  try {
    await createAcademicTermApi(
      buildTermCreateRequest({
        campusId: createForm.campusId,
        commandId: crypto.randomUUID(),
        fromDate,
        name,
        schemeVersion: createForm.schemeVersion,
        termType,
        toDate,
        year,
      }),
    );
    message.success($t('page.clazz.term.message.createSuccess'));
    createOpen.value = false;
    void loadList();
  } catch (error) {
    if (
      applyFieldErrors(createFormRef.value, error, {
        campusId: 'campusId',
        fromDate: 'range',
        name: 'name',
        schemeVersion: 'schemeVersion',
        termType: 'termType',
        toDate: 'range',
        year: 'year',
      })
    ) {
      return;
    }
    const described = describeClazzError(error, {
      idempotencyConflict: $t('page.clazz.term.form.idempotencyConflict'),
      paramInvalid: $t('page.clazz.term.form.paramInvalid'),
      versionConflict: $t('page.clazz.term.form.versionConflict'),
    });
    if (described) {
      message.error(described);
      return;
    }
    const body = pickApiResponse(error);
    message.error(resolveErrorMessage(body?.code, body?.msg));
  } finally {
    creating.value = false;
  }
}

onMounted(() => {
  void loadList();
});
</script>

<template>
  <div class="kmp-clazz-term-list p-5">
    <KmpPageHeader :title="$t('page.clazz.term.list')">
      <template #actions>
        <!-- 读权限的刷新出口：缺码时禁用（发了也只是 403） -->
        <Button
          :disabled="!access.canReadTerm.value"
          :loading="loading"
          @click="loadList"
        >
          {{ $t('page.clazz.common.refresh') }}
        </Button>
        <Tooltip
          :title="
            access.canManageTerm.value
              ? ''
              : $t('page.clazz.access.noPermission')
          "
        >
          <Button
            :disabled="!access.canManageTerm.value"
            type="primary"
            @click="openCreate"
          >
            {{ $t('page.clazz.common.create') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <!-- 缺读权限：不发 T1，用页面内警告替代筛选区与列表，并给出重试出口 -->
    <Alert
      v-if="!access.canReadTerm.value"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.clazz.access.termListDenied')"
    >
      <template #action>
        <Button size="small" @click="loadList">
          {{ $t('page.clazz.access.retry') }}
        </Button>
      </template>
    </Alert>

    <div
      v-if="access.canReadTerm.value"
      class="kmp-term-filter-wrap mb-4"
      data-testid="kmp-clazz-term-filter-bar"
    >
      <div class="kmp-term-filter-row">
        <div
          aria-label="时间状态筛选"
          class="kmp-segmented"
          role="tablist"
        >
          <button
            v-for="preset in timeStatusPresets"
            :key="preset.value || 'ALL'"
            :aria-selected="filters.timeStatus === preset.value"
            class="kmp-seg-btn kmp-focus-ring"
            :class="{ 'is-active': filters.timeStatus === preset.value }"
            role="tab"
            type="button"
            @click="applyTimeStatusPreset(preset.value)"
          >
            {{ preset.label }}
          </button>
        </div>

        <div class="kmp-term-filter-controls">
          <Input
            v-model:value="filters.keyword"
            allow-clear
            class="w-52"
            :aria-label="$t('page.clazz.common.keyword')"
            :placeholder="$t('page.clazz.common.keyword')"
            @press-enter="search"
          />

          <Popover
            v-model:open="filterPopoverOpen"
            placement="bottomRight"
            trigger="click"
          >
            <template #content>
              <div class="kmp-filter-popover">
                <div class="kmp-filter-popover__field">
                  <span class="kmp-filter-popover__label">
                    {{ $t('page.clazz.common.year') }}
                  </span>
                  <InputNumber
                    v-model:value="filters.year"
                    class="kmp-tabular w-full"
                    :aria-label="$t('page.clazz.common.year')"
                    :max="2999"
                    :min="1900"
                    :placeholder="$t('page.clazz.common.year')"
                    :precision="0"
                  />
                </div>
                <div class="kmp-filter-popover__field">
                  <span class="kmp-filter-popover__label">
                    {{ $t('page.clazz.term.termType') }}
                  </span>
                  <Select
                    v-model:value="filters.termType"
                    class="w-full"
                    :allow-clear="true"
                    :aria-label="$t('page.clazz.term.termType')"
                    :options="termTypeOptions"
                    :placeholder="$t('page.clazz.term.termType')"
                  />
                </div>
                <div class="kmp-filter-popover__field">
                  <span class="kmp-filter-popover__label">
                    {{ $t('page.clazz.term.asOfDate') }}
                  </span>
                  <DatePicker
                    v-model:value="filters.asOfDate"
                    class="kmp-tabular w-full"
                    :aria-label="$t('page.clazz.term.asOfDate')"
                    format="YYYY-MM-DD"
                    :placeholder="$t('page.clazz.term.asOfDate')"
                  />
                </div>
                <div class="kmp-filter-popover__footer">
                  <Button
                    size="small"
                    type="text"
                    @click="clearSecondaryFilters"
                  >
                    清空筛选
                  </Button>
                  <Button
                    size="small"
                    type="primary"
                    @click="applySecondaryFilters"
                  >
                    应用筛选
                  </Button>
                </div>
              </div>
            </template>
            <Button
              class="kmp-filter-trigger"
              :class="{ 'is-active': activeSecondaryChips.length > 0 }"
            >
              <span>+ 筛选</span>
              <span
                v-if="activeSecondaryChips.length > 0"
                class="kmp-filter-badge kmp-tabular"
              >
                {{ activeSecondaryChips.length }}
              </span>
            </Button>
          </Popover>

          <Button @click="search">
            {{ $t('page.clazz.common.search') }}
          </Button>
          <Button type="text" @click="resetFilters">
            {{ $t('page.clazz.common.reset') }}
          </Button>
        </div>
      </div>

      <div
        v-if="activeSecondaryChips.length > 0"
        class="kmp-filter-chips"
        data-testid="kmp-clazz-term-filter-chips"
      >
        <span class="kmp-filter-chips__label">已选条件</span>
        <span
          v-for="chip in activeSecondaryChips"
          :key="chip.key"
          class="kmp-filter-chip"
        >
          <span class="kmp-filter-chip__name">{{ chip.label }}:</span>
          <span class="kmp-filter-chip__val">{{ chip.value }}</span>
          <button
            :aria-label="`移除${chip.label}`"
            class="kmp-filter-chip__close kmp-focus-ring"
            type="button"
            @click="removeSecondaryChip(chip.key)"
          >
            ×
          </button>
        </span>
        <button
          class="kmp-filter-chips__clear kmp-focus-ring"
          type="button"
          @click="clearSecondaryFilters"
        >
          清空筛选
        </button>
      </div>
    </div>

    <Alert
      v-if="loadFailed"
      class="mb-3"
      :message="$t('page.clazz.common.loadFailed')"
      show-icon
      type="error"
    />

    <Alert
      v-if="Number(total) > GROUP_PAGE_SIZE"
      class="mb-3"
      :message="$t('page.clazz.term.warning.groupPartial')"
      show-icon
      type="warning"
    />

    <Spin v-if="access.canReadTerm.value" :spinning="loading" class="block">
      <template v-if="groups.length > 0">
        <section
          v-for="group in groups"
          :key="String(group.year)"
          class="kmp-term-group"
        >
          <div class="kmp-term-group__header">
            <span class="kmp-term-group__title kmp-tabular">
              {{ groupTitle(group) }}
            </span>
            <!-- 组标题聚合该组的 yearWarning：只提示，不隐藏也不禁用数据 -->
            <Tooltip
              v-if="group.warning"
              :title="
                groupWarningText(group) ||
                $t('page.clazz.status.YEAR_WARNING_FALLBACK')
              "
            >
              <KmpStatusPill
                :label="$t('page.clazz.status.YEAR_WARNING')"
                tone="warning"
              />
            </Tooltip>
          </div>
          <Table
            class="kmp-table"
            :columns="tableColumns"
            :data-source="group.items"
            :pagination="false"
            row-key="termId"
            size="small"
            @change="handleTableChange"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'name'">
                <Button
                  size="small"
                  type="link"
                  @click="openDetail(record as AcademicTermView)"
                >
                  {{ (record as AcademicTermView).name }}
                </Button>
              </template>
              <template v-else-if="column.key === 'year'">
                <span class="kmp-tabular">
                  {{ (record as AcademicTermView).year ?? '—' }}
                </span>
              </template>
              <template v-else-if="column.key === 'ordinalInYear'">
                <!-- 纯序号、系统排定：这里只读回显 -->
                <span class="kmp-tabular">
                  {{ (record as AcademicTermView).ordinalInYear ?? '—' }}
                </span>
              </template>
              <template v-else-if="column.key === 'termType'">
                {{ localizeTermType((record as AcademicTermView).termType) }}
              </template>
              <template v-else-if="column.key === 'dateRange'">
                <span class="kmp-tabular">
                  {{ (record as AcademicTermView).fromDate }} ~
                  {{ (record as AcademicTermView).toDate }}
                </span>
              </template>
              <template v-else-if="column.key === 'yearWarning'">
                <Tooltip
                  v-if="(record as AcademicTermView).yearWarning"
                  :title="
                    (record as AcademicTermView).yearWarningText?.trim() ||
                    $t('page.clazz.status.YEAR_WARNING_FALLBACK')
                  "
                >
                  <KmpStatusPill
                    :label="$t('page.clazz.status.YEAR_WARNING')"
                    tone="warning"
                  />
                </Tooltip>
                <span v-else>—</span>
              </template>
              <template v-else-if="column.key === 'timeStatus'">
                <KmpStatusPill
                  :label="
                    resolveTimeStatusPill(
                      (record as AcademicTermView).timeStatus,
                    ).label
                  "
                  :tone="
                    resolveTimeStatusPill(
                      (record as AcademicTermView).timeStatus,
                    ).tone
                  "
                />
              </template>
              <template v-else-if="column.key === 'scope'">
                {{
                  record.campusId === null
                    ? $t('academic.tenant')
                    : $t('academic.campus', { id: record.campusId })
                }}
              </template>
              <template v-else-if="column.key === 'schemeVersion'">
                <span class="kmp-tabular">
                  #{{ (record as AcademicTermView).schemeVersion }}
                </span>
              </template>
              <template v-else-if="column.key === 'actions'">
                <Button
                  size="small"
                  type="link"
                  @click="openDetail(record as AcademicTermView)"
                >
                  {{ $t('page.clazz.common.detail') }}
                </Button>
              </template>
            </template>
          </Table>
        </section>
      </template>

      <Empty
        :classes="{ description: 'text-muted-foreground' }"
        v-else-if="!loading && !loadFailed"
        class="mt-6"
        :description="
          hasFilters
            ? $t('page.clazz.term.empty.filtered')
            : $t('page.clazz.term.empty.noFilter')
        "
      />
    </Spin>

    <div
      v-if="totalPages > 1"
      class="mt-4 flex items-center justify-end gap-2"
    >
      <span class="kmp-tabular text-muted-foreground text-sm">
        {{ page }} / {{ totalPages }}
      </span>
      <Pagination
        :current="page"
        :page-size="GROUP_PAGE_SIZE"
        :show-size-changer="false"
        :total="Number(total)"
        @change="handlePageChange"
      />
    </div>

    <Drawer
      v-model:open="createOpen"
      :title="$t('page.clazz.term.createTitle')"
      :size="560"
    >
      <Form
        ref="createFormRef"
        :label-col="{ span: 7 }"
        :model="createForm"
        :wrapper-col="{ span: 17 }"
      >
        <FormItem
          :label="$t('page.clazz.term.termType')"
          name="termType"
          :rules="[
            {
              message: $t('page.clazz.term.form.termTypeRequired'),
              required: true,
            },
          ]"
        >
          <Select
            v-model:value="createForm.termType"
            :options="termTypeOptions"
          />
        </FormItem>

        <FormItem
          :label="$t('page.clazz.common.name')"
          name="name"
          :rules="[
            {
              message: $t('page.clazz.term.form.nameRequired'),
              required: true,
            },
          ]"
        >
          <Input v-model:value="createForm.name" :maxlength="64" show-count />
        </FormItem>

        <FormItem
          :label="$t('page.clazz.term.fromDate')"
          name="range"
          :rules="[
            {
              message: $t('page.clazz.term.form.dateRequired'),
              required: true,
            },
          ]"
        >
          <DateRangePicker
            v-model:value="createForm.range"
            format="YYYY-MM-DD"
            style="width: 100%"
          />
        </FormItem>

        <FormItem
          :label="$t('page.clazz.common.schemeVersion')"
          name="schemeVersion"
          :rules="[
            {
              message: $t('page.clazz.term.form.schemeVersionRequired'),
              required: true,
            },
          ]"
        >
          <InputNumber
            v-model:value="createForm.schemeVersion"
            :min="1"
            :precision="0"
            style="width: 100%"
          />
        </FormItem>

        <!-- 升级型才有学年：输入 + 候选下拉；自由型隐藏且不提交 -->
        <FormItem
          v-if="createForm.termType === 'PROMOTION'"
          :label="$t('page.clazz.common.year')"
          name="year"
        >
          <AutoComplete
            v-model:value="createForm.year"
            :options="yearOptions"
            :placeholder="$t('page.clazz.term.yearCandidates')"
            style="width: 100%"
          />
        </FormItem>
        <FormItem
          v-if="createForm.termType === 'PROMOTION'"
          :wrapper-col="{ offset: 7, span: 17 }"
        >
          <div class="text-muted-foreground text-xs">
            {{ $t('page.clazz.term.yearHint') }}
          </div>
          <div
            v-if="suggestedYear !== null"
            class="text-muted-foreground text-xs"
          >
            {{ $t('page.clazz.term.suggestedYear') }}: {{ suggestedYear }}
          </div>
          <div class="text-muted-foreground text-xs">
            {{ $t('page.clazz.term.yearRangeHint') }}
          </div>
          <div class="text-muted-foreground text-xs">
            {{ $t('page.clazz.term.ordinalInYearHint') }}
          </div>
        </FormItem>

        <Alert
          v-if="createForm.termType"
          :message="
            createForm.termType === 'PROMOTION'
              ? $t('page.clazz.term.warning.overlapPromotion')
              : $t('page.clazz.term.warning.freeNoOverlap')
          "
          show-icon
          type="info"
        />
      </Form>

      <template #footer>
        <Space>
          <Button @click="createOpen = false">
            {{ $t('page.clazz.common.cancel') }}
          </Button>
          <Button :loading="creating" type="primary" @click="submitCreate">
            {{ $t('page.clazz.common.save') }}
          </Button>
        </Space>
      </template>
    </Drawer>
  </div>
</template>

<style scoped>
.kmp-term-filter-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.kmp-term-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.kmp-term-filter-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.kmp-segmented {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 7px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  gap: 2px;
}

.kmp-seg-btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--kmp-text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.kmp-seg-btn:hover {
  color: var(--kmp-text-primary);
}

.kmp-seg-btn.is-active {
  background: var(--kmp-bg-elevated);
  color: var(--kmp-text-primary);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.kmp-filter-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.kmp-filter-trigger.is-active {
  border-color: var(--kmp-primary);
  color: var(--kmp-primary-text);
}

.kmp-filter-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9999px;
  background: var(--kmp-primary-soft);
  color: var(--kmp-primary-text);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

.kmp-filter-popover {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 260px;
  padding: 2px;
}

.kmp-filter-popover__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.kmp-filter-popover__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-secondary);
}

.kmp-filter-popover__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px solid var(--kmp-border-subtle);
}

.kmp-filter-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.kmp-filter-chips__label {
  color: var(--kmp-text-muted);
  margin-right: 2px;
}

.kmp-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 6px 0 8px;
  border-radius: 9999px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-primary);
}

.kmp-filter-chip__name {
  color: var(--kmp-text-muted);
}

.kmp-filter-chip__val {
  font-weight: 500;
}

.kmp-filter-chip__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: var(--kmp-text-muted);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.kmp-filter-chip__close:hover {
  background: var(--kmp-bg-hover);
  color: var(--kmp-text-primary);
}

.kmp-filter-chips__clear {
  border: none;
  background: transparent;
  color: var(--kmp-primary-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
}

.kmp-filter-chips__clear:hover {
  background: var(--kmp-primary-soft);
}

.kmp-term-group + .kmp-term-group {
  margin-top: 20px;
}

.kmp-term-group__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--kmp-border);
}

.kmp-term-group__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}
</style>
