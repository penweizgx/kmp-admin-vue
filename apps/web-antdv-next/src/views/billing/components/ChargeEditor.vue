<script setup lang="ts">
import type { PaymentDraft } from './PaymentFields.vue';

import type {
  BillingCampus,
  BillingCatalog,
  BillingGap,
  BillingReceipt,
  ChargeInput,
  ChargeLineInput,
  ChargePreview,
  PartialMonthMode,
} from '#/api/billing-types';

import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';

import { useAccessStore } from '@vben/stores';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Descriptions,
  DescriptionsItem,
  Drawer,
  Input,
  InputNumber,
  Select,
  Space,
  Spin,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { sameChargeTerms } from '#/features/billing/charge-review';
import {
  billingConflictIds,
  billingErrorText,
} from '#/features/billing/errors';
import {
  billingSourceLabel,
  depositChargeTarget,
  PERIOD_MODES,
  positiveCents,
  readPayments,
  studentLabel,
} from '#/features/billing/forms';
import { formatMoney, toMinorUnits } from '#/features/billing/money';
import {
  naturalBillingMonth,
  nextBillingDay,
  rollingBillingMonth,
} from '#/features/billing/periods';
import { useBillingCommand } from '#/features/billing/useBillingCommand';
import { useBillingRead } from '#/features/billing/useBillingRead';

import BillingConfirm from './BillingConfirm.vue';
import BillingReadState from './BillingReadState.vue';
import ChargeReview from './ChargeReview.vue';
import PaymentFields from './PaymentFields.vue';
import QuickBillingSubject from './QuickBillingSubject.vue';
import { useBillingDecision } from './useBillingDecision';

interface LineDraft {
  key: number;
  periodMode?: 'custom' | 'natural' | 'rolling' | 'term';
  termId?: string;
  rateId?: string;
  startDate: string;
  endDate: string;
  quantity: null | number;
  customAmount: string;
  reason: string;
  balance: string;
  depositId?: string;
  depositAmount: string;
  partialMonthMode?: PartialMonthMode;
}

const props = defineProps<{
  campus: BillingCampus;
  studentId: string;
  gap?: BillingGap;
  catalog?: BillingCatalog;
  linkedDeposit?: string;
  linkedRate?: string;
  linkedSubject?: string;
  linkedFrom?: string;
  linkedTo?: string;
  reviewMonth?: string;
  initialInput?: ChargeInput;
  batchMode?: boolean;
}>();
const emit = defineEmits<{
  changeStudent: [];
  requestError: [error: unknown];
  catalogChanged: [];
  prepared: [input: ChargeInput, preview: ChargePreview];
}>();
const router = useRouter();
const access = useAccessStore();
const review = ref<{
  campus: string;
  student: string;
  day: string;
  quote: ChargePreview;
  inputs: ChargeLineInput[];
  payments: string[];
}>();
const { ask, BillingDecision } = useBillingDecision();
const api = billingApi(props.campus.id);
const onError = (error: unknown) => emit('requestError', error);
const profile = useBillingRead(
  () => props.studentId,
  async (id) => {
    const result = await api.profile(id);
    if (result.student.id !== id)
      throw new Error('学生与收费校区查询目标不匹配');
    return result;
  },
  onError,
);
const command = useBillingCommand(() => props.campus.id);
const quickOpen = ref(false);
const periodOptions = [
  { value: 'natural', label: '自然月' },
  { value: 'rolling', label: '滚动月' },
  { value: 'term', label: '学期' },
  { value: 'custom', label: '自定起止' },
];
const terms = useBillingRead(() => props.campus.id, api.terms);
const reviewed = useBillingRead(
  () =>
    props.reviewMonth && props.linkedSubject && profile.value.value
      ? {
          month: props.reviewMonth,
          subjectId: props.linkedSubject,
          studentNo: profile.value.value.student.studentNo,
        }
      : undefined,
  async ({ month, subjectId, studentNo }) => {
    const result = await api.monthly(month, { subjectId, keyword: studentNo });
    return result.items.find(({ student }) => student.id === props.studentId);
  },
  onError,
);
const lines = ref<LineDraft[]>([]);
const payments = ref<PaymentDraft[]>([]);
const receipt = ref<BillingReceipt>();
const preview = ref<ChargePreview>();
const previewFingerprint = ref('');
const amountFingerprint = computed(() =>
  JSON.stringify([lines.value, payments.value]),
);
const quotedAmounts = ref('');
const previewBusy = ref(false);
const previewNotice = ref('');
const conflictIds = ref<string[]>([]);
const overpayment = ref(false);
const excessSubject = ref<string>();
const allowGap = ref(false);
const allowSimilar = ref(false);
const fingerprint = computed(() =>
  JSON.stringify([
    lines.value,
    payments.value,
    overpayment.value,
    excessSubject.value,
    allowGap.value,
    allowSimilar.value,
  ]),
);
const initialFingerprint = ref(fingerprint.value);
const visited = computed(() => fingerprint.value !== initialFingerprint.value);
let serial = 0;
let previewRequest = 0;
const rates = computed(
  () =>
    props.catalog?.subjects.flatMap((subject) =>
      subject.rates
        .filter((rate) => rate.active && subject.active)
        .map((rate) => ({
          value: rate.id,
          label: `${subject.name} / ${rate.name} · ${formatMoney(rate.amountCents)} 元`,
          subject,
          rate,
        })),
    ) ?? [],
);
const deposits = computed(() =>
  (profile.value.value?.deposits ?? []).filter(
    (deposit) => depositChargeTarget(deposit) === props.studentId,
  ),
);
const allowAdjust = props.campus.permissions.includes(BILLING_ACCESS.adjust);
const currentCampus = () => ({
  campus: props.campus.id,
  student: props.studentId,
});

function addLine(rateId?: string, start?: string, end?: string) {
  const date = start ?? props.campus.today;
  const line: LineDraft = {
    key: ++serial,
    rateId,
    startDate: date,
    endDate: end ?? naturalBillingMonth(date, true).endDate,
    periodMode: end ? 'custom' : 'natural',
    quantity: 1,
    customAmount: '',
    reason: '',
    balance: '',
    depositId: lines.value.length === 0 ? props.linkedDeposit : undefined,
    depositAmount: '',
  };
  lines.value.push(line);
}

function selectPeriod(line: LineDraft) {
  const start = line.startDate || props.campus.today;
  if (line.periodMode === 'natural')
    Object.assign(line, naturalBillingMonth(start));
  if (line.periodMode === 'rolling')
    Object.assign(line, rollingBillingMonth(start));
  if (line.periodMode === 'term') {
    const term =
      terms.value.value?.find((item) => item.id === line.termId) ??
      terms.value.value?.find(
        (item) => item.startDate <= start && item.endDate >= start,
      );
    if (term) {
      line.termId = term.id;
      line.startDate = term.startDate;
      line.endDate = term.endDate;
    }
  }
}

function onQuickProject(rateId: string) {
  quickOpen.value = false;
  emit('catalogChanged');
  addLine(rateId);
}

if (props.initialInput) {
  const initial = props.initialInput;
  for (const item of initial.lines) {
    addLine(item.rateId, item.startDate, item.endDate);
    const line = lines.value.at(-1);
    if (line)
      Object.assign(line, {
        quantity: item.quantity ?? 1,
        periodMode: item.termId ? 'term' : 'custom',
        termId: item.termId,
        customAmount:
          item.amountCents === undefined ? '' : formatMoney(item.amountCents),
        reason: item.adjustmentReason ?? '',
        balance:
          item.balanceCents === undefined ? '' : formatMoney(item.balanceCents),
        depositId: item.deposits?.[0]?.depositId,
        depositAmount: item.deposits?.[0]
          ? formatMoney(item.deposits[0].amountCents)
          : '',
        partialMonthMode: item.partialMonthMode,
      });
  }
  payments.value = initial.channels.map((channel) => ({
    channelId: channel.channelId,
    amount: formatMoney(channel.amountCents),
  }));
  overpayment.value = initial.confirmOverpayment ?? false;
  excessSubject.value = initial.overpaymentSubjectId;
  allowGap.value = initial.confirmGap ?? false;
  allowSimilar.value = initial.confirmSimilar ?? false;
}

watch(
  [() => profile.value.value, rates],
  ([data, available]) => {
    if (
      !data ||
      available.length === 0 ||
      lines.value.length > 0 ||
      visited.value
    )
      return;
    const pickedGap =
      props.gap ??
      data.gaps.find(
        (item) =>
          item.subjectId === props.linkedSubject &&
          (!props.linkedFrom || item.startDate === props.linkedFrom),
      );
    const plan = data.plans.find(
      (item) =>
        item.active &&
        (!props.linkedSubject || item.subjectId === props.linkedSubject),
    );
    const rateId =
      props.linkedRate ??
      pickedGap?.rateId ??
      plan?.rateId ??
      available.find(({ subject }) => subject.id === props.linkedSubject)
        ?.value;
    const coveredThrough = data.coverage
      ?.filter(
        (item) => item.rateId === rateId || item.subjectId === plan?.subjectId,
      )
      .map((item) => item.endDate ?? '')
      .toSorted()
      .at(-1);
    const enrolls = data.student.enrolledOn;
    const historicalStart = props.reviewMonth
      ? `${props.reviewMonth}-01`
      : undefined;
    addLine(
      rateId,
      props.linkedFrom ??
        historicalStart ??
        pickedGap?.startDate ??
        (coveredThrough
          ? nextBillingDay(coveredThrough)
          : (enrolls ?? undefined)),
      props.linkedTo ??
        (historicalStart
          ? naturalBillingMonth(historicalStart, true).endDate
          : pickedGap?.endDate),
    );
    initialFingerprint.value = fingerprint.value;
  },
  { immediate: true },
);

const chosenSubjects = computed(() => [
  ...new Map(
    lines.value.flatMap(({ rateId }) => {
      const { subject } =
        rates.value.find((item) => item.value === rateId) ?? {};
      return subject
        ? [[subject.id, { value: subject.id, label: subject.name }] as const]
        : [];
    }),
  ).values(),
]);

watch(
  [lines, payments],
  () => {
    overpayment.value = false;
  },
  { deep: true },
);
watch(fingerprint, () => {
  previewRequest++;
  previewBusy.value = false;
  previewNotice.value = '';
  conflictIds.value = [];
});
const activePreview = computed(() =>
  previewFingerprint.value === fingerprint.value ? preview.value : undefined,
);

function buildInput(): ChargeInput | undefined {
  if (lines.value.length === 0) {
    previewNotice.value = '请添加收费项目。';
    return;
  }
  const result: ChargeLineInput[] = [];
  for (const draft of lines.value) {
    const entry = rates.value.find((item) => item.value === draft.rateId);
    if (!entry) {
      previewNotice.value = '为每行选择收费项目和标准。';
      return;
    }
    const line: ChargeLineInput = { rateId: entry.value };
    if (entry.subject.kind === 'TIME') {
      if (
        (draft.periodMode === 'term' && !draft.termId) ||
        !draft.startDate ||
        !draft.endDate ||
        draft.startDate > draft.endDate
      ) {
        previewNotice.value = '请填写有效的服务起止日期。';
        return;
      }
      if (draft.periodMode === 'term') line.termId = draft.termId;
      line.startDate = draft.startDate;
      line.endDate = draft.endDate;
      line.partialMonthMode = draft.partialMonthMode;
      if (props.reviewMonth && entry.subject.id === props.linkedSubject)
        line.reviewMonth = props.reviewMonth;
    } else {
      if (
        draft.quantity === null ||
        !Number.isSafeInteger(draft.quantity) ||
        draft.quantity <= 0
      ) {
        previewNotice.value = '数量必须为正整数。';
        return;
      }
      line.quantity = draft.quantity;
    }
    if (draft.customAmount) {
      const cents = toMinorUnits(draft.customAmount);
      if (!allowAdjust || cents === null || !draft.reason.trim()) {
        previewNotice.value = '单次调价需填写有效金额和调整原因。';
        return;
      }
      line.amountCents = cents;
      line.adjustmentReason = draft.reason.trim();
    }
    if (draft.balance) {
      const cents = positiveCents(draft.balance);
      const available =
        profile.value.value?.balances.find(
          (item) => item.subjectId === entry.subject.id,
        )?.amountCents ?? '0';
      if (!cents || BigInt(cents) > BigInt(available)) {
        previewNotice.value = '余额抵扣不得超过该项目可用余额。';
        return;
      }
      line.balanceCents = cents;
    }
    if (draft.depositId) {
      const cents = positiveCents(draft.depositAmount);
      const available =
        deposits.value.find((item) => item.id === draft.depositId)
          ?.availableCents ?? '0';
      if (!cents || BigInt(cents) > BigInt(available)) {
        previewNotice.value = '请核对预收原笔并填写不超过可用额的转用金额。';
        return;
      }
      line.deposits = [{ depositId: draft.depositId, amountCents: cents }];
    }
    result.push(line);
  }
  const channels = readPayments(payments.value);
  if (!channels) {
    previewNotice.value =
      '每个收款渠道只能登记一次，金额须大于零且最多保留两位小数。';
    return;
  }
  return {
    studentId: props.studentId,
    lines: result,
    channels,
    confirmOverpayment: overpayment.value,
    overpaymentSubjectId: overpayment.value ? excessSubject.value : undefined,
    confirmGap: allowGap.value,
    confirmSimilar: allowSimilar.value,
  };
}

async function check(confirm: boolean) {
  if (previewBusy.value || command.confirmation.value || receipt.value) return;
  previewNotice.value = '';
  const input = buildInput();
  if (!input) return;
  const request = ++previewRequest;
  const submittedFingerprint = fingerprint.value;
  previewBusy.value = true;
  try {
    const result = await api.previewCharge(input);
    if (
      request !== previewRequest ||
      fingerprint.value !== submittedFingerprint
    )
      return;
    const previous = activePreview.value;
    preview.value = result;
    quotedAmounts.value = amountFingerprint.value;
    previewFingerprint.value = submittedFingerprint;
    if (!confirm) return;
    if (previous && !sameChargeTerms(previous, result)) {
      previewNotice.value =
        '收费条件已变化，请核对更新后的明细和金额，再次核对收款。';
      return;
    }
    const difference = BigInt(result.differenceCents);
    const excess = BigInt(result.overpaymentCents);
    if (difference < 0n) {
      previewNotice.value = `实收差额 ${formatMoney((-difference).toString())} 元，核对后再登记。`;
      return;
    }
    if (
      excess > 0n &&
      (!overpayment.value ||
        (chosenSubjects.value.length > 1 && !excessSubject.value))
    ) {
      previewNotice.value = '请确认多收金额转余额，并明确归属项目。';
      return;
    }
    if (props.batchMode) {
      emit('prepared', input, result);
      return;
    }
    const detail = profile.value.value;
    if (!detail) return;
    review.value = {
      student: studentLabel(detail.student),
      campus: props.campus.name,
      day: props.campus.today,
      quote: result,
      inputs: input.lines,
      payments: input.channels.map(
        ({ channelId, amountCents }) =>
          `${props.catalog?.settings.channels.find((item) => item.id === channelId)?.name ?? channelId}实收 ${formatMoney(amountCents)} 元`,
      ),
    };
    command.prepare({
      title: '核对收款',
      receiptAction: 'RECORD_CHARGE',
      acceptText: '确认已收并登记',
      details: [],
      submit: (commandId) =>
        api.saveCharge({
          ...input,
          commandId,
          confirmed: true,
          previewToken: result.previewToken,
        }),
      onSuccess: (saved) => {
        receipt.value = saved;
        initialFingerprint.value = fingerprint.value;
      },
      onRejected: (failure) => {
        onError(failure);
        conflictIds.value = billingConflictIds(failure);
        profile.refresh();
        preview.value = undefined;
      },
    });
  } catch (error) {
    if (request !== previewRequest) return;
    onError(error);
    previewNotice.value = billingErrorText(error);
    conflictIds.value = billingConflictIds(error);
  } finally {
    if (request === previewRequest) previewBusy.value = false;
  }
}

function changeStudent() {
  if (props.batchMode || !visited.value || receipt.value) {
    emit('changeStudent');
    return;
  }
  ask({
    title: '放弃本次录入？',
    okText: '放弃录入',
    cancelText: '继续录入',
    onOk: () => emit('changeStudent'),
  });
}

onBeforeRouteLeave((to) => {
  if (props.batchMode) return true;
  if (command.busy.value || command.mode.value !== 'confirm') return false;
  if (!visited.value || receipt.value || to.name === 'BillingStudents')
    return true;
  return new Promise<boolean>((resolve) => {
    ask({
      title: '放弃本次录入？',
      okText: '放弃录入',
      cancelText: '继续录入',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
});
</script>

<template>
  <BillingDecision />
  <BillingReadState :failed="profile.failed.value" @retry="profile.refresh" />
  <Spin v-if="profile.loading.value" class="w-full py-8" />
  <div v-if="profile.value.value" class="space-y-4">
    <Card v-if="!batchMode && !receipt">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">
          {{ studentLabel(profile.value.value.student) }}
        </h2>
        <Space wrap>
          <Button
            @click="
              router.push({ name: 'BillingStudents', query: currentCampus() })
            "
          >
            查看档案
          </Button>
          <Button
            :disabled="Boolean(command.confirmation.value)"
            @click="changeStudent"
          >
            换学生
          </Button>
        </Space>
      </div>
    </Card>
    <Alert
      v-if="reviewMonth"
      show-icon
      :type="reviewed.failed.value ? 'error' : 'info'"
      :message="
        reviewed.failed.value
          ? '读取人工核费依据失败'
          : `${reviewMonth} 人工核准待收 ${formatMoney(reviewed.value.value?.suggestedCents)} 元`
      "
      :description="reviewed.value.value?.evidence ?? undefined"
    >
      <template v-if="reviewed.failed.value" #action>
        <Button @click="reviewed.refresh">重试</Button>
      </template>
    </Alert>
    <Card v-if="receipt" title="收费已登记">
      <Alert
        show-icon
        type="success"
        :message="`登记成功 · 记录编号 ${receipt.entityId}`"
      />
      <ChargeReview v-if="review" v-bind="review" />
      <Space wrap class="mt-4">
        <Button
          v-if="access.accessCodes.includes('enroll:student:read')"
          @click="
            router.push({
              name: 'EnrollmentStudentDetail',
              params: { studentId: props.studentId },
            })
          "
        >
          返回学生档案
        </Button>
        <Button
          @click="
            router.push({ name: 'BillingStudents', query: currentCampus() })
          "
        >
          查看收费档案
        </Button>
        <Button
          v-if="campus.permissions.includes(BILLING_ACCESS.record)"
          @click="
            router.push({
              name: 'BillingRecords',
              query: { campus: campus.id, record: receipt.entityId },
            })
          "
        >
          查看本单
        </Button>
        <Button
          v-if="linkedDeposit"
          @click="
            router.push({
              name: 'BillingDeposits',
              query: { ...currentCampus(), deposit: linkedDeposit },
            })
          "
        >
          返回预收原笔
        </Button>
        <Button
          v-if="reviewMonth"
          @click="
            router.push({
              name: 'BillingMonthly',
              query: {
                ...currentCampus(),
                subject: linkedSubject,
                month: reviewMonth,
              },
            })
          "
        >
          返回月度费用
        </Button>
        <Button type="primary" @click="changeStudent">下一位</Button>
      </Space>
    </Card>
    <div v-else class="billing-split">
      <div class="space-y-4">
        <Card title="收费明细">
          <template #extra>
            <Space wrap>
              <Button
                v-if="campus.permissions.includes(BILLING_ACCESS.settings)"
                @click="quickOpen = true"
              >
                新建临时项目
              </Button>
              <Button @click="addLine()">添加项目</Button>
            </Space>
          </template>
          <Card
            v-for="(line, index) in lines"
            :key="line.key"
            class="mb-3 last:mb-0"
            size="small"
            :title="`项目 ${index + 1}`"
          >
            <template #extra>
              <Button type="link" @click="lines.splice(index, 1)">
                移除
              </Button>
            </template>
            <div class="billing-toolbar">
              <label class="grow">
                项目与标准
                <Select
                  v-model:value="line.rateId"
                  :options="rates"
                  show-search
                  option-filter-prop="label"
                />
              </label>
              <template
                v-if="
                  rates.find((item) => item.value === line.rateId)?.subject
                    .kind === 'QUANTITY'
                "
              >
                <label>数量<InputNumber
                    v-model:value="line.quantity"
                    :min="1"
                    :precision="0"
                /></label>
              </template>
              <template v-else>
                <label>期间方式<Select
                    v-model:value="line.periodMode"
                    :options="periodOptions"
                    @change="selectPeriod(line)"
                /></label>
                <label v-if="line.periodMode === 'term'">
                  校区学期<Select
                    v-model:value="line.termId"
                    :options="
                      (terms.value.value ?? []).map((term) => ({
                        value: term.id,
                        label: `${term.name} · ${term.startDate} 至 ${term.endDate}`,
                      }))
                    "
                    @change="selectPeriod(line)"
                  />
                </label>
                <label>开始日期<DatePicker
                    v-model:value="line.startDate"
                    :allow-clear="false"
                    :disabled="line.periodMode === 'term'"
                    format="YYYY-MM-DD"
                    value-format="YYYY-MM-DD"
                    @change="selectPeriod(line)"
                /></label>
                <label>截止日期<DatePicker
                    v-model:value="line.endDate"
                    :allow-clear="false"
                    :disabled="
                      line.periodMode === 'term' ||
                      line.periodMode === 'rolling'
                    "
                    format="YYYY-MM-DD"
                    value-format="YYYY-MM-DD"
                /></label>
                <label>不足月计费<Select
                    v-model:value="line.partialMonthMode"
                    allow-clear
                    placeholder="选择方式"
                    :options="PERIOD_MODES"
                /></label>
              </template>
            </div>
            <details class="mt-3">
              <summary>价格依据、调价和资金来源</summary>
              <div v-if="activePreview?.lines[index]" class="mt-2">
                建议
                {{ formatMoney(activePreview.lines[index]?.suggestedCents) }} 元
                · 应缴
                {{ formatMoney(activePreview.lines[index]?.amountCents) }} 元
              </div>
              <div class="mt-3 billing-toolbar">
                <template v-if="allowAdjust">
                  <label>单次调整价（元）<Input
                      v-model:value="line.customAmount"
                      inputmode="decimal"
                  /></label>
                  <label>调价原因<Input v-model:value="line.reason" /></label>
                </template>
                <label>同项目余额抵扣（元）<Input
                    v-model:value="line.balance"
                    inputmode="decimal"
                /></label>
                <label class="grow">
                  预收原笔
                  <Select
                    v-model:value="line.depositId"
                    allow-clear
                    :options="
                      deposits.map((item) => ({
                        value: item.id,
                        label: `${billingSourceLabel(item)} · #${item.id} · ${item.receivedDate} · ${item.reason} · 可用 ${formatMoney(item.availableCents)} 元`,
                      }))
                    "
                  />
                </label>
                <label v-if="line.depositId">预收转用（元）<Input
                    v-model:value="line.depositAmount"
                    inputmode="decimal"
                /></label>
              </div>
            </details>
          </Card>
        </Card>
        <Card title="实际收款">
          <PaymentFields
            v-model="payments"
            :channels="catalog?.settings.channels ?? []"
          />
          <p class="mt-4 text-muted-foreground">业务日 {{ campus.today }}</p>
        </Card>
      </div>
      <Card title="本次结算" class="billing-sticky">
        <Descriptions :column="1" size="small">
          <DescriptionsItem label="应缴">
            {{ formatMoney(activePreview?.dueCents) }}
          </DescriptionsItem>
          <DescriptionsItem label="可用余额">
            {{ formatMoney(profile.value.value.balanceCents) }}
          </DescriptionsItem>
          <DescriptionsItem label="已用余额">
            {{ formatMoney(activePreview?.balanceCents) }}
          </DescriptionsItem>
          <DescriptionsItem label="预收转用">
            {{ formatMoney(activePreview?.depositCents) }}
          </DescriptionsItem>
          <DescriptionsItem label="还需外收">
            {{ formatMoney(activePreview?.externalCents) }}
          </DescriptionsItem>
          <DescriptionsItem label="实收">
            {{ formatMoney(activePreview?.receivedCents) }}
          </DescriptionsItem>
          <DescriptionsItem label="收款差额">
            {{ formatMoney(activePreview?.differenceCents) }}
          </DescriptionsItem>
        </Descriptions>
        <div v-if="preview && !activePreview" class="text-muted-foreground">
          输入已变化，请重新核对金额。
        </div>
        <div
          v-if="
            preview &&
            quotedAmounts === amountFingerprint &&
            BigInt(preview.overpaymentCents) > 0n
          "
          class="my-2 space-y-2"
        >
          <Checkbox v-model:checked="overpayment">
            确认多收
            {{ formatMoney(preview.overpaymentCents) }} 元转余额
          </Checkbox>
          <label v-if="chosenSubjects.length > 1" class="grid gap-1">超收归属项目<Select
              v-model:value="excessSubject"
              :options="chosenSubjects"
          /></label>
        </div>
        <div v-if="activePreview?.warnings.length" class="my-2 space-y-2">
          <Alert
            v-for="(warning, index) in activePreview.warnings"
            :key="index"
            type="warning"
            show-icon
            :message="warning.reason"
          >
            <template
              v-if="
                campus.permissions.includes(BILLING_ACCESS.record) &&
                warning.conflictIds?.length
              "
              #description
            >
              <Button
                v-for="id in warning.conflictIds"
                :key="id"
                type="link"
                @click="
                  router.push({
                    name: 'BillingRecords',
                    query: { campus: campus.id, record: id },
                  })
                "
              >
                查看原单 {{ id }}
              </Button>
            </template>
          </Alert>
          <Checkbox v-model:checked="allowGap">已核对服务空档</Checkbox>
          <Checkbox v-model:checked="allowSimilar">已核对同日相似购买</Checkbox>
        </div>
        <Alert
          v-if="previewNotice"
          show-icon
          type="error"
          class="my-3"
          :message="previewNotice"
        />
        <div
          v-if="campus.permissions.includes(BILLING_ACCESS.record)"
          class="flex flex-wrap"
        >
          <Button
            v-for="id in conflictIds"
            :key="id"
            type="link"
            @click="
              router.push({
                name: 'BillingRecords',
                query: { campus: campus.id, record: id },
              })
            "
          >
            查看冲突单 {{ id }}
          </Button>
        </div>
        <Space wrap class="mt-3">
          <Button :disabled="previewBusy" @click="changeStudent">取消</Button>
          <Button :disabled="previewBusy || !catalog" @click="check(false)">
            计算应缴
          </Button>
          <Button
            type="primary"
            :loading="previewBusy"
            :disabled="
              !catalog || Boolean(reviewMonth && !reviewed.value.value)
            "
            @click="check(true)"
          >
            {{ batchMode ? '保存本行待核对' : '核对收款' }}
          </Button>
        </Space>
      </Card>
    </div>
    <Drawer
      :open="quickOpen"
      title="新建临时收费项目"
      width="min(640px, 100vw)"
      @close="quickOpen = false"
    >
      <QuickBillingSubject
        v-if="quickOpen"
        :campus="campus"
        @created="onQuickProject"
        @request-error="onError"
      />
    </Drawer>
    <BillingConfirm :command="command">
      <ChargeReview v-if="review" v-bind="review" />
    </BillingConfirm>
  </div>
</template>
