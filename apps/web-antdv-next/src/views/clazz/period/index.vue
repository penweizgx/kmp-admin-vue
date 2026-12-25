<script setup lang="ts">
import type { TableColumnsType } from 'antdv-next';

import type { ClazzStatus, ClazzView } from '#/api/clazz';
import type { KmpStatusTone } from '#/ui2/components';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Pagination,
  Popover,
  Select,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import { gradeLevelOptions } from '#/api/clazz';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useOptionalDictStore } from '#/store/dict';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import ClazzIdText from '../components/id-text.vue';
import ClazzCloseModal from './components/ClazzCloseModal.vue';
import ClazzCreateDrawer from './components/ClazzCreateDrawer.vue';
import ClazzReopenModal from './components/ClazzReopenModal.vue';
import { useClazzList } from './composables/useClazzList';
import {
  canCloseByState,
  canReopenByState,
  CLAZZ_LIST_PAGE_SIZE,
  gateClazzAction,
  reopenEntryVisible,
} from './page-logic';

defineOptions({ name: 'ClazzListPage' });
const router = useRouter();
const access = useClazzAccess();
const dictStore = useOptionalDictStore();
const filterPopoverOpen = ref(false);
const {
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
} = useClazzList();
const createDrawer = ref<InstanceType<typeof ClazzCreateDrawer> | null>(null);
const closeModal = ref<InstanceType<typeof ClazzCloseModal> | null>(null);
const reopenModal = ref<InstanceType<typeof ClazzReopenModal> | null>(null);
const highlightId = ref<null | string>(null);
function created(id: null | string) {
  highlightId.value = id;
  void loadList();
}
const CLAZZ_TYPE_FALLBACKS: Record<string, string> = {
  NON_PROMOTING: '固定班',
  NON_PROMOTION: '固定班',
  PROMOTING: '升年级班',
  PROMOTION: '升年级班',
};

const TIME_STATUS_META: Record<string, { label: string; tone: KmpStatusTone }> =
  {
    ACTIVE: { label: '进行中', tone: 'info' },
    CURRENT: { label: '当前学期', tone: 'info' },
    ENDED: { label: '已结束', tone: 'neutral' },
    PLANNED: { label: '未开始', tone: 'warning' },
    UPCOMING: { label: '未开始', tone: 'warning' },
  };

const STATUS_META: Record<string, { label: string; tone: KmpStatusTone }> = {
  ACTIVE: { label: $t('page.clazz.status.ACTIVE'), tone: 'success' },
  CLOSED: { label: $t('page.clazz.status.CLOSED'), tone: 'neutral' },
};

const GRADE_LEVEL_FALLBACKS: Record<string, string> = {
  J1: '初一',
  J2: '初二',
  J3: '初三',
  K1: '托班',
  K2: '小班',
  K3: '中班',
  K4: '大班',
  LARGE: '大班',
  MIDDLE: '中班',
  NURSERY: '托班',
  P1: '一年级',
  P2: '二年级',
  P3: '三年级',
  P4: '四年级',
  P5: '五年级',
  P6: '六年级',
  PRE_SCHOOL: '学前班',
  S4: '高一',
  S5: '高二',
  S6: '高三',
  SENIOR: '大班',
  SMALL: '小班',
  TODDLER: '托班',
};

function localizeClazzType(code?: null | string): string {
  if (!code) return '—';
  const fallback = CLAZZ_TYPE_FALLBACKS[code.toUpperCase()] ?? code;
  return dictStore?.getLabel('clazz_type', code, fallback) ?? fallback;
}

function resolveStatusPill(code?: null | string): {
  label: string;
  tone: KmpStatusTone;
} {
  if (!code) return { label: '—', tone: 'neutral' };
  const normalized = code.toUpperCase();
  const fallback = STATUS_META[normalized] ?? {
    label: code,
    tone: 'neutral' as KmpStatusTone,
  };
  return {
    label:
      dictStore?.getLabel('clazz_status', code, fallback.label) ??
      fallback.label,
    tone: fallback.tone,
  };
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

function localizeGradeLabel(
  code: null | string | undefined,
  campusStage?: null | string,
): string {
  if (!code) return '—';
  const dictHit = dictStore?.getItem('grade_level', code)?.label;
  if (dictHit) return dictHit;
  const stageHit = gradeLevelOptions(campusStage).find(
    (option) => option.value === code,
  )?.label;
  if (stageHit) return stageHit;
  return GRADE_LEVEL_FALLBACKS[code.toUpperCase()] ?? code;
}

const clazzTypeOptions = computed(() => [
  { label: localizeClazzType('PROMOTION'), value: 'PROMOTION' },
  { label: localizeClazzType('NON_PROMOTION'), value: 'NON_PROMOTION' },
]);

const statusPresets: { label: string; value: '' | ClazzStatus }[] = [
  { label: $t('page.clazz.common.all'), value: '' },
  { label: $t('page.clazz.status.ACTIVE'), value: 'ACTIVE' },
  { label: $t('page.clazz.status.CLOSED'), value: 'CLOSED' },
];

// 「时间态」是独立维度：未开始 / 进行中 / 已结束，与「是否已结班」各筛各的
const timeStatusOptions = computed(() => [
  { label: resolveTimeStatusPill('PLANNED').label, value: 'PLANNED' },
  { label: resolveTimeStatusPill('ACTIVE').label, value: 'ACTIVE' },
  { label: resolveTimeStatusPill('ENDED').label, value: 'ENDED' },
]);

interface FilterChipItem {
  key: 'asOfDate' | 'clazzType' | 'gradeLevel' | 'termId' | 'timeStatus';
  label: string;
  value: string;
}

const activeSecondaryChips = computed<FilterChipItem[]>(() => {
  const chips: FilterChipItem[] = [];
  if (filters.termId) {
    const termLabel =
      filterTermOptions.value
        .flatMap((group) => group.options)
        .find((o) => o.value === filters.termId)?.label ?? filters.termId;
    chips.push({
      key: 'termId',
      label: $t('page.clazz.list.filters.term'),
      value: termLabel,
    });
  }
  if (filters.clazzType) {
    chips.push({
      key: 'clazzType',
      label: $t('page.clazz.list.filters.clazzType'),
      value: localizeClazzType(filters.clazzType),
    });
  }
  if (filters.gradeLevel?.trim()) {
    const gradeLabel =
      gradeLevelSelectOptions.value.find(
        (o) => o.value === filters.gradeLevel,
      )?.label ?? localizeGradeLabel(filters.gradeLevel);
    chips.push({
      key: 'gradeLevel',
      label: $t('page.clazz.list.filters.gradeLevel'),
      value: gradeLabel,
    });
  }
  if (filters.timeStatus) {
    chips.push({
      key: 'timeStatus',
      label: $t('page.clazz.list.filters.timeStatus'),
      value: resolveTimeStatusPill(filters.timeStatus).label,
    });
  }
  if (filters.asOfDate) {
    chips.push({
      key: 'asOfDate',
      label: $t('page.clazz.list.filters.asOfDate'),
      value: filters.asOfDate.format('YYYY-MM-DD'),
    });
  }
  return chips;
});

function applyStatusPreset(status: '' | ClazzStatus) {
  filters.status = status;
  search();
}

function applySecondaryFilters() {
  filterPopoverOpen.value = false;
  search();
}

function removeSecondaryChip(key: FilterChipItem['key']) {
  if (key === 'termId') filters.termId = null;
  else if (key === 'clazzType') filters.clazzType = '';
  else if (key === 'gradeLevel') filters.gradeLevel = '';
  else if (key === 'timeStatus') filters.timeStatus = '';
  else if (key === 'asOfDate') filters.asOfDate = null;
  search();
}

function clearSecondaryFilters() {
  filters.termId = null;
  filters.clazzType = '';
  filters.gradeLevel = '';
  filters.timeStatus = '';
  filters.asOfDate = null;
  filterPopoverOpen.value = false;
  search();
}

const tableColumns = computed<TableColumnsType<ClazzView>>(() => [
  {
    key: 'displayName',
    title: $t('page.clazz.common.displayName'),
    width: 190,
  },
  {
    dataIndex: 'status',
    key: 'status',
    sorter: true,
    sortOrder: sortField.value === 'status' ? tableSortOrder() : null,
    title: $t('page.clazz.common.status'),
    width: 140,
  },
  {
    key: 'timeStatus',
    title: $t('page.clazz.list.filters.timeStatus'),
    width: 110,
  },
  {
    key: 'currentGrade',
    title: $t('page.clazz.common.currentGrade'),
    width: 110,
  },
  {
    key: 'resolvedTerm',
    title: $t('page.clazz.common.resolvedTerm'),
    width: 180,
  },
  {
    dataIndex: 'clazzType',
    key: 'clazzType',
    sorter: true,
    sortOrder: sortField.value === 'clazzType' ? tableSortOrder() : null,
    title: $t('page.clazz.list.filters.clazzType'),
    width: 110,
  },
  {
    dataIndex: 'name',
    key: 'name',
    sorter: true,
    sortOrder: sortField.value === 'name' ? tableSortOrder() : null,
    title: $t('page.clazz.common.name'),
  },
  {
    key: 'gradeSetting',
    title: $t('page.clazz.list.column.gradeSetting'),
    width: 150,
  },
  {
    dataIndex: 'startTermId',
    key: 'startTerm',
    sorter: true,
    sortOrder: sortField.value === 'startTermId' ? tableSortOrder() : null,
    title: $t('page.clazz.common.startTerm'),
    width: 180,
  },
  { key: 'endTerm', title: $t('page.clazz.common.endTerm'), width: 180 },
  { key: 'capacity', title: $t('page.clazz.common.capacity'), width: 90 },
  {
    fixed: 'right',
    key: 'actions',
    title: $t('page.clazz.common.actions'),
    width: 170,
  },
]);

function tableSortOrder() {
  return sortDirection.value === 'desc' ? 'descend' : 'ascend';
}

function openDetail(record: ClazzView): void {
  void router.push(`/clazz/list/${record.clazzId}`);
}

function gradeSettingText(record: ClazzView): string {
  if (record.clazzType !== 'PROMOTION') {
    return localizeGradeLabel(record.gradeLevel, record.campusStage);
  }
  const grade = record.startGradeLevel;
  if (!grade) return '—';
  const name = localizeGradeLabel(grade, record.campusStage);
  return $t('page.clazz.list.startGradePrefix', { grade: name });
}

function closeGate(record: ClazzView) {
  return gateClazzAction(
    access.canCloseClazz.value,
    canCloseByState(record.status),
  );
}

function reopenGate(record: ClazzView) {
  return gateClazzAction(
    access.canCloseClazz.value,
    canReopenByState(record.status),
  );
}

function actionTooltip(gate: {
  disabled: boolean;
  reason: null | string;
}): string {
  return gate.reason === 'no-permission'
    ? $t('page.clazz.access.noPermission')
    : '';
}

function rowClassName(record: ClazzView): string {
  return record.clazzId === highlightId.value ? 'bg-primary/5' : '';
}
</script>

<template>
  <div class="kmp-clazz-list p-5">
    <KmpPageHeader :title="$t('page.clazz.list.title')">
      <template #actions>
        <!-- 读权限的刷新出口：缺码时禁用（发了也只是 403） -->
        <Button
          :disabled="!access.canReadClazz"
          :loading="loading"
          @click="loadList"
        >
          {{ $t('page.clazz.common.refresh') }}
        </Button>
        <Tooltip
          :title="
            access.canOpenClazz ? '' : $t('page.clazz.access.noPermission')
          "
        >
          <Button
            :disabled="!access.canOpenClazz"
            type="primary"
            @click="createDrawer?.open()"
          >
            {{ $t('page.clazz.common.create') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <!-- 缺读权限：不发 T7，用页面内警告替代筛选区与表格，并给出重试出口 -->
    <Alert
      v-if="!access.canReadClazz"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.clazz.access.clazzListDenied')"
    >
      <template #action>
        <Button size="small" @click="loadList">
          {{ $t('page.clazz.access.retry') }}
        </Button>
      </template>
    </Alert>

    <!-- 有班级读码但没有学期读码：T1（学期下拉）不发，列表本身照常工作 -->
    <Alert
      v-else-if="!access.canReadTerm"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.clazz.access.termPickerDenied')"
    />

    <div
      v-if="access.canReadClazz"
      class="kmp-clazz-filter-wrap mb-3"
      data-testid="kmp-clazz-filter-bar"
    >
      <div class="kmp-clazz-filter-row">
        <div
          aria-label="班级状态筛选"
          class="kmp-segmented"
          role="tablist"
        >
          <button
            v-for="preset in statusPresets"
            :key="preset.value || 'ALL'"
            :aria-selected="filters.status === preset.value"
            class="kmp-seg-btn kmp-focus-ring"
            :class="{ 'is-active': filters.status === preset.value }"
            role="tab"
            type="button"
            @click="applyStatusPreset(preset.value)"
          >
            {{ preset.label }}
          </button>
        </div>

        <div class="kmp-clazz-filter-controls">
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
                    {{ $t('page.clazz.list.filters.term') }}
                  </span>
                  <Select
                    v-model:value="filters.termId"
                    class="w-full"
                    :allow-clear="true"
                    :aria-label="$t('page.clazz.list.filters.term')"
                    :disabled="!access.canReadTerm"
                    :options="filterTermOptions"
                    :placeholder="$t('page.clazz.list.filters.term')"
                  />
                </div>
                <div class="kmp-filter-popover__field">
                  <span class="kmp-filter-popover__label">
                    {{ $t('page.clazz.list.filters.clazzType') }}
                  </span>
                  <Select
                    v-model:value="filters.clazzType"
                    class="w-full"
                    :allow-clear="true"
                    :aria-label="$t('page.clazz.list.filters.clazzType')"
                    :options="clazzTypeOptions"
                    :placeholder="$t('page.clazz.list.filters.clazzType')"
                  />
                </div>
                <div class="kmp-filter-popover__field">
                  <span class="kmp-filter-popover__label">
                    {{ $t('page.clazz.list.filters.gradeLevel') }}
                  </span>
                  <Select
                    v-if="filterGradeMode === 'select'"
                    v-model:value="filters.gradeLevel"
                    class="w-full"
                    :allow-clear="true"
                    :aria-label="$t('page.clazz.list.filters.gradeLevel')"
                    :options="gradeLevelSelectOptions"
                    :placeholder="$t('page.clazz.list.filters.gradeLevel')"
                  />
                  <Input
                    v-else
                    v-model:value="filters.gradeLevel"
                    allow-clear
                    class="w-full"
                    :aria-label="$t('page.clazz.list.filters.gradeLevel')"
                    :placeholder="$t('page.clazz.list.filters.gradeLevelFreeText')"
                    @press-enter="applySecondaryFilters"
                  />
                  <span
                    v-if="gradeHint !== 'term-selected'"
                    class="kmp-filter-popover__hint"
                  >
                    {{ $t('page.clazz.list.filters.gradeLevelNeedsTerm') }}
                  </span>
                </div>
                <div class="kmp-filter-popover__field">
                  <span class="kmp-filter-popover__label">
                    {{ $t('page.clazz.list.filters.timeStatus') }}
                  </span>
                  <Select
                    v-model:value="filters.timeStatus"
                    class="w-full"
                    :allow-clear="true"
                    :aria-label="$t('page.clazz.list.filters.timeStatus')"
                    :options="timeStatusOptions"
                    :placeholder="$t('page.clazz.list.filters.timeStatus')"
                  />
                </div>
                <div class="kmp-filter-popover__field">
                  <span class="kmp-filter-popover__label">
                    {{ $t('page.clazz.list.filters.asOfDate') }}
                  </span>
                  <DatePicker
                    v-model:value="filters.asOfDate"
                    class="kmp-tabular w-full"
                    :aria-label="$t('page.clazz.list.filters.asOfDate')"
                    format="YYYY-MM-DD"
                    :placeholder="$t('page.clazz.list.filters.asOfDate')"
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
        data-testid="kmp-clazz-filter-chips"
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

    <!-- 未选在读学期时年级只匹配静态年级、升级制班级不出现：必须显式提示 -->
    <Alert
      v-if="access.canReadClazz && gradeHint === 'need-term'"
      class="mb-3"
      :description="$t('page.clazz.list.filters.gradeLevelNeedsTermDesc')"
      :message="$t('page.clazz.list.filters.gradeLevelNeedsTerm')"
      show-icon
      type="warning"
    />

    <Alert
      v-if="loadFailed"
      class="mb-3"
      :message="$t('page.clazz.common.loadFailed')"
      show-icon
      type="error"
    />

    <Spin v-if="access.canReadClazz" :spinning="loading" class="block">
      <Table
        v-if="items.length > 0"
        class="kmp-table"
        :columns="tableColumns"
        :data-source="items"
        :pagination="false"
        :row-class-name="rowClassName"
        row-key="clazzId"
        :scroll="{ x: 1700 }"
        size="small"
        @change="handleTableChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'displayName'">
            <Space>
              <!-- 展示名只用服务端派生值（升级制形如「中班·太阳班」），前端不合成 -->
              <Button size="small" type="link" @click="openDetail(record)">
                {{ record.displayName }}
              </Button>
              <KmpStatusPill
                v-if="record.clazzId === highlightId"
                :label="$t('page.clazz.list.newBadge')"
                tone="success"
              />
            </Space>
          </template>
          <template v-else-if="column.key === 'name'">
            {{ record.name }}
          </template>
          <template v-else-if="column.key === 'clazzType'">
            {{ localizeClazzType(record.clazzType) }}
          </template>
          <template v-else-if="column.key === 'gradeSetting'">
            {{ gradeSettingText(record) }}
          </template>
          <template v-else-if="column.key === 'currentGrade'">
            <!-- 派生年级取服务端值；null 显示「—」，不回退成静态年级 -->
            {{
              record.currentGradeName
                ? localizeGradeLabel(
                    record.currentGradeName,
                    record.campusStage,
                  )
                : '—'
            }}
          </template>
          <template v-else-if="column.key === 'startTerm'">
            <span v-if="record.startTermName">{{ record.startTermName }}</span>
            <ClazzIdText v-else :value="record.startTermId" />
          </template>
          <template v-else-if="column.key === 'endTerm'">
            <span v-if="record.endTermName">{{ record.endTermName }}</span>
            <span v-else>{{ $t('page.clazz.common.longTerm') }}</span>
          </template>
          <template v-else-if="column.key === 'resolvedTerm'">
            <!-- C14：列表也下发 resolvedTermName ⇒ 直接展示，不为每行回查学期 -->
            <Tooltip :title="record.resolvedTermId">
              <span>{{ record.resolvedTermName ?? '—' }}</span>
            </Tooltip>
          </template>
          <template v-else-if="column.key === 'status'">
            <span class="inline-flex flex-wrap items-center gap-1">
              <KmpStatusPill
                :label="resolveStatusPill(record.status).label"
                :tone="resolveStatusPill(record.status).tone"
              />
              <Tooltip
                v-if="record.graduationWarning"
                :title="
                  record.graduationWarningText?.trim() ||
                  $t('page.clazz.status.GRADUATION_WARNING_FALLBACK')
                "
              >
                <KmpStatusPill
                  :label="$t('page.clazz.status.GRADUATION_WARNING')"
                  tone="warning"
                />
              </Tooltip>
            </span>
          </template>
          <template v-else-if="column.key === 'timeStatus'">
            <KmpStatusPill
              :label="resolveTimeStatusPill(record.timeStatus).label"
              :tone="resolveTimeStatusPill(record.timeStatus).tone"
            />
          </template>
          <template v-else-if="column.key === 'capacity'">
            <span class="kmp-tabular">
              {{ record.capacity ?? $t('page.clazz.common.unset') }}
            </span>
          </template>
          <template v-else-if="column.key === 'actions'">
            <Space>
              <Button size="small" type="link" @click="openDetail(record)">
                {{ $t('page.clazz.common.detail') }}
              </Button>
              <!-- 无权限时可见但禁用 + tooltip；CLOSED 行因状态禁用 -->
              <Tooltip :title="actionTooltip(closeGate(record))">
                <Button
                  :disabled="closeGate(record).disabled"
                  size="small"
                  type="link"
                  @click="closeModal?.open(record)"
                >
                  {{ $t('page.clazz.common.close') }}
                </Button>
              </Tooltip>
              <!-- 重开只在 CLOSED 行出现（唯一的事后更正入口，与结班同权限码） -->
              <Tooltip
                v-if="reopenEntryVisible(record.status)"
                :title="actionTooltip(reopenGate(record))"
              >
                <Button
                  :disabled="reopenGate(record).disabled"
                  size="small"
                  type="link"
                  @click="reopenModal?.open(record)"
                >
                  {{ $t('page.clazz.common.reopen') }}
                </Button>
              </Tooltip>
            </Space>
          </template>
        </template>
      </Table>

      <Empty
        :classes="{ description: 'text-muted-foreground' }"
        v-else-if="!loading && !loadFailed"
        class="mt-6"
        :description="
          hasActiveFilters
            ? $t('page.clazz.list.empty.filtered')
            : $t('page.clazz.list.empty.noFilter')
        "
      />
    </Spin>

    <div
      v-if="access.canReadClazz && totalPages > 1"
      class="mt-4 flex items-center justify-end gap-2"
    >
      <span class="kmp-tabular text-muted-foreground text-sm">
        {{ page }} / {{ totalPages }}
      </span>
      <Pagination
        :current="page"
        :page-size="CLAZZ_LIST_PAGE_SIZE"
        :show-size-changer="false"
        :total="Number(total)"
        @change="handlePageChange"
      />
    </div>

    <ClazzCreateDrawer ref="createDrawer" @saved="created" />
    <ClazzCloseModal ref="closeModal" @saved="loadList" />
    <ClazzReopenModal ref="reopenModal" @saved="loadList" />
  </div>
</template>

<style scoped>
.kmp-clazz-filter-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.kmp-clazz-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.kmp-clazz-filter-controls {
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
  width: 280px;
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

.kmp-filter-popover__hint {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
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
</style>
