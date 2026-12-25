<script setup lang="ts">
import type {
  BillingCampus,
  BillingMonthInput,
  BillingMonthRow,
  DispositionInput,
  DispositionPreview,
} from '#/api/billing-types';
import type { KmpMetricItem, KmpStatusTone } from '#/ui2/components';

import { computed, onActivated, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Input,
  Pagination,
  Select,
  Space,
  Table,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { billingErrorText } from '#/features/billing/errors';
import { positiveCents, studentLabel } from '#/features/billing/forms';
import { formatMoney, sumMoney, toMinorUnits } from '#/features/billing/money';
import { useBillingCommand } from '#/features/billing/useBillingCommand';
import { useBillingRead } from '#/features/billing/useBillingRead';
import { KmpMetricStrip, KmpStatusPill } from '#/ui2/components';

import BillingConfirm from './BillingConfirm.vue';
import BillingReadState from './BillingReadState.vue';
import DispositionForm from './DispositionForm.vue';
import { monthDispositionAmount } from './fund-limits';
import { monthDifference, unchangedMonth } from './month-review';

type MonthStatus = BillingMonthRow['status'];
const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{ requestError: [error: unknown] }>();
const statusNames: Record<MonthStatus, string> = {
  UNARCHIVED: '未归档',
  MISSING_SOURCE: '缺来源',
  NO_ACTION: '无需处理',
  PENDING: '待确认',
  PROCESSED: '已处理',
  RECONCILE: '待核差',
};
const abnormal = new Set<MonthStatus>([
  'MISSING_SOURCE',
  'RECONCILE',
  'UNARCHIVED',
]);

function monthStatusTone(value: MonthStatus): KmpStatusTone {
  switch (value) {
    case 'MISSING_SOURCE': {
      return 'danger';
    }
    case 'PENDING': {
      return 'info';
    }
    case 'PROCESSED': {
      return 'success';
    }
    case 'RECONCILE': {
      return 'warning';
    }
    default: {
      return 'neutral';
    }
  }
}

const route = useRoute();
const router = useRouter();
const api = billingApi(campus.id);
const onError = (error: unknown) => emit('requestError', error);
const access = BILLING_ACCESS;
const can = (permission: string) => campus.permissions.includes(permission);
const catalog = useBillingRead(() => campus.id, api.catalog, onError);
const classes = useBillingRead(() => campus.id, api.classes, onError);
const subjects = computed(() =>
  catalog.value.value?.subjects.filter((item) => item.kind === 'TIME'),
);
const classOptions = computed(() =>
  (classes.value.value ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
);
const subjectOptions = computed(() =>
  (subjects.value ?? []).map(({ id, name }) => ({ value: id, label: name })),
);
const maxMonth = computed(() => campus.today.slice(0, 7));

const draft = ref({
  month: campus.today.slice(0, 7),
  subjectId: undefined as string | undefined,
  clazzId: undefined as string | undefined,
  keyword: '',
});
const linkedStudentId = ref<string>();
const linkedStudent = useBillingRead(linkedStudentId, api.profile, onError);
watch(linkedStudent.value, (profile) => {
  if (!profile) return;
  draft.value.keyword = profile.student.studentNo;
  if (draft.value.subjectId) apply();
});
const applied = shallowRef<{
  month: string;
  subjectId: string;
  clazzId?: string;
  keyword?: string;
}>();
const subject = computed(() =>
  subjects.value?.find(({ id }) => id === applied.value?.subjectId),
);
const after = computed(() => subject.value?.collectionTiming === 'AFTER');
const status = ref<MonthStatus>();
const anomalies = ref(false);
const page = ref(0);
const statusFilter = computed<'ANOMALIES' | MonthStatus | undefined>(
  () => status.value ?? (anomalies.value ? 'ANOMALIES' : undefined),
);
const list = useBillingRead(
  () =>
    applied.value
      ? { ...applied.value, status: statusFilter.value, page: page.value }
      : undefined,
  ({ month, ...params }) => api.monthly(month, { ...params, size: 20 }),
  onError,
);

const summaryMetrics = computed<KmpMetricItem[]>(() => {
  const summary = list.value.value?.summary;
  if (!summary) return [];
  const items: {
    key: MonthStatus;
    tone: KmpMetricItem['tone'];
  }[] = [
    { key: 'PENDING', tone: 'info' },
    { key: 'RECONCILE', tone: 'warning' },
    { key: 'MISSING_SOURCE', tone: 'danger' },
    { key: 'UNARCHIVED', tone: 'default' },
  ];
  return items.map(({ key, tone }) => {
    const count = summary[key] ?? 0;
    return {
      key,
      label: statusNames[key],
      tone: count > 0 ? tone : 'default',
      value: `${count} 人`,
    };
  });
});

const selected = shallowRef<BillingMonthRow[]>([]);
const queue = shallowRef<BillingMonthRow[]>([]);
const paused = ref(false);
const checking = ref(false);
const queueNotice = ref('');
let generation = 0;
const queueResults = ref<{ id: string; student: string; status: string }[]>([]);
const row = shallowRef<BillingMonthRow>();
const mode = ref<'manual' | 'read' | 'reconcile'>('read');
const amount = ref('');
const evidence = ref('');
const reason = ref('');
const lineId = ref<string>();
const proofId = ref('');
const attendanceDays = ref('');
const attendedDays = ref('');
const leaveDays = ref('');
const refundableDays = ref('');
const formVersion = ref(0);
const formError = ref('');
const queryError = ref('');
const processing = ref(false);
const disposition = shallowRef<{
  input: DispositionInput;
  preview: DispositionPreview;
}>();
const showDisposition = ref(false);
const command = useBillingCommand(() => campus.id);
const profile = useBillingRead(
  () => row.value?.student.id,
  api.profile,
  onError,
);
const sourceLines = computed(
  () =>
    profile.value.value?.coverage?.filter(
      (item) =>
        item.subjectId === row.value?.subjectId &&
        item.months.some(({ month }) => month === row.value?.month),
    ) ?? [],
);
const sourceLine = computed(() =>
  sourceLines.value.find(({ id }) => id === lineId.value),
);
const suggested = computed(() => toMinorUnits(amount.value));
const positiveDelta = computed(() =>
  suggested.value !== null && row.value
    ? monthDispositionAmount(suggested.value, row.value.processedCents)
    : undefined,
);
const fundAllowed = computed(() => can(access.refund) || can(access.transfer));
const selectionTotal = computed(() =>
  sumMoney(
    selected.value.map(
      (item) =>
        monthDispositionAmount(
          item.suggestedCents ?? '0',
          item.processedCents,
        ) ?? '0',
    ),
  ).toString(),
);

const columns = [
  { title: '选中', key: 'select', width: 60 },
  { title: '学生', key: 'student', width: 196 },
  { title: '应出勤 / 实到 / 请假', key: 'days', width: 168 },
  { title: '核定 / 已处理', key: 'amount', align: 'right' as const, width: 140 },
  { title: '差额与依据', key: 'difference', width: 200 },
  { title: '状态', key: 'status', width: 104 },
  {
    title: '操作',
    key: 'action',
    align: 'right' as const,
    fixed: 'right' as const,
    width: 96,
  },
];

function query(key: string) {
  const value = route.query[key];
  return typeof value === 'string' ? value : undefined;
}
function resetReview() {
  generation++;
  queue.value = [];
  queueResults.value = [];
  selected.value = [];
  paused.value = false;
  checking.value = false;
  queueNotice.value = '';
  row.value = undefined;
}
watch([applied, statusFilter], resetReview, { flush: 'sync' });
function apply() {
  const { month, subjectId, clazzId, keyword } = draft.value;
  queryError.value = '';
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    month > campus.today.slice(0, 7) ||
    !subjectId
  ) {
    queryError.value = '请选择项目和校区当前月或更早的核对月份。';
    return;
  }
  selected.value = [];
  page.value = 0;
  applied.value = {
    month,
    subjectId,
    clazzId,
    keyword: keyword.trim() || undefined,
  };
}
watch(
  () => (route.name === 'BillingMonthly' ? route.fullPath : undefined),
  (location) => {
    if (!location) {
      close();
      return;
    }
    linkedStudentId.value = query('student');
    const month = query('month');
    const subjectId = query('subject');
    if (month) draft.value.month = month;
    if (subjectId) draft.value.subjectId = subjectId;
    if (subjectId && !linkedStudentId.value) apply();
  },
  { immediate: true },
);
onActivated(() => list.refresh());
watch(status, () => {
  page.value = 0;
  selected.value = [];
});
watch(anomalies, () => {
  status.value = undefined;
  page.value = 0;
  selected.value = [];
});
watch(
  [
    amount,
    evidence,
    attendanceDays,
    attendedDays,
    leaveDays,
    refundableDays,
    lineId,
    reason,
  ],
  () => {
    formVersion.value++;
  },
  { flush: 'sync' },
);
watch([amount, lineId, reason], () => {
  disposition.value = undefined;
  showDisposition.value = false;
});

function open(item: BillingMonthRow, nextMode: typeof mode.value) {
  row.value = item;
  mode.value = nextMode;
  amount.value = '';
  if (
    nextMode !== 'reconcile' &&
    item.suggestedCents !== null &&
    item.suggestedCents !== undefined
  ) {
    amount.value = formatMoney(item.suggestedCents);
  }
  evidence.value = nextMode === 'reconcile' ? '' : (item.evidence ?? '');
  reason.value = nextMode === 'reconcile' ? '' : (item.reason ?? '');
  lineId.value = item.lineId ?? undefined;
  proofId.value = '';
  attendanceDays.value = item.attendanceDays?.toString() ?? '';
  attendedDays.value = item.attendedDays?.toString() ?? '';
  leaveDays.value = item.leaveDays?.toString() ?? '';
  refundableDays.value = item.refundableDays?.toString() ?? '';
  showDisposition.value = false;
  disposition.value = undefined;
  formError.value = '';
  formVersion.value++;
}
function select(item: BillingMonthRow, checked: boolean) {
  selected.value = checked
    ? [
        ...selected.value.filter(
          ({ student }) => student.id !== item.student.id,
        ),
        item,
      ]
    : selected.value.filter(({ student }) => student.id !== item.student.id);
}
async function nextInQueue() {
  const next = queue.value[0];
  row.value = undefined;
  if (!next) {
    paused.value = selected.value.length > 0;
    return;
  }
  const request = ++generation;
  checking.value = true;
  queueNotice.value = '';
  try {
    const result = await api.monthly(next.month, {
      subjectId: next.subjectId,
      keyword: next.student.studentNo,
      size: 20,
    });
    if (request !== generation) return;
    const current = result.items.find(
      (item) => item.student.id === next.student.id,
    );
    if (!current || !unchangedMonth(next, current)) {
      select(next, false);
      queueNotice.value = `${studentLabel(next.student)} 的状态、金额或来源已变化，请在最新列表重新选择。`;
      close();
      list.refresh();
      return;
    }
    queue.value = queue.value.slice(1);
    open(current, 'manual');
  } catch (error) {
    if (request !== generation) return;
    onError(error);
    queueNotice.value = `无法核实 ${studentLabel(next.student)} 的最新信息。请继续核对重试。`;
    close();
  } finally {
    if (request === generation) checking.value = false;
  }
}
function beginQueue() {
  if (checking.value || command.confirmation.value) return;
  paused.value = false;
  queue.value = [...selected.value];
  void nextInQueue();
}
function close() {
  if (command.confirmation.value) return;
  generation++;
  checking.value = false;
  row.value = undefined;
  queue.value = [];
  paused.value = selected.value.length > 0;
}
function complete(item: BillingMonthRow, result: string) {
  queueResults.value = queueResults.value.filter(
    (entry) => entry.id !== item.student.id,
  );
  queueResults.value.push({
    id: item.student.id,
    student: studentLabel(item.student),
    status: result,
  });
  select(item, false);
  list.refresh();
  void nextInQueue();
}
function showRecord(id: string) {
  void router.push({
    name: 'BillingRecords',
    query: { campus: campus.id, record: id },
  });
}
function takePayment(item: BillingMonthRow) {
  void router.push({
    name: 'BillingCharge',
    query: {
      campus: campus.id,
      student: item.student.id,
      subject: item.subjectId,
      month: item.month,
    },
  });
}
function setDisposition(input: DispositionInput, preview: DispositionPreview) {
  disposition.value = { input, preview };
  showDisposition.value = false;
}
async function review() {
  const item = row.value;
  if (!item || processing.value || command.confirmation.value) return;
  const caseReason = reason.value.trim();
  const basis = evidence.value.trim();
  if (!caseReason || !basis) {
    formError.value = '请分别填写人工依据和办理原因。';
    return;
  }
  formError.value = '';
  const label = studentLabel(item.student);
  const context = [
    label,
    `${item.month} · ${subject.value?.name ?? item.subjectId}`,
    `依据 ${basis}`,
    `原因 ${caseReason}`,
  ];
  const failure = (error: unknown) => {
    onError(error);
    if (mode.value === 'reconcile') {
      void api
        .monthly(item.month, {
          subjectId: item.subjectId,
          keyword: item.student.studentNo,
          size: 20,
        })
        .then((result) => {
          if (row.value !== item) return;
          const current = result.items.find(
            ({ student }) => student.id === item.student.id,
          );
          if (current) row.value = current;
        })
        .catch(onError);
    }
    disposition.value = undefined;
    list.refresh();
    profile.refresh();
  };
  if (mode.value === 'reconcile') {
    const cents = positiveCents(amount.value);
    if (
      !cents ||
      !item.remainingDeltaCents ||
      BigInt(cents) > BigInt(item.remainingDeltaCents)
    ) {
      formError.value = '核差金额须大于零且不超过待核差金额。';
      return;
    }
    const receiptRecord = proofId.value.trim() || undefined;
    if (receiptRecord && !/^\d+$/.test(receiptRecord)) {
      formError.value = '请输入有效收费记录标识。';
      return;
    }
    command.prepare({
      receiptAction: 'RECONCILE_MONTH',
      title: '确认人工核差',
      acceptText: '登记实际处理',
      details: [
        ...context,
        `本次处理 ${formatMoney(cents)} · 剩余 ${formatMoney((BigInt(item.remainingDeltaCents) - BigInt(cents)).toString())}`,
        receiptRecord ? `已登记凭据 SF${receiptRecord}` : '本次仅登记核差依据',
      ],
      submit: (commandId) =>
        api.reconcile(item.month, {
          commandId,
          studentId: item.student.id,
          subjectId: item.subjectId,
          expectedVersion: item.version,
          amountCents: cents,
          evidence: basis,
          reason: caseReason,
          recordId: receiptRecord,
          confirmed: true,
        }),
      onSuccess: () => complete(item, `已登记核差 ${formatMoney(cents)} 元`),
      onRejected: failure,
    });
    return;
  }
  const cents = suggested.value;
  const days = [
    attendanceDays.value,
    attendedDays.value,
    leaveDays.value,
    refundableDays.value,
  ];
  if (
    cents === null ||
    days.some((value) => value !== '' && !/^\d{1,2}$/.test(value))
  ) {
    formError.value = '请输入非负金额，天数使用非负整数。';
    return;
  }
  const numberOfDays = (value: string) =>
    value === '' ? undefined : Number(value);
  const data: BillingMonthInput = {
    studentId: item.student.id,
    subjectId: item.subjectId,
    amountCents: cents,
    reason: caseReason,
    evidence: basis,
    attendanceDays: numberOfDays(attendanceDays.value),
    attendedDays: numberOfDays(attendedDays.value),
    leaveDays: numberOfDays(leaveDays.value),
    refundableDays: numberOfDays(refundableDays.value),
    lineId: after.value ? undefined : lineId.value,
    disposition: disposition.value?.input,
  };
  const distribution = disposition.value?.preview;
  const version = formVersion.value;
  processing.value = true;
  try {
    const result = await api.previewMonth(item.month, data);
    if (row.value !== item || version !== formVersion.value) return;
    if (
      result.row.version !== item.version ||
      result.row.student.id !== item.student.id ||
      result.row.month !== item.month ||
      result.row.subjectId !== item.subjectId ||
      result.row.suggestedCents !== cents
    ) {
      if (result.row.version === item.version) {
        formError.value = '预览对象或金额已变化，请重新核对。';
      } else {
        select(item, false);
        queueNotice.value = `${studentLabel(item.student)} 的核定版本已变化，请在最新列表重新选择。`;
        close();
      }
      list.refresh();
      return;
    }
    let acceptText = '登记人工依据';
    if (distribution) {
      acceptText =
        BigInt(distribution.externalRefundCents) > 0n
          ? '确认已退并保存'
          : '确认处置并保存';
    } else if (after.value && BigInt(cents) > 0n) {
      acceptText = '确认待收费';
    }
    command.prepare({
      receiptAction: 'REVIEW_MONTH',
      title: '核对人工月度费用',
      acceptText,
      details: [
        ...context,
        `人工核定 ${formatMoney(cents)} · 处理后净额 ${formatMoney(result.row.processedCents)} · ${statusNames[result.row.status]}`,
        ...(distribution
          ? [
              `恢复余额 ${formatMoney(distribution.restoreBalanceCents)} · 恢复预收 ${formatMoney(distribution.restoreDepositCents)} · 实退 ${formatMoney(distribution.externalRefundCents)} · 转余额 ${formatMoney(distribution.transferCents)}`,
              ...(data.disposition?.channelId
                ? [
                    `实退渠道 ${catalog.value.value?.settings.channels.find(({ id }) => id === data.disposition?.channelId)?.name ?? data.disposition.channelId} · ${data.disposition.refundDate}`,
                  ]
                : []),
            ]
          : []),
        ...(data.lineId ? [`原收费明细 ${data.lineId}`] : []),
      ],
      submit: (commandId) =>
        api.saveMonth(item.month, {
          ...data,
          commandId,
          previewToken: result.previewToken,
          confirmed: true,
        }),
      onSuccess: () =>
        complete(
          item,
          `${distribution ? '已处置' : '已登记人工依据'} · 核定 ${formatMoney(cents)} 元 · ${basis}`,
        ),
      onRejected: failure,
    });
  } catch (error) {
    if (row.value !== item || version !== formVersion.value) return;
    onError(error);
    formError.value = billingErrorText(error);
  } finally {
    processing.value = false;
  }
}
</script>

<template>
  <div class="bm-page">
    <!-- Single-Row Filter Bar (antdv-next Month DatePicker) -->
    <div class="bm-filter-row">
      <DatePicker
        v-model:value="draft.month"
        :allow-clear="false"
        aria-label="核对月份"
        class="bm-filter-month"
        :disabled-date="(date) => date.format('YYYY-MM') > maxMonth"
        format="YYYY-MM"
        picker="month"
        placeholder="核对月份"
        value-format="YYYY-MM"
      />
      <Select
        v-model:value="draft.subjectId"
        allow-clear
        aria-label="项目"
        class="bm-filter-select"
        :options="subjectOptions"
        placeholder="请选择项目"
      />
      <Select
        v-model:value="draft.clazzId"
        allow-clear
        aria-label="班级"
        class="bm-filter-select"
        :options="classOptions"
        placeholder="全部班级"
      />
      <Input
        v-model:value="draft.keyword"
        allow-clear
        aria-label="姓名或学籍号"
        class="bm-filter-keyword"
        placeholder="姓名或学籍号"
        @press-enter="apply"
      />
      <Button type="primary" @click="apply">预览</Button>
    </div>

    <Alert
      description="根据已查验的人工依据填写天数、金额及来源。核差只登记实际处理，不会自动收款。"
      message="仅可人工核对"
      show-icon
      type="info"
    />
    <Alert v-if="queryError" :message="queryError" show-icon type="error" />
    <BillingReadState
      :failed="catalog.failed.value"
      message="收费项目读取失败。"
      @retry="catalog.refresh"
    />
    <BillingReadState
      :failed="classes.failed.value"
      message="班级读取失败。"
      @retry="classes.refresh"
    />
    <BillingReadState :failed="list.failed.value" @retry="list.refresh" />

    <div v-if="!applied" class="bm-empty-guide">
      请选择月份和收费项目，查看待核对学生。
    </div>

    <template v-else>
      <div class="bm-sub-bar">
        <h2 class="bm-section-title kmp-tabular">
          {{ applied.month }} · {{ subject?.name ?? applied.subjectId }}
        </h2>
        <div class="bm-sub-filters">
          <Select
            v-model:value="status"
            allow-clear
            aria-label="状态"
            class="bm-filter-status"
            :options="
              Object.entries(statusNames)
                .filter(([key]) => !anomalies || abnormal.has(key as MonthStatus))
                .map(([value, label]) => ({ value, label }))
            "
            placeholder="全部状态"
          />
          <Checkbox v-model:checked="anomalies">只看异常</Checkbox>
        </div>
      </div>

      <!-- Summary Metric Strip -->
      <div v-if="summaryMetrics.length && !list.failed.value" aria-live="polite">
        <KmpMetricStrip :items="summaryMetrics" />
      </div>

      <!-- Review Queue Banner -->
      <section
        v-if="selected.length || queueResults.length || queueNotice"
        aria-live="polite"
        class="bm-queue-panel"
      >
        <div class="bm-queue-head">
          <strong class="bm-queue-title kmp-tabular">
            本轮已登记 {{ queueResults.length }} 人 · 待核对
            {{ selected.length }} 人
          </strong>
          <span v-if="checking" class="bm-muted-note">
            正在复核最新金额与状态…
          </span>
          <Button
            v-if="selected.length"
            :disabled="list.loading.value || list.failed.value"
            :loading="checking"
            size="small"
            type="primary"
            @click="beginQueue"
          >
            {{ paused ? '继续核对' : '核对选中项' }}
          </Button>
        </div>
        <p v-if="selected.length" class="bm-queue-meta kmp-tabular">
          待核对差额 <strong>{{ formatMoney(selectionTotal) }}</strong> 元 ·
          {{ selected.map((item) => studentLabel(item.student)).join('、') }}
        </p>
        <p v-if="queueNotice" class="bm-queue-alert" role="alert">
          {{ queueNotice }}
        </p>
        <p
          v-for="result in queueResults"
          :key="result.id"
          class="bm-queue-result"
        >
          {{ result.student }} · {{ result.status }}
        </p>
      </section>

      <!-- High-Density .kmp-table -->
      <div v-if="!list.failed.value" class="kmp-table bm-table-wrap">
        <Table
          class="billing-table"
          :columns="columns"
          :data-source="list.value.value?.items ?? []"
          :loading="list.loading.value"
          :pagination="false"
          :row-key="(item: BillingMonthRow) => item.student.id"
          :scroll="{ x: 920 }"
          size="small"
        >
          <template #emptyText>没有符合条件的月度核对记录。</template>
          <template #bodyCell="{ column, record: item }">
            <Checkbox
              v-if="
                column.key === 'select' &&
                !after &&
                can(access.month) &&
                fundAllowed &&
                item.status === 'PENDING' &&
                item.suggestedCents !== null &&
                item.suggestedCents !== undefined &&
                item.lineId
              "
              :aria-label="`选择 ${item.student.name}`"
              :checked="
                selected.some(({ student }) => student.id === item.student.id)
              "
              :disabled="checking"
              @change="(event) => select(item, Boolean(event.target.checked))"
            />
            <span v-else-if="column.key === 'student'" class="bm-cell-primary">
              {{ studentLabel(item.student) }}
            </span>
            <div v-else-if="column.key === 'days'" class="bm-cell-stack kmp-tabular">
              <span class="bm-cell-primary">
                {{ item.attendanceDays ?? '—' }} /
                {{ item.attendedDays ?? '—' }} /
                {{ item.leaveDays ?? '—' }}
              </span>
              <span class="bm-cell-sub">
                可退 {{ item.refundableDays ?? '—' }} 天
              </span>
            </div>
            <div
              v-else-if="column.key === 'amount'"
              class="bm-cell-stack bm-cell-right kmp-tabular"
            >
              <span class="bm-amount">{{ formatMoney(item.suggestedCents) }}</span>
              <span class="bm-cell-sub">
                已处理 {{ formatMoney(item.processedCents) }}
              </span>
            </div>
            <div v-else-if="column.key === 'difference'" class="bm-cell-stack">
              <span class="bm-cell-primary kmp-tabular">
                {{ monthDifference(item) }}
              </span>
              <span
                class="bm-cell-sub"
                :title="item.evidence ?? undefined"
              >
                {{ item.evidence || '待补人工依据' }}
              </span>
            </div>
            <KmpStatusPill
              v-else-if="column.key === 'status'"
              :label="statusNames[item.status as MonthStatus]"
              size="sm"
              :tone="monthStatusTone(item.status as MonthStatus)"
            />
            <Space v-else-if="column.key === 'action' && !checking" wrap>
              <Button
                v-if="item.status === 'RECONCILE' && can(access.reconcile)"
                size="small"
                type="link"
                @click="open(item, 'reconcile')"
              >
                核差
              </Button>
              <Button
                v-else-if="
                  after && item.status === 'PENDING' && can(access.charge)
                "
                size="small"
                type="link"
                @click="takePayment(item)"
              >
                去收费
              </Button>
              <Button
                v-else
                size="small"
                type="link"
                @click="
                  open(
                    item,
                    can(access.month) && item.status !== 'RECONCILE'
                      ? 'manual'
                      : 'read',
                  )
                "
              >
                {{ can(access.month) ? '核对' : '查看' }}
              </Button>
            </Space>
          </template>
        </Table>
      </div>

      <!-- Right-Aligned Pagination -->
      <div v-if="list.value.value && !list.failed.value" class="bm-pagination">
        <Pagination
          :current="page + 1"
          :page-size="20"
          :show-size-changer="false"
          :show-total="(total: number) => `共 ${total} 条`"
          :total="list.value.value.total"
          @change="(current) => (page = current - 1)"
        />
      </div>
    </template>
  </div>

  <Drawer
    v-if="route.name === 'BillingMonthly'"
    :mask-closable="false"
    :open="Boolean(row)"
    :title="
      row
        ? `${mode === 'reconcile' ? '月度核差' : '月度人工核对'} · ${row.student.name}`
        : '月度人工核对'
    "
    width="min(100vw, 640px)"
    @close="close"
  >
    <div v-if="row" :key="row.student.id" class="bm-drawer-content">
      <!-- Drawer Summary Hero -->
      <section class="bm-drawer-hero">
        <div class="bm-drawer-hero__head">
          <span class="bm-cell-primary">
            {{ studentLabel(row.student) }} ·
            <span class="kmp-tabular">{{ row.month }}</span>
          </span>
          <KmpStatusPill
            :label="statusNames[row.status]"
            size="sm"
            :tone="monthStatusTone(row.status)"
          />
        </div>
        <div class="bm-drawer-hero__nums kmp-tabular">
          <span>
            人工核定 <strong>{{ formatMoney(row.suggestedCents) }}</strong>
          </span>
          <span class="bm-dot">·</span>
          <span>
            已处理 <strong>{{ formatMoney(row.processedCents) }}</strong>
          </span>
        </div>
        <p
          v-if="row.status === 'RECONCILE' && row.deltaCents"
          class="bm-drawer-hero__sub kmp-tabular"
        >
          {{ BigInt(row.deltaCents) < 0n ? '已处理超出核定' : '待补处理' }} ·
          仍待核差 <strong>{{ formatMoney(row.remainingDeltaCents) }}</strong>
        </p>
        <p
          v-if="row.deltaCents !== null && row.deltaCents !== undefined"
          class="bm-drawer-hero__sub kmp-tabular"
        >
          核定减已处理 {{ formatMoney(row.deltaCents) }} · 已核差
          {{ formatMoney(row.resolvedCents) }} · 剩余
          {{ formatMoney(row.remainingDeltaCents) }}
        </p>
        <p v-if="row.evidence" class="bm-drawer-hero__sub">
          已登记依据 {{ row.evidence }}
        </p>
      </section>

      <div
        v-if="selected.some((item) => item.student.id === row?.student.id)"
        class="bm-queue-notice kmp-tabular"
      >
        本轮已登记 {{ queueResults.length }} 人 · 待核对
        {{ selected.length }} 人（含当前） · 关闭后可继续，未提交的输入不保留
      </div>

      <template v-if="mode !== 'read'">
        <label class="grid gap-1.5">
          人工依据
          <Input v-model:value="evidence" />
        </label>
        <label class="grid gap-1.5">
          办理原因
          <Input v-model:value="reason" />
        </label>
        <label class="grid gap-1.5">
          {{ mode === 'reconcile' ? '本次实际处理' : '人工核定' }}金额（元）
          <Input v-model:value="amount" class="kmp-tabular" inputmode="decimal" />
        </label>
        <template v-if="mode === 'manual'">
          <div class="billing-toolbar">
            <label>
              应出勤日
              <Input
                v-model:value="attendanceDays"
                class="kmp-tabular"
                inputmode="numeric"
              />
            </label>
            <label>
              实到日
              <Input
                v-model:value="attendedDays"
                class="kmp-tabular"
                inputmode="numeric"
              />
            </label>
            <label>
              请假天数
              <Input
                v-model:value="leaveDays"
                class="kmp-tabular"
                inputmode="numeric"
              />
            </label>
            <label>
              可退天数
              <Input
                v-model:value="refundableDays"
                class="kmp-tabular"
                inputmode="numeric"
              />
            </label>
          </div>
          <template v-if="!after">
            <BillingReadState
              :failed="profile.failed.value"
              message="原收费明细读取失败。"
              @retry="profile.refresh"
            />
            <label class="grid gap-1.5">
              原收费明细
              <Select
                v-model:value="lineId"
                allow-clear
                :disabled="BigInt(row.processedCents) > 0n"
                :loading="profile.loading.value"
                :options="
                  sourceLines.map((item) => ({
                    value: item.id,
                    label: `${item.rateName} · SF${item.recordId} · 原行可处理 ${formatMoney(item.remainingCents)}`,
                  }))
                "
              />
            </label>
            <p
              v-if="!profile.loading.value && !sourceLines.length"
              class="bm-muted-note"
            >
              缺少同月同项目原收费行，可先登记人工依据。
            </p>
            <Space wrap>
              <Button
                v-if="sourceLine && can(access.record)"
                size="small"
                type="link"
                @click="showRecord(sourceLine.recordId)"
              >
                查看原收费行与月额度
              </Button>
              <Button
                v-if="
                  positiveDelta && sourceLine && fundAllowed && !showDisposition
                "
                size="small"
                @click="showDisposition = true"
              >
                {{ disposition ? '重新核对资金去向' : '核对资金去向' }}
              </Button>
            </Space>
            <DispositionForm
              v-if="showDisposition && row && sourceLine && positiveDelta"
              allow-transfer
              :campus="campus"
              :default-month="row.month"
              embedded
              :fixed-amount-cents="positiveDelta"
              :months="sourceLine.months"
              :remaining-cents="sourceLine.remainingCents"
              source="LINE"
              :source-allocations="sourceLine.depositSources"
              :source-id="sourceLine.id"
              :source-label="`${row.student.name} · ${sourceLine.subjectName}`"
              @cancel="showDisposition = false"
              @request-error="onError"
              @reviewed="setDisposition"
            />
            <p v-if="disposition" class="bm-disposition-badge kmp-tabular">
              已核对
              {{ disposition.input.kind === 'TRANSFER' ? '转余额' : '退费' }}
              {{ formatMoney(disposition.input.amountCents) }}
            </p>
          </template>
        </template>
        <label v-else class="grid gap-1.5">
          已登记收费记录标识（有实际收退时填写）
          <Input v-model:value="proofId" class="kmp-tabular" inputmode="numeric" />
        </label>
      </template>

      <Alert
        v-if="formError || (!command.confirmation.value && command.error.value)"
        :message="formError || command.error.value"
        show-icon
        type="error"
      />
    </div>

    <template #footer>
      <div v-if="row && mode !== 'read'" class="bm-drawer-footer">
        <Button
          v-if="selected.some((item) => item.student.id === row?.student.id)"
          :disabled="processing"
          @click="nextInQueue"
        >
          暂缓此项
        </Button>
        <Button
          :disabled="showDisposition"
          :loading="processing"
          type="primary"
          @click="review"
        >
          {{
            mode === 'reconcile'
              ? '核对实际处置'
              : disposition
                ? '核对并确认资金处理'
                : after
                  ? '核对待收费'
                  : '核对人工依据'
          }}
        </Button>
      </div>
    </template>
  </Drawer>
  <BillingConfirm :command="command" />
</template>

<style scoped>
.bm-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bm-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bm-filter-month {
  width: 144px;
}

.bm-filter-select {
  width: 152px;
}

.bm-filter-keyword {
  width: 196px;
}

.bm-filter-status {
  width: 136px;
}

.bm-empty-guide {
  padding: 20px 16px;
  border: 1px dashed var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-muted);
  font-size: 13px;
  text-align: center;
}

.bm-sub-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.bm-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bm-sub-filters {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.bm-queue-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.bm-queue-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bm-queue-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bm-queue-meta {
  margin: 0;
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
  word-break: break-word;
}

.bm-queue-alert {
  margin: 0;
  font-size: 12.5px;
  color: var(--kmp-status-danger-fg);
}

.bm-queue-result {
  margin: 0;
  font-size: 12px;
  color: var(--kmp-text-muted);
  word-break: break-word;
}

.bm-muted-note {
  margin: 0;
  font-size: 12.5px;
  color: var(--kmp-text-muted);
}

.bm-table-wrap {
  min-width: 0;
}

.bm-cell-stack {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  line-height: 1.3;
}

.bm-cell-right {
  align-items: flex-end;
}

.bm-cell-primary {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.bm-cell-sub {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-amount {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bm-pagination {
  display: flex;
  justify-content: flex-end;
}

/* Drawer */
.bm-drawer-content {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bm-drawer-hero {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.bm-drawer-hero__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bm-drawer-hero__nums {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--kmp-text-secondary);
}

.bm-drawer-hero__nums strong {
  color: var(--kmp-text-primary);
  font-weight: 600;
}

.bm-dot {
  color: var(--kmp-text-muted);
}

.bm-drawer-hero__sub {
  margin: 0;
  font-size: 12px;
  color: var(--kmp-text-muted);
  word-break: break-word;
}

.bm-queue-notice {
  padding: 8px 12px;
  border: 1px solid var(--kmp-border);
  border-radius: 6px;
  background: var(--kmp-bg-subtle);
  font-size: 12px;
  color: var(--kmp-text-secondary);
}

.bm-disposition-badge {
  margin: 0;
  padding: 8px 12px;
  border-radius: 6px;
  background: var(--kmp-status-info-bg);
  color: var(--kmp-status-info-fg);
  font-size: 12.5px;
  font-weight: 500;
}

.bm-drawer-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 768px) {
  .bm-filter-month,
  .bm-filter-select,
  .bm-filter-keyword {
    flex: 1 1 140px;
    width: auto;
  }
}
</style>
