<script setup lang="ts">
import type {
  BillingCampus,
  BillingReceipt,
  BillingStudent,
  ChargeInput,
  ChargePreview,
} from '#/api/billing-types';
import type { KmpMetricItem, KmpStatusTone } from '#/ui2/components';

import { computed, ref } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Input,
  Modal,
  Select,
  Table,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import {
  matchesChargeReceipt,
  sameChargeTerms,
  servicePeriod,
} from '#/features/billing/charge-review';
import { commandOutcome } from '#/features/billing/command-outcome';
import {
  billingErrorStatus,
  billingErrorText,
} from '#/features/billing/errors';
import { positiveCents, studentLabel } from '#/features/billing/forms';
import { formatMoney, sumMoney } from '#/features/billing/money';
import { useBillingRead } from '#/features/billing/useBillingRead';
import { usePendingBillingReceipts } from '#/features/billing/usePendingBillingReceipts';
import { KmpMetricStrip, KmpStatusPill } from '#/ui2/components';

import ChargeEditor from './ChargeEditor.vue';
import { useBillingDecision } from './useBillingDecision';

interface BatchRow {
  student: BillingStudent;
  input?: ChargeInput;
  preview?: ChargePreview;
  channelId?: string;
  amount: string;
  selected: boolean;
  state: 'BLOCKED' | 'FAILED' | 'READY' | 'SUCCESS' | 'UNKNOWN';
  error?: string;
  commandId?: string;
  submitted?: ChargeInput & {
    commandId: string;
    previewToken: string;
    confirmed: boolean;
  };
  receipt?: BillingReceipt;
  clearPending?: () => void;
  detailed?: boolean;
}
const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{ requestError: [error: unknown] }>();
const route = useRoute();
const router = useRouter();
const { ask, BillingDecision } = useBillingDecision();
const api = billingApi(campus.id);
const pending = usePendingBillingReceipts(() => campus.id);
const onError = (error: unknown) => emit('requestError', error);
const classes = useBillingRead(() => campus.id, api.classes, onError);
const catalog = useBillingRead(() => campus.id, api.catalog, onError);
const clazzId = ref(
  typeof route.query.clazz === 'string' ? route.query.clazz : undefined,
);
const subjectId = ref(
  typeof route.query.subject === 'string' ? route.query.subject : undefined,
);
const dateFrom = ref(`${campus.today.slice(0, 7)}-01`);
const dateTo = ref(campus.today);
const defaultChannel = ref<string>();
const rows = ref<BatchRow[]>([]);
const editedRow = ref<BatchRow>();
const busy = ref(false);
const batchNotice = ref('');
const confirmOpen = ref(false);
const anomalies = ref(false);
const latestCondition = ref('');
const selected = computed(() =>
  rows.value.filter(
    (row) =>
      row.selected &&
      (!anomalies.value || row.state === 'FAILED') &&
      (row.state === 'READY' || row.state === 'FAILED') &&
      row.preview &&
      row.input,
  ),
);
const received = computed(() =>
  sumMoney(
    selected.value.map((row) =>
      row.detailed
        ? (row.preview?.receivedCents ?? '0')
        : (positiveCents(row.amount) ?? '0'),
    ),
  ).toString(),
);
const totals = computed(() => {
  const sum = (key: 'balanceCents' | 'depositCents' | 'dueCents') =>
    sumMoney(selected.value.map((row) => row.preview?.[key] ?? '0')).toString();
  return {
    due: sum('dueCents'),
    balance: sum('balanceCents'),
    deposit: sum('depositCents'),
  };
});
const unknown = computed(() =>
  rows.value.filter((row) => row.state === 'UNKNOWN'),
);
const success = computed(() =>
  rows.value.filter((row) => row.state === 'SUCCESS'),
);
const failures = computed(() =>
  rows.value.filter((row) => row.state === 'FAILED'),
);
const shownRows = computed(() =>
  rows.value.filter(
    (row) =>
      !anomalies.value || ['BLOCKED', 'FAILED', 'UNKNOWN'].includes(row.state),
  ),
);
const conditions = computed(() =>
  JSON.stringify([
    clazzId.value,
    subjectId.value,
    dateFrom.value,
    dateTo.value,
    defaultChannel.value,
  ]),
);
const classOptions = computed(() =>
  (classes.value.value ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
);
const timeSubjectOptions = computed(() =>
  (
    catalog.value.value?.subjects.filter(
      (item) => item.kind === 'TIME' && item.active,
    ) ?? []
  ).map(({ id, name }) => ({ value: id, label: name })),
);
const columns = [
  { key: 'student', title: '学生', width: 210 },
  { key: 'charge', title: '适用标准 / 期间', width: 205 },
  { key: 'due', title: '应缴（元）', width: 120, align: 'right' as const },
  { key: 'paid', title: '实收 / 渠道', width: 250 },
  { key: 'status', title: '处理', width: 220 },
];
const channels = computed(
  () =>
    catalog.value.value?.settings.channels
      .filter((channel) => channel.active)
      .map((channel) => ({ value: channel.id, label: channel.name })) ?? [],
);
const labels: Record<BatchRow['state'], string> = {
  BLOCKED: '预检异常',
  FAILED: '登记失败',
  READY: '待核实',
  SUCCESS: '已登记',
  UNKNOWN: '待核对回执',
};

function rowTone(state: BatchRow['state']): KmpStatusTone {
  switch (state) {
    case 'BLOCKED':
    case 'UNKNOWN': {
      return 'warning';
    }
    case 'FAILED': {
      return 'danger';
    }
    case 'SUCCESS': {
      return 'success';
    }
    default: {
      return 'info';
    }
  }
}

const stageLabel = computed(() =>
  success.value.length || failures.value.length
    ? '办理结果'
    : rows.value.length
      ? '逐人核对'
      : '选择范围',
);

const stageTone = computed<KmpStatusTone>(() =>
  success.value.length || failures.value.length
    ? failures.value.length
      ? 'warning'
      : 'success'
    : rows.value.length
      ? 'info'
      : 'neutral',
);

const batchMetrics = computed<KmpMetricItem[]>(() => [
  {
    key: 'selected',
    label: '已选',
    tone: selected.value.length > 0 ? 'info' : 'default',
    value: `${selected.value.length} 人`,
  },
  {
    key: 'success',
    label: '已登记',
    tone: success.value.length > 0 ? 'success' : 'default',
    value: `${success.value.length} 人`,
  },
  {
    key: 'failed',
    label: '失败',
    tone: failures.value.length > 0 ? 'danger' : 'default',
    value: `${failures.value.length} 人`,
  },
  {
    key: 'unknown',
    label: '待核回执',
    tone: unknown.value.length > 0 ? 'warning' : 'default',
    value: `${unknown.value.length} 人`,
  },
  {
    key: 'received',
    label: '本次外收',
    tone: 'info',
    value: `${formatMoney(received.value)} 元`,
  },
]);

function goBack() {
  void router.push({
    name: 'BillingCharge',
    query: {
      campus: campus.id,
      clazz: clazzId.value,
      subject: subjectId.value,
    },
  });
}

async function createPreview() {
  if (busy.value || unknown.value.length > 0) return;
  if (
    !clazzId.value ||
    !subjectId.value ||
    !dateFrom.value ||
    !dateTo.value ||
    dateFrom.value > dateTo.value
  ) {
    batchNotice.value = '请选择班级、项目和有效期间。';
    return;
  }
  const subject = catalog.value.value?.subjects.find(
    ({ id }) => id === subjectId.value,
  );
  if (!subject || subject.kind !== 'TIME') {
    batchNotice.value = '请选择按时间收费的项目，按次收费可在单生页面办理。';
    return;
  }
  const condition = conditions.value;
  busy.value = true;
  batchNotice.value = '';
  try {
    const result = await api.students({
      clazzId: clazzId.value,
      departed: false,
      size: 100,
      page: 0,
    });
    if (result.total > 100) {
      batchNotice.value = '批次最多支持 100 人，请改用更小的班级范围。';
      return;
    }
    const profiles = await Promise.allSettled(
      result.items.map((student) => api.profile(student.id)),
    );
    const drafts: BatchRow[] = result.items.map((student, index) => {
      const profile = profiles[index];
      if (profile?.status === 'rejected') {
        onError(profile.reason);
        return {
          student,
          amount: '',
          selected: false,
          state: 'BLOCKED',
          error: billingErrorText(profile.reason),
        };
      }
      const plan =
        profile?.status === 'fulfilled' &&
        profile.value.student.id === student.id
          ? profile.value.plans.find(
              (item) =>
                item.subjectId === subject.id &&
                item.active &&
                item.startDate <= dateFrom.value &&
                (!item.endDate || item.endDate >= dateTo.value),
            )
          : undefined;
      if (!plan || BigInt(plan.effectiveCents) === 0n) {
        return {
          student,
          amount: '',
          selected: false,
          state: 'BLOCKED',
          error: plan ? '无需缴费' : '此期间没有适用收费方案',
        };
      }
      return {
        student,
        amount: '',
        selected: false,
        state: 'READY',
        channelId: defaultChannel.value,
        input: {
          studentId: student.id,
          channels: [],
          lines: [
            {
              rateId: plan.rateId,
              startDate: dateFrom.value,
              endDate: dateTo.value,
            },
          ],
        },
      };
    });
    const items = drafts.flatMap(({ input }) => (input ? [input] : []));
    if (items.length > 0) {
      const previews = await api.previewBatch(items);
      for (const row of drafts) {
        const entry = previews.items.find(
          ({ studentId }) => row.student.id === studentId,
        );
        if (!row.input) continue;
        row.preview = entry?.preview;
        if (!entry?.preview || entry.preview.warnings.length > 0) {
          row.state = 'BLOCKED';
          row.error =
            entry?.error?.reason ??
            entry?.preview?.warnings
              .map((warning) => warning.reason)
              .join('；') ??
            '无法获取预览';
        }
      }
    }
    if (condition !== conditions.value) return;
    latestCondition.value = condition;
    rows.value = drafts;
    if (drafts.length === 0) batchNotice.value = '未找到匹配学生。';
  } catch (error) {
    onError(error);
    batchNotice.value = billingErrorText(error);
  } finally {
    busy.value = false;
  }
}

function requestPreview() {
  if (rows.value.length > 0 && latestCondition.value !== conditions.value) {
    ask({
      title: '重新生成批次预览？',
      content:
        '已录入的实收、勾选和失败行编辑将清除，已登记记录可在收费记录中查看。',
      onOk: createPreview,
    });
  } else if (rows.value.length === 0) {
    void createPreview();
  }
}

function confirmRows() {
  if (
    conditions.value !== latestCondition.value ||
    busy.value ||
    unknown.value.length > 0
  )
    return;
  for (const row of selected.value) {
    if (
      !row.detailed &&
      (positiveCents(row.amount) !== row.preview?.externalCents ||
        !row.channelId)
    ) {
      batchNotice.value = `${row.student.name} 的外部实收应等于预览应收，并明确渠道。`;
      return;
    }
  }
  batchNotice.value = '';
  confirmOpen.value = selected.value.length > 0;
}

async function submitRows() {
  if (busy.value || !confirmOpen.value) return;
  const targets = selected.value;
  if (targets.length === 0) return;
  busy.value = true;
  confirmOpen.value = false;
  batchNotice.value = '';
  try {
    const prepared = await Promise.all(
      targets.map(async (row) => {
        const amountCents = positiveCents(row.amount);
        if (!row.input) return;
        let input = row.input;
        if (!row.detailed) {
          if (!row.channelId || !amountCents) return;
          input = {
            ...input,
            channels: [{ channelId: row.channelId, amountCents }],
          };
        }
        try {
          const fresh = await api.previewCharge(input);
          const original = row.preview;
          if (
            !original ||
            !sameChargeTerms(original, fresh) ||
            (row.detailed
              ? fresh.receivedCents !== original.receivedCents
              : fresh.receivedCents !== amountCents)
          ) {
            row.preview = fresh;
            row.state = 'BLOCKED';
            row.selected = false;
            row.error = '收费条件发生变化，请重新核对本行后再登记。';
            return;
          }
          row.commandId = crypto.randomUUID();
          row.submitted = {
            ...input,
            commandId: row.commandId,
            previewToken: fresh.previewToken,
            confirmed: true,
          };
          return row.submitted;
        } catch (error) {
          onError(error);
          row.state = 'FAILED';
          row.error = billingErrorText(error);
        }
      }),
    );
    const commands = prepared.filter((item) => item !== undefined);
    if (commands.length === 0) return;
    for (const row of targets) {
      if (row.submitted && commands.includes(row.submitted))
        row.clearPending = pending.remember(row.submitted.commandId);
    }
    try {
      const response = await api.saveBatch(commands);
      for (const item of commands) {
        const row = targets.find(
          ({ student }) => student.id === item.studentId,
        );
        const result = response.items.find(
          ({ studentId }) => studentId === item.studentId,
        );
        if (!row) continue;
        if (
          result?.receipt &&
          !matchesChargeReceipt(result.receipt, item.commandId)
        ) {
          row.state = 'UNKNOWN';
          row.error = '回执与本次登记不一致，请核对原编号，请勿再次收款。';
          continue;
        }
        if (result?.receipt || result?.error) row.clearPending?.();
        if (result?.receipt) {
          row.receipt = result.receipt;
          row.state = 'SUCCESS';
          row.selected = false;
          row.error = undefined;
        } else {
          row.state = result?.error ? 'FAILED' : 'UNKNOWN';
          row.error = result?.error?.reason ?? '登记结果待核实，请勿再次收款。';
        }
      }
    } catch (error) {
      onError(error);
      for (const row of targets.filter(
        ({ submitted }) => submitted && commands.includes(submitted),
      )) {
        row.state =
          commandOutcome(billingErrorStatus(error)) === 'unknown'
            ? 'UNKNOWN'
            : 'FAILED';
        if (row.state === 'FAILED') row.clearPending?.();
        row.error =
          row.state === 'UNKNOWN'
            ? '登记结果待核实，请勿再次收款。'
            : billingErrorText(error);
      }
    }
  } finally {
    busy.value = false;
  }
}

async function checkReceipt(row: BatchRow) {
  if (busy.value || !row.commandId || !row.submitted) return;
  busy.value = true;
  try {
    const receipt = await api.receipt(row.commandId);
    if (receipt) {
      if (!matchesChargeReceipt(receipt, row.commandId))
        throw new Error('回执不匹配');
      row.clearPending?.();
      row.receipt = receipt;
      row.state = 'SUCCESS';
      row.selected = false;
      row.error = undefined;
      return;
    }
    const original = row.submitted;
    ask({
      title: '暂未查到回执',
      content: '沿用原编号重试已发生的收款登记，避免再次收款。',
      okText: '重试原登记',
      async onOk() {
        if (busy.value || row.state !== 'UNKNOWN') return;
        busy.value = true;
        try {
          const saved = await api.saveCharge(original);
          if (!matchesChargeReceipt(saved, original.commandId))
            throw new Error('回执不匹配');
          row.receipt = saved;
          row.clearPending?.();
          row.state = 'SUCCESS';
          row.selected = false;
          row.error = undefined;
        } catch (error) {
          onError(error);
          const unresolved =
            commandOutcome(billingErrorStatus(error)) === 'unknown';
          row.state = unresolved ? 'UNKNOWN' : 'FAILED';
          if (!unresolved) row.clearPending?.();
          row.error = unresolved
            ? '仍需核对回执，请勿再次收款。'
            : billingErrorText(error);
        } finally {
          busy.value = false;
        }
      },
    });
  } catch (error) {
    onError(error);
    row.error = '暂时无法查到回执，请勿再次收款。';
  } finally {
    busy.value = false;
  }
}

function prepareEdited(input: ChargeInput, preview: ChargePreview) {
  const row = editedRow.value;
  if (!row) return;
  row.input = input;
  row.preview = preview;
  row.detailed = true;
  row.error = undefined;
  row.state = 'READY';
  editedRow.value = undefined;
}

onBeforeRouteLeave(() => !(busy.value || unknown.value.length > 0));
</script>

<template>
  <BillingDecision />
  <div class="bb-page">
    <!-- Top Header & Scope Controls -->
    <section class="bb-panel">
      <div class="bb-top-row">
        <Button @click="goBack">返回收费办理</Button>
        <div aria-live="polite" class="bb-stage">
          <KmpStatusPill :label="stageLabel" :tone="stageTone" />
        </div>
      </div>

      <div class="bb-filter-row">
        <Select
          v-model:value="clazzId"
          allow-clear
          aria-label="班级"
          class="bb-filter-select"
          :options="classOptions"
          placeholder="选择班级"
        />
        <Select
          v-model:value="subjectId"
          allow-clear
          aria-label="项目"
          class="bb-filter-select"
          :options="timeSubjectOptions"
          placeholder="选择按时间项目"
        />
        <DatePicker
          v-model:value="dateFrom"
          :allow-clear="false"
          aria-label="开始日期"
          class="bb-filter-date"
          format="YYYY-MM-DD"
          placeholder="开始日期"
          value-format="YYYY-MM-DD"
        />
        <DatePicker
          v-model:value="dateTo"
          :allow-clear="false"
          aria-label="截止日期"
          class="bb-filter-date"
          format="YYYY-MM-DD"
          placeholder="截止日期"
          value-format="YYYY-MM-DD"
        />
        <Select
          v-model:value="defaultChannel"
          allow-clear
          aria-label="默认渠道"
          class="bb-filter-select"
          :options="channels"
          placeholder="默认渠道"
        />
        <Button
          :disabled="unknown.length > 0"
          :loading="busy"
          type="primary"
          @click="requestPreview"
        >
          生成预览
        </Button>
      </div>

      <Alert
        v-if="batchNotice"
        :message="batchNotice"
        show-icon
        type="error"
      />
      <Alert
        v-if="rows.length && conditions !== latestCondition"
        message="筛选条件已经改变，请重新生成预览。"
        show-icon
        type="warning"
      />
    </section>

    <!-- Batch Review Section -->
    <template v-if="rows.length">
      <div aria-live="polite">
        <KmpMetricStrip :items="batchMetrics" />
      </div>

      <div class="bb-section-head">
        <h2 class="bb-section-title">逐人核对</h2>
        <Checkbox v-model:checked="anomalies">仅看异常</Checkbox>
      </div>

      <div class="kmp-table bb-table-wrap">
        <Table
          class="billing-table"
          :columns="columns"
          :data-source="shownRows"
          :pagination="false"
          :row-key="(row: BatchRow) => row.student.id"
          :scroll="{ x: 1030 }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'student'">
              <Checkbox
                v-model:checked="record.selected"
                :disabled="busy || !['READY', 'FAILED'].includes(record.state)"
              >
                <span class="bb-cell-primary">
                  {{ studentLabel(record.student) }}
                </span>
              </Checkbox>
            </template>
            <template v-else-if="column.key === 'charge'">
              <div class="bb-cell-stack">
                <span class="bb-cell-primary">
                  {{ record.preview?.lines[0]?.rateName ?? '—' }}
                </span>
                <span v-if="record.input" class="bb-cell-sub kmp-tabular">
                  {{ record.input.lines[0]?.startDate }} 至
                  {{ record.input.lines[0]?.endDate }}
                </span>
              </div>
            </template>
            <span
              v-else-if="column.key === 'due'"
              class="bb-amount kmp-tabular"
            >
              {{ formatMoney(record.preview?.dueCents) }}
            </span>
            <div v-else-if="column.key === 'paid'" class="bb-paid-cell">
              <span v-if="record.detailed" class="bb-cell-secondary kmp-tabular">
                实收 {{ formatMoney(record.preview?.receivedCents) }} 元 ·
                {{ record.input?.channels.length }} 个渠道
              </span>
              <template v-else>
                <Input
                  v-model:value="record.amount"
                  :aria-label="`${record.student.name} 实收金额`"
                  class="bb-amount-input kmp-tabular"
                  :disabled="busy || !['READY', 'FAILED'].includes(record.state)"
                  inputmode="decimal"
                  placeholder="未收"
                  size="small"
                />
                <Select
                  v-model:value="record.channelId"
                  :aria-label="`${record.student.name} 付款渠道`"
                  class="bb-channel-select"
                  :disabled="busy || !['READY', 'FAILED'].includes(record.state)"
                  :options="channels"
                  placeholder="渠道"
                  size="small"
                />
              </template>
            </div>
            <div v-else-if="column.key === 'status'" class="bb-status-cell">
              <div class="bb-status-row">
                <KmpStatusPill
                  :label="labels[(record as BatchRow).state]"
                  size="sm"
                  :tone="rowTone((record as BatchRow).state)"
                />
                <Button
                  v-if="
                    record.input &&
                    ['READY', 'FAILED', 'BLOCKED'].includes(record.state)
                  "
                  :disabled="busy"
                  size="small"
                  type="link"
                  @click="editedRow = record as BatchRow"
                >
                  修改明细
                </Button>
                <Button
                  v-if="record.state === 'UNKNOWN'"
                  :disabled="busy"
                  size="small"
                  type="link"
                  @click="checkReceipt(record as BatchRow)"
                >
                  核对回执
                </Button>
                <Button
                  v-if="
                    record.receipt &&
                    campus.permissions.includes(BILLING_ACCESS.record)
                  "
                  size="small"
                  type="link"
                  @click="
                    router.push({
                      name: 'BillingRecords',
                      query: {
                        campus: campus.id,
                        record: record.receipt.entityId,
                      },
                    })
                  "
                >
                  查看成功单
                </Button>
              </div>
              <span v-if="record.error" class="bb-row-error">
                {{ record.error }}
              </span>
              <span
                v-if="record.state === 'UNKNOWN'"
                class="bb-command-id kmp-tabular"
              >
                操作编号 {{ record.commandId }}
              </span>
            </div>
          </template>
        </Table>
      </div>

      <div aria-live="polite" class="bb-summary-bar">
        <span class="bb-summary-text kmp-tabular">
          已核实 <strong>{{ selected.length }}</strong> 人 · 本次外收
          <strong>{{ formatMoney(received) }}</strong> 元
        </span>
        <Button
          :disabled="
            selected.length === 0 ||
            unknown.length > 0 ||
            conditions !== latestCondition
          "
          :loading="busy"
          type="primary"
          @click="confirmRows"
        >
          核对选中学生
        </Button>
      </div>
    </template>

    <Drawer
      :open="Boolean(editedRow)"
      title="逐人核对收费明细"
      width="min(1080px, 100vw)"
      @close="editedRow = undefined"
    >
      <ChargeEditor
        v-if="editedRow"
        :key="editedRow.student.id"
        batch-mode
        :campus="campus"
        :catalog="catalog.value.value"
        :initial-input="editedRow.input"
        :student-id="editedRow.student.id"
        @catalog-changed="catalog.refresh"
        @change-student="editedRow = undefined"
        @prepared="prepareEdited"
        @request-error="onError"
      />
    </Drawer>

    <Modal
      v-model:open="confirmOpen"
      cancel-text="返回修改"
      :confirm-loading="busy"
      ok-text="确认已收并登记"
      title="核对选中学生"
      @ok="submitRows"
    >
      <div class="bb-modal-hero kmp-tabular">
        <p class="bb-modal-meta">
          {{ campus.name }} · {{ campus.today }} · 已核实
          {{ selected.length }} 人
        </p>
        <p class="bb-modal-sub">
          应缴 {{ formatMoney(totals.due) }} 元 · 余额抵扣
          {{ formatMoney(totals.balance) }} 元 · 预收转用
          {{ formatMoney(totals.deposit) }} 元
        </p>
        <strong class="bb-modal-total">
          外部实收 {{ formatMoney(received) }} 元
        </strong>
      </div>
      <ul class="bb-modal-list">
        <li
          v-for="row in selected"
          :key="row.student.id"
          class="bb-modal-item kmp-tabular"
        >
          <strong class="bb-cell-primary">{{ studentLabel(row.student) }}</strong>
          <p
            v-for="(line, index) in row.preview?.lines"
            :key="index"
            class="bb-modal-line"
          >
            {{ line.subjectName }} · {{ line.rateName }} ·
            {{ servicePeriod(line) }} · {{ formatMoney(line.amountCents) }} 元
            <span v-if="row.input?.lines[index]?.adjustmentReason">
              · 调整原因 {{ row.input.lines[index]?.adjustmentReason }}
            </span>
          </p>
          <p class="bb-modal-line">
            应缴 {{ formatMoney(row.preview?.dueCents) }} 元 · 余额抵扣
            {{ formatMoney(row.preview?.balanceCents) }} 元 · 预收转用
            {{ formatMoney(row.preview?.depositCents) }} 元
          </p>
          <p
            v-for="payment in row.detailed
              ? row.input?.channels
              : [
                  {
                    channelId: row.channelId,
                    amountCents: positiveCents(row.amount),
                  },
                ]"
            :key="payment.channelId"
            class="bb-modal-pay"
          >
            {{
              channels.find((item) => item.value === payment.channelId)
                ?.label ?? payment.channelId
            }}实收 {{ formatMoney(payment.amountCents) }} 元
          </p>
        </li>
      </ul>
    </Modal>
  </div>
</template>

<style scoped>
.bb-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bb-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.bb-top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.bb-stage {
  display: inline-flex;
  align-items: center;
}

.bb-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bb-filter-select {
  width: 152px;
}

.bb-filter-date {
  width: 144px;
}

.bb-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.bb-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bb-table-wrap {
  min-width: 0;
}

.bb-cell-stack {
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1.3;
}

.bb-cell-primary {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.bb-cell-secondary {
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bb-cell-sub {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.bb-amount {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bb-paid-cell {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bb-amount-input {
  width: 96px;
}

.bb-channel-select {
  min-width: 104px;
  flex: 1;
}

.bb-status-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0;
}

.bb-status-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.bb-row-error {
  font-size: 11.5px;
  color: var(--kmp-status-danger-fg);
}

.bb-command-id {
  font-family: var(--kmp-font-mono);
  font-size: 11px;
  color: var(--kmp-text-muted);
  word-break: break-all;
}

.bb-summary-bar {
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.bb-summary-text {
  font-size: 13px;
  color: var(--kmp-text-secondary);
}

.bb-summary-text strong {
  color: var(--kmp-text-primary);
  font-weight: 600;
}

.bb-modal-hero {
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.bb-modal-meta,
.bb-modal-sub {
  margin: 0 0 4px;
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bb-modal-total {
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bb-modal-list {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  max-height: 55vh;
  overflow-y: auto;
}

.bb-modal-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 0;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.bb-modal-item:last-child {
  border-bottom: none;
}

.bb-modal-line {
  margin: 0;
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bb-modal-pay {
  margin: 0;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

@media (max-width: 768px) {
  .bb-filter-select,
  .bb-filter-date {
    flex: 1 1 140px;
    width: auto;
  }
}
</style>
