<script setup lang="ts">
import type {
  BillingCampus,
  BillingDeposit,
  BillingRetention,
} from '#/api/billing-types';
import type { KmpMetricItem, KmpStatusTone } from '#/ui2/components';

import { computed, onActivated, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Checkbox,
  DateRangePicker,
  Drawer,
  Input,
  Pagination,
  Select,
  Space,
  Table,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { displayAge, displayCandidate } from '#/features/admissions/model';
import { BILLING_ACCESS } from '#/features/billing/access';
import {
  billingSourceLabel,
  depositChargeTarget,
  positiveCents,
  readPayments,
  studentLabel,
} from '#/features/billing/forms';
import { formatMoney, sumMoney } from '#/features/billing/money';
import { useBillingCommand } from '#/features/billing/useBillingCommand';
import { useBillingRead } from '#/features/billing/useBillingRead';
import {
  KmpMetricStrip,
  KmpStatePlaceholder,
  KmpStatusPill,
} from '#/ui2/components';

import BillingConfirm from './BillingConfirm.vue';
import BillingReadState from './BillingReadState.vue';
import DispositionForm from './DispositionForm.vue';
import { withinFundLimit } from './fund-limits';
import PaymentFields from './PaymentFields.vue';

const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{ requestError: [error: unknown] }>();
const route = useRoute();
const router = useRouter();
const api = billingApi(campus.id);
const scope = () => campus.id;
const onError = (error: unknown) => emit('requestError', error);
const permissions = BILLING_ACCESS;
const can = (permission: string) => campus.permissions.includes(permission);
const amountKeys = new Set([
  'amountCents',
  'remainingCents',
  'pendingCents',
  'availableCents',
] as const);
type DepositAmountKey = typeof amountKeys extends Set<infer Key> ? Key : never;

function isAmountKey(key: unknown): key is DepositAmountKey {
  return (
    typeof key === 'string' && (amountKeys as ReadonlySet<string>).has(key)
  );
}

const statusNames: Record<BillingDeposit['status'], string> = {
  CLOSED: '已处理',
  OPEN: '待处理',
  PENDING: '待审批',
};
const retentionNames: Record<BillingRetention['status'], string> = {
  APPROVED: '已批准',
  PENDING: '待审批',
  REJECTED: '已驳回',
};

function depositStatusTone(status: BillingDeposit['status']): KmpStatusTone {
  if (status === 'OPEN') return 'info';
  if (status === 'PENDING') return 'warning';
  return 'neutral';
}

function retentionTone(status: BillingRetention['status']): KmpStatusTone {
  if (status === 'APPROVED') return 'success';
  if (status === 'PENDING') return 'warning';
  return 'danger';
}

const draft = ref<{
  keyword: string;
  from: string;
  to: string;
  status?: BillingDeposit['status'];
  needsAttention: boolean;
}>({
  keyword: '',
  from: '',
  to: '',
  needsAttention: false,
});
const filters = shallowRef<Parameters<typeof api.deposits>[0]>({
  page: 0,
  size: 20,
});
const list = useBillingRead(filters, api.deposits, onError);
const catalog = useBillingRead(scope, api.catalog, onError);
const selectedId = ref<string>();
const detail = useBillingRead(selectedId, api.deposit, onError);
const deposit = detail.value;
const auditPage = ref(0);
const audit = useBillingRead(
  () =>
    deposit.value
      ? { entityId: deposit.value.id, page: auditPage.value, size: 10 }
      : undefined,
  api.audit,
  onError,
);
const auditLabels: Record<string, string> = {
  RECEIVE_DEPOSIT: '收预收款',
  DISPOSE_FUNDS: '预收退款',
  CHARGE: '转为收费',
  REQUEST_RETENTION: '申请留存',
  DECIDE_RETENTION: '留存审批',
};
const formatTime = (stamp: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: campus.timeZone,
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(stamp));
const command = useBillingCommand(scope);
const action = ref<'decision' | 'refund' | 'retain'>();
const retentionId = ref('');
const writing = ref(false);
const studentId = ref<string>();
const studentKeyword = ref<string>();
const sourceType = ref<'ADMISSION' | 'STUDENT'>('STUDENT');
const admissionId = ref<string>();
const admissionKeyword = ref('');
const admissionChoices = ref<
  { label: string; value: string; version: string }[]
>([]);
const admissions = useBillingRead(
  () =>
    writing.value && sourceType.value === 'ADMISSION'
      ? admissionKeyword.value
      : undefined,
  (keyword) =>
    api.depositAdmissions({ keyword: keyword || undefined, size: 30 }),
  onError,
);
watch(admissions.value, (result) => {
  if (!result || sourceType.value !== 'ADMISSION') return;
  const selected = admissionChoices.value.find(
    (item) => item.value === admissionId.value,
  );
  const choices = result.items.map((item) => ({
    value: item.id,
    version: item.version,
    label: `${displayCandidate(item)} · ${displayAge(item.currentAge)} · ${item.phone}`,
  }));
  admissionChoices.value =
    selected && !choices.some((item) => item.value === selected.value)
      ? [selected, ...choices]
      : choices;
});
watch(sourceType, () => {
  studentId.value = undefined;
  studentKeyword.value = undefined;
  studentChoices.value = [];
  admissionId.value = undefined;
  admissionKeyword.value = '';
  admissionChoices.value = [];
});
const students = useBillingRead(
  () =>
    writing.value && sourceType.value === 'STUDENT' && studentKeyword.value
      ? studentKeyword.value
      : undefined,
  (keyword) => api.students({ keyword, departed: false, size: 30 }),
  onError,
);
const studentChoices = ref<{ value: string; label: string }[]>([]);
watch(students.value, (result) => {
  if (!result) return;
  const selected = studentChoices.value.find(
    (item) => item.value === studentId.value,
  );
  const options = result.items.map((student) => ({
    value: student.id,
    label: studentLabel(student),
  }));
  studentChoices.value =
    selected && !options.some((item) => item.value === selected.value)
      ? [selected, ...options]
      : options;
});
const amount = ref('');
const reason = ref('');
const payments = ref<{ amount: string; channelId?: string }[]>([]);
const error = ref('');
const searchError = ref('');

const dateRangeValue = computed<[null | string, null | string] | null>(() => {
  if (!draft.value.from && !draft.value.to) return null;
  return [draft.value.from || null, draft.value.to || null];
});

function onDateRangeChange(
  _dates: unknown,
  dateStrings: [string, string] | null | undefined,
) {
  draft.value.from = dateStrings?.[0] ?? '';
  draft.value.to = dateStrings?.[1] ?? '';
}

function applyStatusPreset(status?: BillingDeposit['status']) {
  draft.value.status = status;
  search();
}

const pageMetrics = computed<KmpMetricItem[]>(() => {
  const items = list.value.value?.items ?? [];
  if (items.length === 0) return [];
  const totalAmount = sumMoney(items.map((i) => i.amountCents)).toString();
  const totalRemaining = sumMoney(
    items.map((i) => i.remainingCents),
  ).toString();
  const totalPending = sumMoney(items.map((i) => i.pendingCents)).toString();
  const totalAvailable = sumMoney(
    items.map((i) => i.availableCents),
  ).toString();
  return [
    {
      key: 'amount',
      label: '本页原额',
      tone: 'default',
      value: formatMoney(totalAmount),
    },
    {
      key: 'remaining',
      label: '本页待处理',
      tone: BigInt(totalRemaining) > 0n ? 'info' : 'default',
      value: formatMoney(totalRemaining),
    },
    {
      key: 'pending',
      label: '其中待批',
      tone: BigInt(totalPending) > 0n ? 'warning' : 'default',
      value: formatMoney(totalPending),
    },
    {
      key: 'available',
      label: '本页可用',
      tone: BigInt(totalAvailable) > 0n ? 'success' : 'default',
      value: formatMoney(totalAvailable),
    },
  ];
});

const columns = [
  { title: '原笔', key: 'id', width: 112 },
  { title: '学生', key: 'student', width: 200 },
  { title: '收款日', key: 'receivedDate', width: 116 },
  ...[
    { title: '原额', key: 'amountCents', width: 108 },
    { title: '待处理', key: 'remainingCents', width: 108 },
    { title: '其中待批', key: 'pendingCents', width: 108 },
    { title: '可用', key: 'availableCents', width: 108 },
  ].map((column) => ({ ...column, align: 'right' as const })),
  { title: '状态', key: 'status', width: 152 },
  {
    title: '操作',
    key: 'action',
    align: 'right' as const,
    fixed: 'right' as const,
    width: 76,
  },
];

const refreshing = () => {
  list.refresh();
  if (selectedId.value) {
    detail.refresh();
    audit.refresh();
  }
};
const deepLink = computed(() =>
  route.name === 'BillingDeposits' ? route.fullPath : undefined,
);
watch(
  deepLink,
  (location) => {
    if (!location) {
      selectedId.value = undefined;
      writing.value = false;
      return;
    }
    const student =
      typeof route.query.student === 'string' ? route.query.student : undefined;
    const admission =
      typeof route.query.admission === 'string'
        ? route.query.admission
        : undefined;
    if (
      filters.value.studentId !== student ||
      filters.value.admissionId !== admission
    )
      filters.value = {
        ...filters.value,
        studentId: student,
        admissionId: admission,
        page: 0,
      };
    if (typeof route.query.deposit === 'string') open(route.query.deposit);
  },
  { immediate: true },
);
onActivated(refreshing);

function search() {
  const { keyword, from, to, status, needsAttention } = draft.value;
  searchError.value = '';
  if (from && to && from > to) {
    searchError.value = '收款起日不能晚于截止日。';
    return;
  }
  filters.value = {
    studentId: filters.value.studentId,
    admissionId: filters.value.admissionId,
    keyword: keyword.trim() || undefined,
    from: from || undefined,
    to: to || undefined,
    status,
    needsAttention: needsAttention || undefined,
    page: 0,
    size: 20,
  };
}

function reset() {
  draft.value = { keyword: '', from: '', to: '', needsAttention: false };
  filters.value = { page: 0, size: 20 };
  searchError.value = '';
}

function resetForm() {
  amount.value = '';
  reason.value = '';
  error.value = '';
}
function open(id: string) {
  selectedId.value = id;
  auditPage.value = 0;
  action.value = undefined;
}
function openNew() {
  sourceType.value = 'STUDENT';
  admissionId.value = undefined;
  admissionKeyword.value = '';
  resetForm();
  studentId.value = undefined;
  studentKeyword.value = undefined;
  studentChoices.value = [];
  payments.value = [{ amount: '' }];
  writing.value = true;
}
function start(next: typeof action.value, retention?: string) {
  resetForm();
  retentionId.value = retention ?? '';
  action.value = next;
}
function showReceipt(id: string) {
  void router.push({
    name: 'BillingRecords',
    query: {
      campus: campus.id,
      record: id,
      student: deposit.value?.student?.id,
      admission: deposit.value?.admission?.id,
    },
  });
}
const applyBlockLabel = {
  UNLINKED: '关联正式学籍后可办理抵扣。',
  STUDENT_INELIGIBLE: '学生尚未满足本校区收费条件。',
  NO_AVAILABLE: '原笔没有可用金额。',
  NO_ACCESS: '当前没有转用该笔预收款的权限。',
} as const;
function turnIntoCharge(item: BillingDeposit) {
  const target = depositChargeTarget(item);
  if (!target) return;
  void router.push({
    name: 'BillingCharge',
    query: { campus: campus.id, student: target, deposit: item.id },
  });
}
function submit() {
  error.value = '';
  const explanation = reason.value.trim();
  if (!explanation) {
    error.value = '请填写用途或处置依据。';
    return;
  }
  const cents = positiveCents(amount.value);
  if (writing.value) {
    const student = studentChoices.value.find(
      (item) => item.value === studentId.value,
    );
    const admission = admissionChoices.value.find(
      (item) => item.value === admissionId.value,
    );
    const identity =
      sourceType.value === 'ADMISSION'
        ? admission && {
            admissionId: admission.value,
            admissionVersion: admission.version,
          }
        : student && { studentId: student.value };
    const channels = readPayments(payments.value);
    if (
      !identity ||
      !cents ||
      !channels?.length ||
      sumMoney(channels.map((item) => item.amountCents)) !== BigInt(cents)
    ) {
      error.value =
        '请选择收款对象，填写正金额和实际渠道。各渠道合计须等于预收金额。';
      return;
    }
    command.prepare({
      title: '核对新收预收款',
      acceptText: '确认已收',
      details: [
        (sourceType.value === 'ADMISSION'
          ? admission?.label
          : student?.label) ?? '',
        `已收 ${formatMoney(cents)} · ${campus.today}`,
        ...channels.map(
          (item) =>
            `${catalog.value.value?.settings.channels.find(({ id }) => id === item.channelId)?.name ?? item.channelId} ${formatMoney(item.amountCents)}`,
        ),
        `用途 ${explanation}`,
      ],
      submit: (commandId) =>
        api.saveDeposit({
          ...identity,
          amountCents: cents,
          reason: explanation,
          channels,
          confirmed: true,
          commandId,
        }),
      onSuccess: (receipt) => {
        writing.value = false;
        open(receipt.entityId);
        list.refresh();
      },
      onRejected: (failure) => {
        onError(failure);
        catalog.refresh();
      },
    });
    return;
  }
  const item = deposit.value;
  if (!item || detail.loading.value || detail.failed.value) return;
  if (action.value === 'retain') {
    if (!cents || !withinFundLimit(cents, item.availableCents)) {
      error.value = '留存金额须大于零且不超过该笔可用金额。';
      return;
    }
    command.prepare({
      title: '核对留存申请',
      acceptText: '提交留存审批',
      details: [
        billingSourceLabel(item),
        `原预收 ${item.id} · 申请留存 ${formatMoney(cents)}`,
        `待审金额将占用可用额度 · 依据 ${explanation}`,
      ],
      submit: (commandId) =>
        api.requestRetention(item.id, {
          expectedVersion: item.version,
          amountCents: cents,
          reason: explanation,
          confirmed: true,
          commandId,
        }),
      onSuccess: () => {
        action.value = undefined;
        refreshing();
      },
      onRejected: (failure) => {
        onError(failure);
        refreshing();
      },
    });
  }
}
function decide(retention: BillingRetention, approved: boolean) {
  const item = deposit.value;
  if (!item || detail.loading.value || detail.failed.value) return;
  const explanation = reason.value.trim();
  if (!explanation) {
    error.value = '请填写审批理由。';
    return;
  }
  command.prepare({
    title: approved ? '批准留存' : '驳回留存',
    acceptText: approved ? '确认批准' : '确认驳回并释放额度',
    details: [
      billingSourceLabel(item),
      `申请人 ${retention.requestedBy} · 金额 ${formatMoney(retention.amountCents)}`,
      `预收用途 ${item.reason} · 申请依据 ${retention.reason}`,
      `审批理由 ${explanation}`,
    ],
    submit: (commandId) =>
      api.decideRetention(retention.id, {
        expectedVersion: retention.version,
        approved,
        reason: explanation,
        confirmed: true,
        commandId,
      }),
    onSuccess: () => {
      action.value = undefined;
      refreshing();
    },
    onRejected: (failure) => {
      onError(failure);
      refreshing();
    },
  });
}
</script>

<template>
  <div class="bd-page">
    <!-- Action Strip: Status Presets + Primary Action -->
    <div class="bd-action-strip">
      <div class="bd-presets">
        <div aria-label="预收状态筛选" class="bd-segmented" role="tablist">
          <button
            :aria-selected="!draft.status"
            class="bd-seg-btn kmp-focus-ring"
            :class="{ 'is-active': !draft.status }"
            role="tab"
            type="button"
            @click="applyStatusPreset(undefined)"
          >
            全部
          </button>
          <button
            :aria-selected="draft.status === 'OPEN'"
            class="bd-seg-btn kmp-focus-ring"
            :class="{ 'is-active': draft.status === 'OPEN' }"
            role="tab"
            type="button"
            @click="applyStatusPreset('OPEN')"
          >
            待处理
          </button>
          <button
            :aria-selected="draft.status === 'PENDING'"
            class="bd-seg-btn kmp-focus-ring"
            :class="{ 'is-active': draft.status === 'PENDING' }"
            role="tab"
            type="button"
            @click="applyStatusPreset('PENDING')"
          >
            待审批
          </button>
          <button
            :aria-selected="draft.status === 'CLOSED'"
            class="bd-seg-btn kmp-focus-ring"
            :class="{ 'is-active': draft.status === 'CLOSED' }"
            role="tab"
            type="button"
            @click="applyStatusPreset('CLOSED')"
          >
            已处理
          </button>
        </div>

        <Checkbox v-model:checked="draft.needsAttention" @change="search">
          仅看超期
        </Checkbox>
      </div>

      <div class="bd-action-right">
        <Button
          v-if="
            can(permissions.charge) &&
            catalog.value.value?.settings.depositsEnabled
          "
          type="primary"
          @click="openNew"
        >
          新收预收款
        </Button>
        <span
          v-else-if="
            can(permissions.charge) &&
            catalog.value.value?.settings.depositsEnabled === false
          "
          class="bd-disabled-note"
        >
          校区已关闭新收预收款，既有预收款仍可办理。
        </span>
      </div>
    </div>

    <!-- Single-Row Filter Bar (antdv-next DateRangePicker, zero native date input) -->
    <div class="bd-filter-row">
      <Input
        v-model:value="draft.keyword"
        allow-clear
        aria-label="姓名或学籍号"
        class="bd-filter-keyword"
        placeholder="姓名或学籍号"
        @press-enter="search"
      />
      <DateRangePicker
        :allow-clear="true"
        :allow-empty="[true, true]"
        class="bd-filter-date"
        format="YYYY-MM-DD"
        :order="false"
        :placeholder="['收款起日', '收款截止日']"
        :value="dateRangeValue"
        value-format="YYYY-MM-DD"
        @change="onDateRangeChange"
      />
      <div class="bd-filter-actions">
        <Button type="primary" @click="search">查询</Button>
        <Button @click="reset">清空筛选</Button>
      </div>
    </div>

    <BillingReadState
      :failed="catalog.failed.value"
      message="预收设置读取失败。"
      @retry="catalog.refresh"
    />
    <Alert v-if="searchError" :message="searchError" show-icon type="error" />
    <BillingReadState :failed="list.failed.value" @retry="list.refresh" />

    <!-- Page Summary Metric Strip -->
    <KmpMetricStrip
      v-if="pageMetrics.length && !list.failed.value"
      :items="pageMetrics"
    />

    <!-- High-Density .kmp-table -->
    <div v-if="!list.failed.value" class="kmp-table bd-table-wrap">
      <Table
        class="billing-table"
        :columns="columns"
        :data-source="list.value.value?.items ?? []"
        :loading="list.loading.value"
        :on-row="
          (item: BillingDeposit) => ({
            onClick: () => open(item.id),
          })
        "
        :pagination="false"
        :row-class-name="
          (item: BillingDeposit) =>
            selectedId === item.id ? 'kmp-row-selected' : ''
        "
        row-key="id"
        :scroll="{ x: 960 }"
        size="small"
      >
        <template #emptyText>没有符合条件的预收款。</template>
        <template #bodyCell="{ column, record }">
          <span v-if="column.key === 'id'" class="bd-mono kmp-tabular">
            {{ record.id }}
          </span>
          <span v-else-if="column.key === 'student'" class="bd-cell-primary">
            {{ billingSourceLabel(record) }}
          </span>
          <span
            v-else-if="column.key === 'receivedDate'"
            class="bd-cell-secondary kmp-tabular"
          >
            {{ record.receivedDate }}
          </span>
          <div v-else-if="column.key === 'status'" class="bd-status-pills">
            <KmpStatusPill
              :label="statusNames[record.status as BillingDeposit['status']]"
              size="sm"
              :tone="
                depositStatusTone(record.status as BillingDeposit['status'])
              "
            />
            <KmpStatusPill
              v-if="record.needsAttention"
              label="已超期"
              size="sm"
              tone="danger"
            />
          </div>
          <Button
            v-else-if="column.key === 'action'"
            size="small"
            type="link"
            @click.stop="open(record.id)"
          >
            查看
          </Button>
          <span
            v-else-if="isAmountKey(column.key)"
            class="bd-amount kmp-tabular"
          >
            {{ formatMoney(record[column.key]) }}
          </span>
        </template>
      </Table>
    </div>

    <!-- Right-Aligned Pagination -->
    <div v-if="list.value.value && !list.failed.value" class="bd-pagination">
      <Pagination
        :current="(filters.page ?? 0) + 1"
        :page-size="20"
        :show-size-changer="false"
        :show-total="(total: number) => `共 ${total} 条`"
        :total="list.value.value.total"
        @change="(page) => (filters = { ...filters, page: page - 1 })"
      />
    </div>
  </div>

  <!-- New Deposit Drawer -->
  <Drawer
    v-if="route.name === 'BillingDeposits'"
    :mask-closable="false"
    :open="writing"
    title="新收预收款"
    width="min(100vw, 640px)"
    @close="writing = false"
  >
    <div class="space-y-4">
      <label class="grid gap-2">
        收款对象
        <Select
          v-model:value="sourceType"
          :options="[
            { value: 'STUDENT', label: '正式学生' },
            { value: 'ADMISSION', label: '新生' },
          ]"
        />
      </label>
      <template v-if="sourceType === 'ADMISSION'">
        <label class="grid gap-2">
          新生（输入登记编号、称呼或电话）
          <Select
            v-model:value="admissionId"
            :filter-option="false"
            :loading="admissions.loading.value"
            :options="admissionChoices"
            show-search
            @search="(query: string) => (admissionKeyword = query.trim())"
          />
        </label>
        <BillingReadState
          :failed="admissions.failed.value"
          message="新生检索失败。"
          @retry="admissions.refresh"
        />
      </template>
      <template v-else>
        <label class="grid gap-2">
          已有学生（输入姓名或学籍号）
          <Select
            v-model:value="studentId"
            :filter-option="false"
            :loading="students.loading.value"
            :options="studentChoices"
            show-search
            @search="(query: string) => (studentKeyword = query.trim())"
          />
        </label>
        <BillingReadState
          :failed="students.failed.value"
          message="学生检索失败。"
          @retry="students.refresh"
        />
      </template>
      <label class="grid gap-2">
        用途
        <Input v-model:value="reason" />
      </label>
      <label class="grid gap-2">
        预收金额（元）
        <Input v-model:value="amount" class="kmp-tabular" inputmode="decimal" />
      </label>
      <PaymentFields
        v-model="payments"
        :channels="catalog.value.value?.settings.channels ?? []"
      />
      <Alert
        v-if="error || (!command.confirmation.value && command.error.value)"
        :message="error || command.error.value"
        show-icon
        type="error"
      />
    </div>
    <template #footer>
      <div class="bd-drawer-footer">
        <Button @click="writing = false">取消</Button>
        <Button type="primary" @click="submit">核对并确认已收</Button>
      </div>
    </template>
  </Drawer>

  <!-- Deposit Detail Drawer -->
  <Drawer
    v-if="route.name === 'BillingDeposits'"
    :mask-closable="false"
    :open="Boolean(selectedId)"
    :title="
      deposit
        ? `预收款 ${deposit.id} · ${billingSourceLabel(deposit)}`
        : '预收款详情'
    "
    width="min(100vw, 640px)"
    @close="selectedId = undefined"
  >
    <BillingReadState :failed="detail.failed.value" @retry="detail.refresh" />
    <KmpStatePlaceholder
      v-if="detail.loading.value && !deposit"
      description="正在读取预收款详情..."
      mode="loading"
    />

    <div v-if="deposit && !detail.failed.value" class="bd-drawer-content">
      <!-- Hero Summary Card -->
      <section class="bd-hero-card">
        <div class="bd-hero-card__top">
          <span class="bd-hero-card__label">可用余额</span>
          <div class="bd-status-pills">
            <KmpStatusPill
              :label="statusNames[deposit.status]"
              size="sm"
              :tone="depositStatusTone(deposit.status)"
            />
            <KmpStatusPill
              v-if="deposit.needsAttention"
              label="已超期"
              size="sm"
              tone="danger"
            />
          </div>
        </div>
        <div class="bd-hero-card__amount kmp-tabular">
          {{ formatMoney(deposit.availableCents) }}
        </div>
        <div aria-live="polite" class="bd-hero-card__breakdown kmp-tabular">
          <span>
            收入 <strong>{{ formatMoney(deposit.amountCents) }}</strong>
          </span>
          <span class="bd-dot">·</span>
          <span>
            已转用 <strong>{{ formatMoney(deposit.appliedCents) }}</strong>
          </span>
          <span class="bd-dot">·</span>
          <span>
            已退 <strong>{{ formatMoney(deposit.refundedCents) }}</strong>
          </span>
          <span class="bd-dot">·</span>
          <span>
            已留存 <strong>{{ formatMoney(deposit.retainedCents) }}</strong>
          </span>
          <span class="bd-dot">·</span>
          <span>
            待处理 <strong>{{ formatMoney(deposit.remainingCents) }}</strong>
          </span>
          <span class="bd-dot">·</span>
          <span>
            待批 <strong>{{ formatMoney(deposit.pendingCents) }}</strong>
          </span>
        </div>
      </section>

      <!-- Key-Value Metadata -->
      <div class="bd-kv-grid">
        <div class="bd-kv-item">
          <span class="bd-kv-item__k">收款对象</span>
          <span class="bd-kv-item__v">{{ billingSourceLabel(deposit) }}</span>
        </div>
        <div class="bd-kv-item">
          <span class="bd-kv-item__k">收款日</span>
          <span class="bd-kv-item__v kmp-tabular">
            {{ deposit.receivedDate }}
          </span>
        </div>
        <div class="bd-kv-item bd-kv-item--full">
          <span class="bd-kv-item__k">用途</span>
          <span class="bd-kv-item__v">{{ deposit.reason }}</span>
        </div>
      </div>

      <Alert
        v-if="deposit.applyBlock"
        :message="applyBlockLabel[deposit.applyBlock]"
        show-icon
        type="info"
      />

      <div class="bd-drawer-links">
        <Button
          v-if="deposit.student && can(permissions.campusRead)"
          size="small"
          type="link"
          @click="
            router.push({
              name: 'BillingStudents',
              query: {
                campus: campus.id,
                student: deposit.student.id,
                tab: 'funds',
              },
            })
          "
        >
          学生资金与记录
        </Button>
        <Button
          v-if="can(permissions.record)"
          size="small"
          type="link"
          @click="showReceipt(deposit.recordId)"
        >
          查看原收款记录
        </Button>
      </div>

      <DispositionForm
        v-if="action === 'refund'"
        :campus="campus"
        :remaining-cents="deposit.availableCents"
        source="DEPOSIT"
        :source-id="deposit.id"
        :source-label="billingSourceLabel(deposit)"
        @cancel="action = undefined"
        @reload="refreshing"
        @request-error="onError"
        @success="
          action = undefined;
          refreshing();
        "
      />

      <div v-if="action === 'retain'" class="bd-inline-form">
        <label class="grid gap-1.5">
          留存金额（元）
          <Input v-model:value="amount" class="kmp-tabular" inputmode="decimal" />
        </label>
        <label class="grid gap-1.5">
          申请依据
          <Input v-model:value="reason" />
        </label>
        <Alert
          v-if="error || (!command.confirmation.value && command.error.value)"
          :message="error || command.error.value"
          show-icon
          type="error"
        />
        <Space>
          <Button @click="action = undefined">返回</Button>
          <Button type="primary" @click="submit">核对留存申请</Button>
        </Space>
      </div>

      <!-- Audit Trail -->
      <section class="bd-section">
        <h3 class="bd-section__title">预收操作轨迹</h3>
        <BillingReadState :failed="audit.failed.value" @retry="audit.refresh" />
        <p v-if="audit.loading.value" class="bd-muted-note">
          正在读取操作轨迹…
        </p>
        <p
          v-else-if="audit.value.value?.items.length === 0"
          class="bd-muted-note"
        >
          暂无处置记录。
        </p>
        <div
          v-for="(entry, index) in audit.value.value?.items"
          :key="index"
          class="bd-audit-card"
        >
          <div class="bd-audit-card__head">
            <span class="bd-audit-card__action">
              {{ auditLabels[entry.action] ?? entry.action }}
            </span>
            <span class="bd-audit-card__meta kmp-tabular">
              {{ entry.operatorName }} · {{ formatTime(entry.committedAt) }}
            </span>
          </div>
          <p
            v-if="entry.amountCents !== null && entry.amountCents !== undefined"
            class="bd-audit-card__detail kmp-tabular"
          >
            处置金额 {{ formatMoney(entry.amountCents) }}
          </p>
          <p v-if="entry.reason" class="bd-audit-card__detail">
            依据 {{ entry.reason }}
          </p>
          <Button
            v-if="entry.recordId && can(permissions.record)"
            size="small"
            type="link"
            @click="showReceipt(entry.recordId)"
          >
            查看关联单 SF{{ entry.recordId }}
          </Button>
        </div>
        <div
          v-if="audit.value.value && audit.value.value.totalPages > 1"
          class="bd-pagination"
        >
          <Pagination
            :current="auditPage + 1"
            :page-size="10"
            :show-size-changer="false"
            :total="audit.value.value.total"
            @change="(page) => (auditPage = page - 1)"
          />
        </div>
      </section>

      <!-- Retention Applications -->
      <section v-if="deposit.retentions.length" class="bd-section">
        <h3 class="bd-section__title">留存申请</h3>
        <div
          v-for="item in deposit.retentions"
          :key="item.id"
          class="bd-retention-card"
        >
          <div class="bd-retention-card__head">
            <KmpStatusPill
              :label="retentionNames[item.status]"
              size="sm"
              :tone="retentionTone(item.status)"
            />
            <span class="bd-amount kmp-tabular">
              {{ formatMoney(item.amountCents) }}
            </span>
            <span class="bd-audit-card__meta">
              申请人 {{ item.requestedBy }}
            </span>
          </div>
          <p class="bd-audit-card__detail">申请依据 {{ item.reason }}</p>
          <p v-if="item.decisionReason" class="bd-audit-card__detail">
            审批依据 {{ item.decisionReason }} · 经办人 {{ item.decidedBy }}
          </p>
          <template
            v-if="
              !detail.loading.value &&
              can(permissions.approve) &&
              item.status === 'PENDING'
            "
          >
            <Button
              v-if="action !== 'decision' || retentionId !== item.id"
              size="small"
              @click="start('decision', item.id)"
            >
              办理审批
            </Button>
            <div v-else class="bd-inline-form">
              <label class="grid gap-1.5">
                审批理由
                <Input v-model:value="reason" />
              </label>
              <Alert
                v-if="
                  error || (!command.confirmation.value && command.error.value)
                "
                :message="error || command.error.value"
                show-icon
                type="error"
              />
              <Space>
                <Button @click="action = undefined">返回</Button>
                <Button danger @click="decide(item, false)">驳回</Button>
                <Button type="primary" @click="decide(item, true)">批准</Button>
              </Space>
            </div>
          </template>
        </div>
      </section>
    </div>

    <template #footer>
      <div
        v-if="
          deposit &&
          !detail.loading.value &&
          !detail.failed.value &&
          BigInt(deposit.availableCents) > 0n &&
          !action
        "
        class="bd-drawer-footer"
      >
        <Button v-if="can(permissions.retain)" @click="start('retain')">
          申请留存
        </Button>
        <Button v-if="can(permissions.refund)" @click="start('refund')">
          退还
        </Button>
        <Button
          v-if="can(permissions.charge)"
          :disabled="!depositChargeTarget(deposit)"
          type="primary"
          @click="turnIntoCharge(deposit)"
        >
          转为收费
        </Button>
      </div>
    </template>
  </Drawer>
  <BillingConfirm :command="command" />
</template>

<style scoped>
.bd-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bd-action-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.bd-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.bd-segmented {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 7px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  gap: 2px;
}

.bd-seg-btn {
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

.bd-seg-btn:hover {
  color: var(--kmp-text-primary);
}

.bd-seg-btn.is-active {
  background: var(--kmp-bg-elevated);
  color: var(--kmp-text-primary);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.bd-action-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.bd-disabled-note {
  font-size: 12.5px;
  color: var(--kmp-text-muted);
}

.bd-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bd-filter-keyword {
  width: 200px;
}

.bd-filter-date {
  width: 236px;
}

.bd-filter-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.bd-table-wrap {
  min-width: 0;
}

.bd-mono {
  font-family: var(--kmp-font-mono);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.bd-cell-primary {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.bd-cell-secondary {
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bd-amount {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bd-status-pills {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
}

.bd-pagination {
  display: flex;
  justify-content: flex-end;
}

/* Drawer Layout */
.bd-drawer-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.bd-drawer-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.bd-hero-card {
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
}

.bd-hero-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bd-hero-card__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-muted);
}

.bd-hero-card__amount {
  margin-top: 4px;
  font-size: 26px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--kmp-text-primary);
}

.bd-hero-card__breakdown {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--kmp-text-secondary);
}

.bd-hero-card__breakdown strong {
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bd-dot {
  color: var(--kmp-text-muted);
}

.bd-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.bd-kv-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bd-kv-item--full {
  grid-column: 1 / -1;
}

.bd-kv-item__k {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.bd-kv-item__v {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
  word-break: break-word;
}

.bd-drawer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: -8px;
}

.bd-inline-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.bd-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bd-section__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bd-muted-note {
  margin: 0;
  font-size: 12.5px;
  color: var(--kmp-text-muted);
}

.bd-audit-card,
.bd-retention-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--kmp-border-subtle);
  border-radius: 6px;
  background: var(--kmp-bg-subtle);
}

.bd-audit-card__head,
.bd-retention-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.bd-audit-card__action {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bd-audit-card__meta {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.bd-audit-card__detail {
  margin: 0;
  font-size: 12px;
  color: var(--kmp-text-secondary);
}

@media (max-width: 768px) {
  .bd-filter-keyword,
  .bd-filter-date {
    flex: 1 1 140px;
    width: auto;
  }
}
</style>
