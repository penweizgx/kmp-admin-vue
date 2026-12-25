<script setup lang="ts">
import type { TableColumnsType } from 'antdv-next';

import type {
  BillingCampus,
  BillingLine,
  BillingRecord,
  BillingSource,
  RecordFilters,
} from '#/api/billing-types';
import type { KmpMetricItem, KmpStatusTone } from '#/ui2/components';

import { computed, onActivated, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert,
  Button,
  DateRangePicker,
  Input,
  Pagination,
  Popover,
  Select,
  Space,
  Table,
  Tooltip,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { billingErrorText } from '#/features/billing/errors';
import { billingSourceLabel } from '#/features/billing/forms';
import { formatMoney, sumMoney } from '#/features/billing/money';
import { useBillingRead } from '#/features/billing/useBillingRead';
import {
  KmpInspectorDrawer,
  KmpMetricStrip,
  KmpStatePlaceholder,
  KmpStatusPill,
} from '#/ui2/components';

import BillingReadState from './BillingReadState.vue';
import DispositionForm from './DispositionForm.vue';
import RecordLineAdjustment from './RecordLineAdjustment.vue';

const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{ requestError: [error: unknown] }>();
const route = useRoute();
const router = useRouter();
const api = billingApi(campus.id);
const onError = (error: unknown) => emit('requestError', error);
const access = BILLING_ACCESS;
const can = (permission: string) => campus.permissions.includes(permission);

const kinds: Record<BillingRecord['kind'], string> = {
  CHARGE: '收费',
  DEPOSIT: '预收',
  REFUND: '退款',
  RETENTION: '留存',
  SUPPLEMENT: '补收',
  TRANSFER: '结转',
};
const statusNames: Record<BillingRecord['status'], string> = {
  VALID: '有效',
  VOID: '作废',
};

function statusTone(status: BillingRecord['status']): KmpStatusTone {
  return status === 'VALID' ? 'success' : 'danger';
}

function sourcePrimary(source: BillingSource) {
  if (source.sourceType === 'ADMISSION') {
    return `新生 #${source.admission.id}`;
  }
  return source.student.name;
}

function sourceSecondary(source: BillingSource) {
  if (source.sourceType === 'ADMISSION') {
    return source.admission.nicknameAtReceipt || '';
  }
  return source.student.clazzName || '';
}

function routeQuery(key: string) {
  const value = route.query[key];
  return typeof value === 'string' ? value : undefined;
}
function routeFilters(): RecordFilters {
  const status = routeQuery('status');
  return {
    studentId: routeQuery('student'),
    admissionId: routeQuery('admission'),
    subjectId: routeQuery('subject'),
    from: routeQuery('from'),
    to: routeQuery('to'),
    status: status === 'VALID' || status === 'VOID' ? status : undefined,
  };
}

const draft = ref<RecordFilters>(routeFilters());
const filters = shallowRef<RecordFilters>(routeFilters());
const page = ref(0);
const list = useBillingRead(
  () => ({ ...filters.value, page: page.value, size: 20 }),
  api.records,
  onError,
);
const catalog = useBillingRead(
  () =>
    can(access.campusRead) || can(access.settings) ? campus.id : undefined,
  api.catalog,
  onError,
);
const classes = useBillingRead(() => campus.id, api.classes, onError);
const channels = computed(() => catalog.value.value?.settings.channels ?? []);
const classOptions = computed(() =>
  (classes.value.value ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
);
const subjectOptions = computed(() =>
  (catalog.value.value?.subjects ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
);
const channelOptions = computed(() =>
  channels.value.map(({ id, name }) => ({ value: id, label: name })),
);
const operatorOptions = computed(() => [
  ...new Map(
    (list.value.value?.items ?? []).map(({ operatorId, operatorName }) => [
      operatorId,
      { value: operatorId, label: operatorName },
    ]),
  ).values(),
]);

const selectedRecord = ref<string | undefined>(routeQuery('record'));
const detail = useBillingRead(selectedRecord, api.record, onError);
const record = detail.value;
const history = ref<string[]>([]);
const selectedLine = ref<string>();
const line = computed(() =>
  record.value?.lines.find(({ id }) => id === selectedLine.value),
);
const mode = ref<'coverage' | 'disposition' | 'supplement'>();
const expandedLines = ref<string[]>([]);
const exporting = ref(false);
const errorText = ref('');
const filterPopoverOpen = ref(false);
const totals = computed(() => list.value.value?.totals);

interface BillingFilterChip {
  key: 'channelId' | 'clazzId' | 'operatorId' | 'subjectId';
  label: string;
  value: string;
}

const activeSecondaryChips = computed<BillingFilterChip[]>(() => {
  const chips: BillingFilterChip[] = [];
  if (draft.value.clazzId) {
    const label =
      classOptions.value.find((o) => o.value === draft.value.clazzId)?.label ??
      draft.value.clazzId;
    chips.push({ key: 'clazzId', label: '班级', value: label });
  }
  if (draft.value.subjectId) {
    const label =
      subjectOptions.value.find((o) => o.value === draft.value.subjectId)
        ?.label ?? draft.value.subjectId;
    chips.push({ key: 'subjectId', label: '项目', value: label });
  }
  if (draft.value.channelId?.trim()) {
    const label =
      channelOptions.value.find((o) => o.value === draft.value.channelId)
        ?.label ?? draft.value.channelId.trim();
    chips.push({ key: 'channelId', label: '渠道', value: label });
  }
  if (draft.value.operatorId?.trim()) {
    const label =
      operatorOptions.value.find((o) => o.value === draft.value.operatorId)
        ?.label ?? draft.value.operatorId.trim();
    chips.push({ key: 'operatorId', label: '经办人', value: label });
  }
  return chips;
});

function applySecondaryFilters() {
  filterPopoverOpen.value = false;
  search();
}

function removeSecondaryChip(key: BillingFilterChip['key']) {
  draft.value[key] = undefined;
  search();
}

function clearSecondaryFilters() {
  draft.value.clazzId = undefined;
  draft.value.subjectId = undefined;
  draft.value.channelId = undefined;
  draft.value.operatorId = undefined;
  filterPopoverOpen.value = false;
  search();
}

const time = (stamp: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: campus.timeZone,
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(stamp));

const monthStart = computed(() =>
  campus.today ? `${campus.today.slice(0, 7)}-01` : '',
);

const activeDatePreset = computed<'month' | 'today' | undefined>(() => {
  if (!campus.today) return undefined;
  if (draft.value.from === campus.today && draft.value.to === campus.today) {
    return 'today';
  }
  if (
    draft.value.from === monthStart.value &&
    draft.value.to === campus.today
  ) {
    return 'month';
  }
  return undefined;
});

const dateRangeValue = computed<[null | string, null | string] | null>(() => {
  if (!draft.value.from && !draft.value.to) return null;
  return [draft.value.from || null, draft.value.to || null];
});

function onDateRangeChange(
  _dates: unknown,
  dateStrings: [string, string] | null | undefined,
) {
  draft.value.from = dateStrings?.[0] || undefined;
  draft.value.to = dateStrings?.[1] || undefined;
}

function applyStatusPreset(status?: 'VALID' | 'VOID') {
  draft.value.status = status;
  search();
}

function applyDatePreset(preset: 'month' | 'today') {
  if (!campus.today) return;
  if (activeDatePreset.value === preset) {
    draft.value.from = undefined;
    draft.value.to = undefined;
  } else if (preset === 'today') {
    draft.value.from = campus.today;
    draft.value.to = campus.today;
  } else {
    draft.value.from = monthStart.value;
    draft.value.to = campus.today;
  }
  search();
}

const metricItems = computed<KmpMetricItem[]>(() => {
  const current = totals.value;
  if (!current) return [];
  const refundedPositive = BigInt(current.refundedCents) > 0n;
  const items: KmpMetricItem[] = [
    {
      key: 'received',
      label: '实收',
      tone: 'success',
      value: formatMoney(current.receivedCents),
    },
    {
      key: 'refunded',
      label: '实退',
      tone: refundedPositive ? 'danger' : 'default',
      value: formatMoney(current.refundedCents),
    },
    {
      key: 'net',
      label: '净收',
      tone: 'info',
      value: formatMoney(current.netCents),
    },
  ];
  if (filters.value.subjectId) {
    items.push({
      key: 'subject',
      label: '项目金额',
      tone: 'default',
      value: formatMoney(current.subjectCents),
    });
  }
  if (filters.value.channelId) {
    items.push({
      key: 'channel',
      label: '匹配渠道实收',
      sub: `实退 ${formatMoney(current.channelRefundedCents)}`,
      tone: 'default',
      value: formatMoney(current.channelReceivedCents),
    });
  }
  return items;
});

const columns: TableColumnsType<BillingRecord> = [
  { title: '单号 / 业务日', key: 'number', width: 176 },
  { title: '学生 / 当时班级', key: 'student', width: 210 },
  { title: '类型', key: 'kind', width: 88 },
  { title: '整单金额', key: 'amount', align: 'right', width: 120 },
  { title: '渠道', key: 'channels', width: 120 },
  {
    title: '经办人',
    dataIndex: 'operatorName',
    key: 'operatorName',
    width: 108,
    ellipsis: true,
  },
  { title: '状态', key: 'status', width: 96 },
  { title: '操作', key: 'action', fixed: 'right', align: 'right', width: 76 },
];

const relatedRecordIds = computed(() => {
  if (!record.value) return [];
  return [
    ...new Set([
      ...(record.value.relatedId ? [record.value.relatedId] : []),
      ...record.value.relatedIds,
    ]),
  ];
});

watch(
  () => (route.name === 'BillingRecords' ? route.fullPath : undefined),
  (location) => {
    if (!location) {
      selectedRecord.value = undefined;
      mode.value = undefined;
      return;
    }
    draft.value = routeFilters();
    search();
    const id = routeQuery('record');
    if (id) open(id);
    else selectedRecord.value = undefined;
  },
);
onActivated(() => {
  list.refresh();
  if (selectedRecord.value) detail.refresh();
});

function search() {
  errorText.value = '';
  if (draft.value.from && draft.value.to && draft.value.from > draft.value.to) {
    errorText.value = '业务起日不能晚于截止日。';
    return;
  }
  page.value = 0;
  filters.value = {
    ...draft.value,
    keyword: draft.value.keyword?.trim() || undefined,
    from: draft.value.from || undefined,
    to: draft.value.to || undefined,
    channelId: draft.value.channelId?.trim() || undefined,
    operatorId: draft.value.operatorId?.trim() || undefined,
  };
}
function reset() {
  draft.value = {};
  search();
}
function open(id: string, linked = false) {
  if (linked && selectedRecord.value && selectedRecord.value !== id)
    history.value.push(selectedRecord.value);
  if (!linked) history.value = [];
  selectedRecord.value = id;
  selectedLine.value = undefined;
  expandedLines.value = [];
  mode.value = undefined;
}
function closeDetail() {
  selectedRecord.value = undefined;
  mode.value = undefined;
}
function back() {
  const previous = history.value.pop();
  if (previous) {
    selectedRecord.value = previous;
    mode.value = undefined;
  } else {
    selectedRecord.value = undefined;
  }
}
function start(item: BillingLine, action: typeof mode.value) {
  selectedLine.value = item.id;
  mode.value = action;
}
function refreshDetail() {
  list.refresh();
  detail.refresh();
}
function completed() {
  mode.value = undefined;
  refreshDetail();
}
function showDeposit(item: BillingRecord) {
  const id = record.value?.lines[0]?.id;
  void router.push({
    name: 'BillingDeposits',
    query: {
      campus: campus.id,
      student: item.student?.id,
      admission: item.admission?.id,
      deposit: id,
    },
  });
}
function goStudentFunds(studentId: string) {
  void router.push({
    name: 'BillingStudents',
    query: {
      campus: campus.id,
      student: studentId,
      tab: 'funds',
    },
  });
}
async function exportFile() {
  if (exporting.value) return;
  exporting.value = true;
  errorText.value = '';
  try {
    const blob = await api.exportRecords(filters.value);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `收费记录-${campus.today}.xlsx`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    onError(error);
    errorText.value = billingErrorText(error);
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <div class="br-page">
    <!-- Compact Action Strip: Quick Status & Date Presets + Export -->
    <div class="br-action-strip">
      <div class="br-presets">
        <div
          aria-label="状态筛选"
          class="br-segmented"
          role="tablist"
        >
          <button
            :aria-selected="!draft.status"
            class="br-seg-btn kmp-focus-ring"
            :class="{ 'is-active': !draft.status }"
            role="tab"
            type="button"
            @click="applyStatusPreset(undefined)"
          >
            全部
          </button>
          <button
            :aria-selected="draft.status === 'VALID'"
            class="br-seg-btn kmp-focus-ring"
            :class="{ 'is-active': draft.status === 'VALID' }"
            role="tab"
            type="button"
            @click="applyStatusPreset('VALID')"
          >
            有效
          </button>
          <button
            :aria-selected="draft.status === 'VOID'"
            class="br-seg-btn kmp-focus-ring"
            :class="{ 'is-active': draft.status === 'VOID' }"
            role="tab"
            type="button"
            @click="applyStatusPreset('VOID')"
          >
            作废
          </button>
        </div>

        <div
          aria-label="日期快捷筛选"
          class="br-segmented"
          role="group"
        >
          <button
            :aria-pressed="activeDatePreset === 'today'"
            class="br-seg-btn kmp-focus-ring"
            :class="{ 'is-active': activeDatePreset === 'today' }"
            type="button"
            @click="applyDatePreset('today')"
          >
            今日
          </button>
          <button
            :aria-pressed="activeDatePreset === 'month'"
            class="br-seg-btn kmp-focus-ring"
            :class="{ 'is-active': activeDatePreset === 'month' }"
            type="button"
            @click="applyDatePreset('month')"
          >
            本月
          </button>
        </div>
      </div>

      <div v-if="can(access.export)" class="br-action-strip__right">
        <Button :loading="exporting" @click="exportFile">
          导出 Excel
        </Button>
      </div>
    </div>

    <!-- Compact Single-Row Filter Bar + Popover Secondary Filters + Removable Chips -->
    <div class="br-filter-wrap">
      <div class="br-filter-row">
        <Input
          v-model:value="draft.keyword"
          allow-clear
          aria-label="学生姓名或学籍号"
          class="br-filter-keyword"
          placeholder="学生姓名或学籍号"
          @press-enter="search"
        />
        <DateRangePicker
          :allow-clear="true"
          :allow-empty="[true, true]"
          class="br-filter-date"
          format="YYYY-MM-DD"
          :order="false"
          :placeholder="['业务起日', '业务截止日']"
          :value="dateRangeValue"
          value-format="YYYY-MM-DD"
          @change="onDateRangeChange"
        />

        <Popover
          v-model:open="filterPopoverOpen"
          placement="bottomRight"
          trigger="click"
        >
          <template #content>
            <div class="br-filter-popover">
              <div v-if="classes.value.value" class="br-filter-popover__field">
                <span class="br-filter-popover__label">班级</span>
                <Select
                  v-model:value="draft.clazzId"
                  allow-clear
                  aria-label="班级"
                  class="w-full"
                  :options="classOptions"
                  placeholder="全部班级"
                />
              </div>
              <div class="br-filter-popover__field">
                <span class="br-filter-popover__label">项目</span>
                <Select
                  v-if="catalog.value.value?.subjects"
                  v-model:value="draft.subjectId"
                  allow-clear
                  aria-label="项目"
                  class="w-full"
                  :options="subjectOptions"
                  placeholder="全部项目"
                />
                <Input
                  v-else-if="!catalog.value.value"
                  v-model:value="draft.subjectId"
                  allow-clear
                  aria-label="项目标识"
                  class="w-full"
                  placeholder="项目标识"
                  @press-enter="applySecondaryFilters"
                />
              </div>
              <div class="br-filter-popover__field">
                <span class="br-filter-popover__label">渠道</span>
                <Select
                  v-if="catalog.value.value"
                  v-model:value="draft.channelId"
                  allow-clear
                  aria-label="渠道"
                  class="w-full"
                  :options="channelOptions"
                  placeholder="全部渠道"
                />
                <Input
                  v-else
                  v-model:value="draft.channelId"
                  allow-clear
                  aria-label="渠道标识"
                  class="w-full"
                  placeholder="渠道标识"
                  @press-enter="applySecondaryFilters"
                />
              </div>
              <div class="br-filter-popover__field">
                <span class="br-filter-popover__label">经办人</span>
                <Input
                  v-model:value="draft.operatorId"
                  allow-clear
                  aria-label="经办人"
                  class="w-full"
                  list="billing-record-operators"
                  placeholder="经办人"
                  @press-enter="applySecondaryFilters"
                />
              </div>
              <div class="br-filter-popover__footer">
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
            class="br-filter-trigger"
            :class="{ 'is-active': activeSecondaryChips.length > 0 }"
          >
            <span>+ 筛选</span>
            <span
              v-if="activeSecondaryChips.length > 0"
              class="br-filter-badge kmp-tabular"
            >
              {{ activeSecondaryChips.length }}
            </span>
          </Button>
        </Popover>

        <datalist id="billing-record-operators">
          <option
            v-for="operator in operatorOptions"
            :key="operator.value"
            :value="operator.value"
          >
            {{ operator.label }}
          </option>
        </datalist>

        <div class="br-filter-actions">
          <Button type="primary" @click="search">查询</Button>
          <Button @click="reset">重置</Button>
        </div>
      </div>

      <div
        v-if="activeSecondaryChips.length > 0"
        class="br-filter-chips"
        data-testid="br-filter-chips"
      >
        <span class="br-filter-chips__label">已选条件</span>
        <span
          v-for="chip in activeSecondaryChips"
          :key="chip.key"
          class="br-filter-chip"
        >
          <span class="br-filter-chip__name">{{ chip.label }}:</span>
          <span class="br-filter-chip__val">{{ chip.value }}</span>
          <button
            :aria-label="`移除${chip.label}`"
            class="br-filter-chip__close kmp-focus-ring"
            type="button"
            @click="removeSecondaryChip(chip.key)"
          >
            ×
          </button>
        </span>
        <button
          class="br-filter-chips__clear kmp-focus-ring"
          type="button"
          @click="clearSecondaryFilters"
        >
          清空筛选
        </button>
      </div>
    </div>

    <Alert v-if="errorText" :message="errorText" show-icon type="error" />
    <BillingReadState
      :failed="classes.failed.value"
      message="班级读取失败。"
      @retry="classes.refresh"
    />
    <BillingReadState
      :failed="catalog.failed.value"
      message="项目和渠道读取失败。"
      @retry="catalog.refresh"
    />
    <BillingReadState :failed="list.failed.value" @retry="list.refresh" />

    <!-- Hairline Financial Metric Strip + Collapsible Internal Adjustment -->
    <div
      v-if="totals && !list.failed.value"
      aria-live="polite"
      class="br-metrics-wrap"
    >
      <KmpMetricStrip :items="metricItems" />
      <details class="br-internal-details">
        <summary class="br-internal-details__summary">
          <span>内部变动</span>
          <span class="br-internal-details__val kmp-tabular">
            {{ formatMoney(totals.internalCents) }}
          </span>
        </summary>
        <p class="br-internal-details__body kmp-tabular">
          内部变动合计 {{ formatMoney(totals.internalCents) }}（余额抵扣、预收转用及结转等非外部现金流动）。
        </p>
      </details>
    </div>

    <!-- High-Density 48px .kmp-table -->
    <div v-if="!list.failed.value" class="kmp-table br-table-wrap">
      <Table
        class="billing-table"
        :columns="columns"
        :data-source="list.value.value?.items ?? []"
        :loading="list.loading.value"
        :on-row="
          (item: BillingRecord) => ({
            onClick: () => open(item.id),
          })
        "
        :pagination="false"
        :row-class-name="
          (item: BillingRecord) =>
            selectedRecord === item.id ? 'kmp-row-selected' : ''
        "
        row-key="id"
        :scroll="{ x: 960 }"
        size="small"
      >
        <template #emptyText>没有符合条件的收费记录。</template>
        <template #bodyCell="{ column, record: item }">
          <template v-if="column.key === 'number'">
            <div class="br-cell-stack">
              <span class="br-cell-mono kmp-tabular">{{ item.number }}</span>
              <span class="br-cell-sub kmp-tabular">
                {{ item.businessDate }}
              </span>
            </div>
          </template>
          <template v-else-if="column.key === 'student'">
            <Tooltip :title="billingSourceLabel(item)">
              <div class="br-cell-stack">
                <span class="br-cell-primary">
                  {{ sourcePrimary(item) }}
                </span>
                <span v-if="sourceSecondary(item)" class="br-cell-sub">
                  {{ sourceSecondary(item) }}
                </span>
              </div>
            </Tooltip>
          </template>
          <template v-else-if="column.key === 'kind'">
            <span
              class="br-kind-chip"
              :class="`br-kind-chip--${item.kind.toLowerCase()}`"
            >
              {{ kinds[item.kind as BillingRecord['kind']] }}
            </span>
          </template>
          <span
            v-else-if="column.key === 'amount'"
            class="br-amount kmp-tabular"
            :class="{
              'is-refund':
                item.kind === 'REFUND' || BigInt(item.amountCents) < 0n,
              'is-void': item.status === 'VOID',
            }"
          >
            {{ formatMoney(item.amountCents) }}
          </span>
          <template v-else-if="column.key === 'channels'">
            <Tooltip
              v-if="item.channels.length > 1"
              :title="
                item.channels
                  .map(
                    (c: { name: string; amountCents: string }) =>
                      `${c.name} ${formatMoney(c.amountCents)}`,
                  )
                  .join(' · ')
              "
            >
              <span class="br-channel-mixed">混合</span>
            </Tooltip>
            <span v-else class="br-cell-secondary">
              {{ item.channels[0]?.name ?? '—' }}
            </span>
          </template>
          <KmpStatusPill
            v-else-if="column.key === 'status'"
            :label="statusNames[item.status as BillingRecord['status']]"
            :tone="statusTone(item.status as BillingRecord['status'])"
          />
          <Button
            v-else-if="column.key === 'action'"
            size="small"
            type="link"
            @click.stop="open(item.id)"
          >
            详情
          </Button>
        </template>
      </Table>
    </div>

    <!-- Right-Aligned Pagination -->
    <div v-if="list.value.value && !list.failed.value" class="br-pagination">
      <Pagination
        :current="page + 1"
        :page-size="20"
        :show-size-changer="false"
        :show-total="(total: number) => `共 ${total} 条`"
        :total="list.value.value.total"
        @change="(current) => (page = current - 1)"
      />
    </div>
  </div>

  <!-- Structured KmpInspectorDrawer Detail View -->
  <KmpInspectorDrawer
    v-if="route.name === 'BillingRecords'"
    :open="Boolean(selectedRecord)"
    :status-label="record ? statusNames[record.status] : undefined"
    :status-tone="record ? statusTone(record.status) : 'neutral'"
    :subtitle="
      record ? `${kinds[record.kind]} · 业务日 ${record.businessDate}` : undefined
    "
    :title="record ? `收费记录 ${record.number}` : '收费记录详情'"
    :width="600"
    @close="closeDetail"
  >
    <template #header-actions>
      <Button v-if="history.length" size="small" @click="back">
        返回上一单
      </Button>
      <Button
        v-if="record?.student && can(access.campusRead)"
        size="small"
        type="link"
        @click="goStudentFunds(record.student.id)"
      >
        学生资金与记录
      </Button>
    </template>

    <BillingReadState :failed="detail.failed.value" @retry="detail.refresh" />
    <KmpStatePlaceholder
      v-if="detail.loading.value && !record"
      description="正在读取原单明细..."
      mode="loading"
    />

    <div v-if="record && !detail.failed.value" class="br-drawer-content">
      <!-- Amount Hero Card -->
      <section class="br-hero-card">
        <div class="br-hero-card__top">
          <span class="br-hero-card__label">整单金额</span>
          <span
            class="br-kind-chip"
            :class="`br-kind-chip--${record.kind.toLowerCase()}`"
          >
            {{ kinds[record.kind] }}
          </span>
        </div>
        <div
          class="br-hero-card__amount kmp-tabular"
          :class="{
            'is-refund':
              record.kind === 'REFUND' || BigInt(record.amountCents) < 0n,
            'is-void': record.status === 'VOID',
          }"
        >
          {{ formatMoney(record.amountCents) }}
        </div>
        <div class="br-hero-card__breakdown kmp-tabular">
          <span>
            实收 <strong>{{ formatMoney(record.receivedCents) }}</strong>
          </span>
          <span class="br-dot">·</span>
          <span>
            实退 <strong>{{ formatMoney(record.refundedCents) }}</strong>
          </span>
          <template v-if="record.kind === 'CHARGE'">
            <span class="br-dot">·</span>
            <span>
              余额抵扣
              <strong>
                {{
                  formatMoney(
                    sumMoney(
                      record.lines.map((item) => item.balanceCents),
                    ).toString(),
                  )
                }}
              </strong>
            </span>
            <span class="br-dot">·</span>
            <span>
              预收转用
              <strong>
                {{
                  formatMoney(
                    sumMoney(
                      record.lines.map((item) => item.depositCents),
                    ).toString(),
                  )
                }}
              </strong>
            </span>
          </template>
        </div>
      </section>

      <!-- Structured 2-Column KV Metadata Grid -->
      <section class="br-kv-grid">
        <div class="br-kv-item br-kv-item--full">
          <span class="br-kv-item__k">学生 / 当时班级</span>
          <span class="br-kv-item__v">{{ billingSourceLabel(record) }}</span>
        </div>
        <div class="br-kv-item">
          <span class="br-kv-item__k">业务日</span>
          <span class="br-kv-item__v kmp-tabular">
            {{ record.businessDate }}
          </span>
        </div>
        <div class="br-kv-item">
          <span class="br-kv-item__k">经办人</span>
          <span class="br-kv-item__v">{{ record.operatorName }}</span>
        </div>
        <div class="br-kv-item br-kv-item--full">
          <span class="br-kv-item__k">登记时间</span>
          <span class="br-kv-item__v kmp-tabular">
            {{ time(record.committedAt) }}
          </span>
        </div>
        <div class="br-kv-item br-kv-item--full">
          <span class="br-kv-item__k">支付渠道</span>
          <span class="br-kv-item__v kmp-tabular">
            {{
              record.channels
                .map((item) => `${item.name} ${formatMoney(item.amountCents)}`)
                .join('、') || '—'
            }}
          </span>
        </div>
      </section>

      <div v-if="record.kind === 'DEPOSIT' && can(access.campusRead)">
        <Button size="small" type="primary" @click="showDeposit(record)">
          查看预收原笔
        </Button>
      </div>

      <!-- Inline Disposition / Adjustment Workflow -->
      <template v-if="mode && line">
        <DispositionForm
          v-if="mode === 'disposition'"
          :key="line.id"
          allow-transfer
          :campus="campus"
          :months="line.months"
          :original-end-date="line.endDate"
          :remaining-cents="line.remainingCents"
          source="LINE"
          :source-allocations="line.depositSources"
          :source-id="line.id"
          :source-label="`${billingSourceLabel(record)} · ${line.subjectName}`"
          :start-date="line.startDate"
          @cancel="mode = undefined"
          @reload="refreshDetail"
          @request-error="onError"
          @success="completed"
        />
        <RecordLineAdjustment
          v-else
          :key="`${line.id}-${mode}`"
          :campus="campus"
          :channels="channels"
          :line="line"
          :mode="mode"
          :student-label="billingSourceLabel(record)"
          @cancel="mode = undefined"
          @conflict="(id) => open(id, true)"
          @reload="refreshDetail"
          @request-error="onError"
          @success="completed"
        />
      </template>

      <!-- Fee Line Items & Audit Trail -->
      <template v-else>
        <section class="br-section">
          <h3 class="br-section__title">
            费用明细
            <span class="br-section__count kmp-tabular">
              {{ record.lines.length }}
            </span>
          </h3>

          <div
            v-for="item in record.lines"
            :key="item.id"
            class="br-line-card"
          >
            <div class="br-line-card__head">
              <div class="br-line-card__name">
                {{ item.subjectName || kinds[record.kind] }}
              </div>
              <div class="br-line-card__amount kmp-tabular">
                {{ formatMoney(item.amountCents) }}
              </div>
            </div>
            <p v-if="item.rateName" class="br-line-card__rate kmp-tabular">
              {{ item.rateName }} · {{ item.startDate ?? '—' }} 至
              {{ item.endDate ?? '—' }}
            </p>

            <template v-if="record.kind === 'CHARGE'">
              <div class="br-line-stats kmp-tabular">
                <div class="br-line-stat">
                  <span class="br-line-stat__k">已补</span>
                  <span class="br-line-stat__v">
                    {{ formatMoney(item.supplementCents) }}
                  </span>
                </div>
                <div class="br-line-stat">
                  <span class="br-line-stat__k">已退</span>
                  <span class="br-line-stat__v">
                    {{ formatMoney(item.refundCents) }}
                  </span>
                </div>
                <div class="br-line-stat">
                  <span class="br-line-stat__k">已结转</span>
                  <span class="br-line-stat__v">
                    {{ formatMoney(item.transferCents) }}
                  </span>
                </div>
                <div class="br-line-stat">
                  <span class="br-line-stat__k">可处理</span>
                  <span class="br-line-stat__v br-line-stat__v--strong">
                    {{ formatMoney(item.remainingCents) }}
                  </span>
                </div>
              </div>

              <details
                class="br-line-details"
                :open="expandedLines.includes(item.id)"
                @toggle="
                  (event) => {
                    const isOpen = (event.currentTarget as HTMLDetailsElement)
                      .open;
                    expandedLines = isOpen
                      ? [...new Set([...expandedLines, item.id])]
                      : expandedLines.filter((id) => id !== item.id);
                  }
                "
              >
                <summary class="br-line-details__summary">
                  月额度和资金来源
                </summary>
                <div class="br-line-details__body kmp-tabular">
                  <p>
                    原期间 {{ item.originalStartDate ?? '—' }} 至
                    {{ item.originalEndDate ?? '—' }}
                  </p>
                  <p>
                    原外收 {{ formatMoney(item.externalCents) }} · 原抵扣
                    {{ formatMoney(item.balanceCents) }} · 已恢复抵扣
                    {{ formatMoney(item.restoredBalanceCents) }} · 原预收转用
                    {{ formatMoney(item.depositCents) }}
                  </p>
                  <p
                    v-for="source in item.depositSources"
                    :key="source.depositId"
                  >
                    原预收 {{ source.depositId }} · 可恢复
                    {{ formatMoney(source.availableCents) }}
                  </p>
                  <div v-if="item.months.length" class="br-month-list">
                    <div
                      v-for="allowance in item.months"
                      :key="allowance.month"
                      class="br-month-row"
                    >
                      <span class="br-month-row__m">{{ allowance.month }}</span>
                      <span>原额度 {{ formatMoney(allowance.amountCents) }}</span>
                      <span>
                        已处理 {{ formatMoney(allowance.processedCents) }}
                      </span>
                      <span>
                        剩余 {{ formatMoney(allowance.remainingCents) }}
                      </span>
                    </div>
                  </div>
                </div>
              </details>

              <Space
                v-if="record.status === 'VALID' && !detail.loading.value"
                class="br-line-actions"
                wrap
              >
                <Button
                  v-if="
                    (can(access.refund) || can(access.transfer)) &&
                    BigInt(item.remainingCents) > 0n
                  "
                  size="small"
                  @click="start(item, 'disposition')"
                >
                  {{
                    can(access.refund) && can(access.transfer)
                      ? '退费 / 结转'
                      : can(access.refund)
                        ? '退费'
                        : '结转'
                  }}
                </Button>
                <Button
                  v-if="can(access.adjust) && channels.length"
                  size="small"
                  @click="start(item, 'supplement')"
                >
                  补收
                </Button>
                <Button
                  v-if="can(access.adjust) && item.endDate"
                  size="small"
                  @click="start(item, 'coverage')"
                >
                  调期
                </Button>
              </Space>
            </template>
          </div>
        </section>

        <section class="br-section">
          <h3 class="br-section__title">关联单与操作轨迹</h3>
          <Space v-if="relatedRecordIds.length" wrap>
            <Button
              v-for="id in relatedRecordIds"
              :key="id"
              size="small"
              type="link"
              @click="open(id, true)"
            >
              查看关联单 SF{{ id }}
            </Button>
          </Space>
          <div
            v-for="(item, index) in record.audit"
            :key="index"
            class="br-audit-card"
          >
            <div class="br-audit-card__head">
              <span class="br-audit-card__action">{{ item.action }}</span>
              <span class="br-audit-card__meta kmp-tabular">
                {{ item.operatorName }} · {{ time(item.committedAt) }}
              </span>
            </div>
            <p v-if="item.reason" class="br-audit-card__reason">
              原因：{{ item.reason }}
            </p>
            <details v-if="item.before || item.after" class="br-line-details">
              <summary class="br-line-details__summary">变动前后</summary>
              <pre class="br-audit-card__diff">{{
                JSON.stringify(
                  { 变动前: item.before, 变动后: item.after },
                  null,
                  2,
                )
              }}</pre>
            </details>
          </div>
        </section>
      </template>
    </div>
  </KmpInspectorDrawer>
</template>

<style scoped>
.br-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* Compact Action Strip */
.br-action-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.br-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.br-segmented {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 7px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  gap: 2px;
}

.br-seg-btn {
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

.br-seg-btn:hover {
  color: var(--kmp-text-primary);
}

.br-seg-btn.is-active {
  background: var(--kmp-bg-elevated);
  color: var(--kmp-text-primary);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.br-action-strip__right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

/* Compact Single-Row Filter Bar */
.br-filter-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.br-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.br-filter-keyword {
  width: 220px;
}

.br-filter-date {
  width: 244px;
}

.br-filter-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.br-filter-trigger.is-active {
  border-color: var(--kmp-primary);
  color: var(--kmp-primary-text);
}

.br-filter-badge {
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

.br-filter-popover {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 268px;
  padding: 2px;
}

.br-filter-popover__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.br-filter-popover__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-secondary);
}

.br-filter-popover__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px solid var(--kmp-border-subtle);
}

.br-filter-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.br-filter-chips__label {
  color: var(--kmp-text-muted);
  margin-right: 2px;
}

.br-filter-chip {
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

.br-filter-chip__name {
  color: var(--kmp-text-muted);
}

.br-filter-chip__val {
  font-weight: 500;
}

.br-filter-chip__close {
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

.br-filter-chip__close:hover {
  background: var(--kmp-bg-hover);
  color: var(--kmp-text-primary);
}

.br-filter-chips__clear {
  border: none;
  background: transparent;
  color: var(--kmp-primary-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
}

.br-filter-chips__clear:hover {
  background: var(--kmp-primary-soft);
}

.br-filter-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

/* Metrics + Internal Adjustment Disclosure */
.br-metrics-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.br-internal-details {
  border: 1px solid var(--kmp-border-subtle);
  border-radius: 6px;
  background: var(--kmp-bg-subtle);
  padding: 6px 12px;
  font-size: 12px;
  color: var(--kmp-text-secondary);
}

.br-internal-details__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  font-weight: 500;
  color: var(--kmp-text-muted);
  list-style: none;
}

.br-internal-details__summary::-webkit-details-marker {
  display: none;
}

.br-internal-details__val {
  color: var(--kmp-text-primary);
  font-weight: 500;
}

.br-internal-details__body {
  margin: 6px 0 0;
  color: var(--kmp-text-muted);
}

/* High-Density Table Cells */
.br-table-wrap {
  min-width: 0;
}

.br-cell-stack {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  line-height: 1.3;
}

.br-cell-mono {
  font-family: var(--kmp-font-mono);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kmp-text-primary);
  white-space: nowrap;
}

.br-cell-primary {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.br-cell-secondary {
  font-size: 13px;
  color: var(--kmp-text-secondary);
}

.br-cell-sub {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.br-kind-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 500;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  color: var(--kmp-text-secondary);
  white-space: nowrap;
}

.br-kind-chip--refund {
  background: var(--kmp-status-danger-bg);
  border-color: transparent;
  color: var(--kmp-status-danger-fg);
}

.br-kind-chip--deposit {
  background: var(--kmp-status-info-bg);
  border-color: transparent;
  color: var(--kmp-status-info-fg);
}

.br-amount {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.br-amount.is-refund {
  color: var(--kmp-status-danger-fg);
}

.br-amount.is-void {
  color: var(--kmp-text-muted);
  text-decoration: line-through;
}

.br-channel-mixed {
  font-size: 12.5px;
  color: var(--kmp-primary-text);
  border-bottom: 1px dashed var(--kmp-primary-text);
}

.br-pagination {
  display: flex;
  justify-content: flex-end;
}

/* Inspector Drawer Detail Layout */
.br-drawer-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.br-hero-card {
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
}

.br-hero-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.br-hero-card__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-muted);
}

.br-hero-card__amount {
  margin-top: 4px;
  font-size: 26px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--kmp-text-primary);
}

.br-hero-card__amount.is-refund {
  color: var(--kmp-status-danger-fg);
}

.br-hero-card__amount.is-void {
  color: var(--kmp-text-muted);
  text-decoration: line-through;
}

.br-hero-card__breakdown {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--kmp-text-secondary);
}

.br-hero-card__breakdown strong {
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.br-dot {
  color: var(--kmp-text-muted);
}

.br-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.br-kv-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.br-kv-item--full {
  grid-column: 1 / -1;
}

.br-kv-item__k {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.br-kv-item__v {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
  word-break: break-word;
}

.br-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.br-section__title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.br-section__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9999px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  font-size: 11px;
  font-weight: 500;
  color: var(--kmp-text-muted);
}

.br-line-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.br-line-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.br-line-card__name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.br-line-card__amount {
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.br-line-card__rate {
  margin: 0;
  font-size: 12px;
  color: var(--kmp-text-muted);
}

.br-line-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--kmp-bg-subtle);
}

.br-line-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.br-line-stat__k {
  font-size: 11px;
  color: var(--kmp-text-muted);
}

.br-line-stat__v {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kmp-text-secondary);
}

.br-line-stat__v--strong {
  color: var(--kmp-text-primary);
  font-weight: 600;
}

.br-line-details {
  font-size: 12px;
  color: var(--kmp-text-secondary);
}

.br-line-details__summary {
  cursor: pointer;
  color: var(--kmp-primary-text);
  font-weight: 500;
}

.br-line-details__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-secondary);
}

.br-line-details__body p {
  margin: 0;
}

.br-month-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 4px;
  padding-top: 6px;
  border-top: 1px solid var(--kmp-border-subtle);
}

.br-month-row {
  display: grid;
  grid-template-columns: 74px repeat(3, minmax(0, 1fr));
  gap: 6px;
  font-size: 11.5px;
}

.br-month-row__m {
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.br-line-actions {
  padding-top: 2px;
}

.br-audit-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--kmp-border-subtle);
  border-radius: 6px;
  background: var(--kmp-bg-subtle);
}

.br-audit-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.br-audit-card__action {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.br-audit-card__meta {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.br-audit-card__reason {
  margin: 0;
  font-size: 12px;
  color: var(--kmp-text-secondary);
}

.br-audit-card__diff {
  margin: 6px 0 0;
  padding: 8px;
  border-radius: 4px;
  background: var(--kmp-bg-elevated);
  border: 1px solid var(--kmp-border-subtle);
  font-family: var(--kmp-font-mono);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-all;
}

@media (max-width: 768px) {
  .br-filter-keyword,
  .br-filter-date {
    flex: 1 1 160px;
    width: auto;
  }

  .br-line-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .br-month-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
