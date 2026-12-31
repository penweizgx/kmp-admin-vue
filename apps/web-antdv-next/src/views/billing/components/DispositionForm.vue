<script setup lang="ts">
import type {
  BillingCampus,
  BillingLine,
  BillingReceipt,
  DispositionInput,
  DispositionPreview,
} from '#/api/billing-types';

import { computed, nextTick, ref, shallowRef, watch } from 'vue';

import { Alert, Button, DatePicker, Input, Select, Space } from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { billingErrorText } from '#/features/billing/errors';
import { positiveCents } from '#/features/billing/forms';
import { formatMoney } from '#/features/billing/money';
import { useBillingCommand } from '#/features/billing/useBillingCommand';
import { useBillingRead } from '#/features/billing/useBillingRead';

import BillingConfirm from './BillingConfirm.vue';
import BillingReadState from './BillingReadState.vue';
import { withinFundLimit } from './fund-limits';

const props = defineProps<{
  campus: BillingCampus;
  source: DispositionInput['source'];
  sourceId: string;
  subjectId?: string;
  sourceLabel: string;
  remainingCents: string;
  months?: BillingLine['months'];
  originalEndDate?: null | string;
  startDate?: null | string;
  sourceAllocations?: DispositionPreview['depositSources'];
  allowTransfer?: boolean;
  defaultMonth?: string;
  fixedAmountCents?: string;
  embedded?: boolean;
}>();
const emit = defineEmits<{
  cancel: [];
  reload: [];
  requestError: [error: unknown];
  reviewed: [input: DispositionInput, preview: DispositionPreview];
  success: [receipt: BillingReceipt];
}>();
const api = computed(() => billingApi(props.campus.id));
const command = useBillingCommand(() => props.campus.id);
const refundAllowed = computed(() =>
  props.campus.permissions.includes(BILLING_ACCESS.refund),
);
const transferAllowed = computed(
  () =>
    props.source === 'LINE' &&
    props.allowTransfer &&
    props.campus.permissions.includes(BILLING_ACCESS.transfer),
);
const kind = ref<DispositionInput['kind']>(
  transferAllowed.value && (props.embedded || !refundAllowed.value)
    ? 'TRANSFER'
    : 'REFUND',
);
const amount = ref(
  props.fixedAmountCents ? formatMoney(props.fixedAmountCents) : '',
);
const month = ref(
  props.defaultMonth ??
    (props.months?.length === 1 ? props.months[0]?.month : undefined),
);
const monthLimit = computed(
  () =>
    props.months?.find((item) => item.month === month.value)?.remainingCents,
);
const channelId = ref<string>();
const refundDate = ref(props.campus.today);
const reason = ref('');
const newEndDate = ref('');
const form = ref<HTMLElement>();
const error = ref('');
const loading = ref(false);
const changedAmount = ref('');
const returnedSources = ref<DispositionPreview['depositSources']>([]);
const restores = ref<{ depositId: string; amount: string }[]>(
  (props.sourceAllocations ?? []).map(({ depositId }) => ({
    depositId,
    amount: '',
  })),
);
const quote = shallowRef<{
  input: DispositionInput;
  result: DispositionPreview;
}>();
const knownSources = computed(
  () => props.sourceAllocations ?? returnedSources.value,
);
const catalog = useBillingRead(
  () => props.campus.id,
  (id) => billingApi(id).catalog(),
  (e) => emit('requestError', e),
);
const channelOptions = computed(() =>
  (catalog.value.value?.settings.channels ?? [])
    .filter((channel) => channel.active)
    .map(({ id, name }) => ({ value: id, label: name })),
);

watch(
  [
    () => props.remainingCents,
    kind,
    amount,
    month,
    channelId,
    refundDate,
    reason,
    newEndDate,
    restores,
  ],
  () => {
    quote.value = undefined;
    error.value = '';
  },
  { deep: true, flush: 'sync' },
);

function invalid(text: string, field?: string) {
  error.value = text;
  if (field)
    void nextTick(() => form.value?.querySelector<HTMLElement>(field)?.focus());
}

function draft(): DispositionInput | undefined {
  const amountCents = positiveCents(amount.value);
  if (props.months?.length && !monthLimit.value) {
    invalid('请选择原服务月份。', '[aria-label="原服务月份"]');
    return;
  }
  if (
    !amountCents ||
    !withinFundLimit(amountCents, props.remainingCents, monthLimit.value)
  ) {
    invalid(
      '请输入正金额，且金额不能超过原明细或所选月份额度。',
      '[aria-label="本次金额"]',
    );
    return;
  }
  if (!reason.value.trim()) {
    invalid('请填写处置原因。', '[aria-label="处置原因"]');
    return;
  }
  if (
    newEndDate.value &&
    (!props.originalEndDate ||
      newEndDate.value >= props.originalEndDate ||
      (props.startDate && newEndDate.value < props.startDate))
  ) {
    invalid(
      '新截止日须位于原服务期间且早于当前截止日。',
      '[aria-label="提前终止截止日"]',
    );
    return;
  }
  const depositRestores: NonNullable<DispositionInput['depositRestores']> = [];
  if (kind.value === 'REFUND' && props.source === 'LINE') {
    for (const entry of restores.value) {
      if (!entry.amount.trim()) continue;
      const cents = positiveCents(entry.amount);
      const source = knownSources.value.find(
        (item) => item.depositId === entry.depositId,
      );
      if (
        !entry.depositId.trim() ||
        !cents ||
        (source && !withinFundLimit(cents, source.availableCents)) ||
        depositRestores.some(
          (item) => item.depositId === entry.depositId.trim(),
        )
      ) {
        invalid('请逐笔填写有效且不重复的预收来源，金额不能超过来源额度。');
        return;
      }
      depositRestores.push({
        depositId: entry.depositId.trim(),
        amountCents: cents,
      });
    }
  }
  return {
    source: props.source,
    sourceId: props.sourceId,
    subjectId: props.subjectId,
    kind: kind.value,
    amountCents,
    month: month.value,
    reason: reason.value.trim(),
    depositRestores:
      kind.value === 'REFUND' && props.source === 'LINE'
        ? depositRestores
        : undefined,
    channelId: kind.value === 'REFUND' ? channelId.value : undefined,
    refundDate:
      kind.value === 'REFUND' && channelId.value ? refundDate.value : undefined,
    newEndDate:
      props.source === 'LINE' && newEndDate.value
        ? newEndDate.value
        : undefined,
  };
}

async function preview() {
  if (loading.value || command.confirmation.value) return;
  changedAmount.value = '';
  const input = draft();
  if (!input) return;
  error.value = '';
  loading.value = true;
  try {
    const result = await api.value.previewDisposition(input);
    if (
      input.source === 'DEPOSIT' &&
      result.remainingCents !== props.remainingCents
    ) {
      quote.value = undefined;
      changedAmount.value = `预收可用金额已变为 ${formatMoney(result.remainingCents)} 元，请核对最新金额后重新预览。`;
      emit('reload');
      return;
    }
    returnedSources.value = result.depositSources;
    if (JSON.stringify(draft()) === JSON.stringify(input))
      quote.value = { input, result };
  } catch (error) {
    quote.value = undefined;
    invalid(billingErrorText(error));
    if (props.source === 'DEPOSIT') emit('reload');
    emit('requestError', error);
  } finally {
    loading.value = false;
  }
}

function review() {
  const current = quote.value;
  if (!current) return;
  const { input, result } = current;
  if (
    BigInt(result.externalRefundCents) > 0n &&
    (!input.channelId ||
      !input.refundDate ||
      input.refundDate > props.campus.today)
  ) {
    invalid(
      '请填写已核实的实退渠道和日期，再核对分配。',
      '[aria-label="实退渠道"]',
    );
    return;
  }
  if (props.embedded) {
    emit('reviewed', input, result);
    return;
  }
  let acceptText = '确认恢复原资金';
  if (input.kind === 'TRANSFER') {
    acceptText = '确认转为余额';
  } else if (BigInt(result.externalRefundCents) > 0n) {
    acceptText = '确认已退';
  }
  command.prepare({
    title: input.kind === 'TRANSFER' ? '确认转为余额' : '核对并确认退费',
    acceptText,
    details: [
      props.sourceLabel,
      `本次 ${formatMoney(input.amountCents)}${input.month ? `（${input.month}）` : ''}`,
      `恢复余额 ${formatMoney(result.restoreBalanceCents)} · 恢复预收 ${formatMoney(result.restoreDepositCents)} · 实退 ${formatMoney(result.externalRefundCents)} · 转余额 ${formatMoney(result.transferCents)}`,
      input.channelId
        ? `实退渠道 ${channelOptions.value.find(({ value }) => value === input.channelId)?.label ?? input.channelId} · ${input.refundDate}`
        : '',
      input.newEndDate ? `提前终止至 ${input.newEndDate}` : '',
      `原因 ${input.reason}`,
    ].filter(Boolean),
    submit: (commandId) =>
      api.value.saveDisposition({
        ...input,
        commandId,
        previewToken: result.previewToken,
        confirmed: true,
      }),
    onSuccess: (receipt) => emit('success', receipt),
    onRejected: (failure) => {
      quote.value = undefined;
      emit('requestError', failure);
      emit('reload');
    },
  });
}
</script>

<template>
  <section ref="form" class="space-y-3">
    <p>{{ sourceLabel }} · 原笔可处理 {{ formatMoney(remainingCents) }}</p>
    <div class="billing-toolbar">
      <label v-if="months?.length">原服务月份
        <Select
          v-model:value="month"
          aria-label="原服务月份"
          :disabled="Boolean(defaultMonth)"
          :options="
            months.map((item) => ({
              value: item.month,
              label: `${item.month} · 可处理 ${formatMoney(item.remainingCents)}`,
            }))
          "
        />
      </label>
      <label>本次金额（元）
        <Input
          v-model:value="amount"
          aria-label="本次金额"
          inputmode="decimal"
          :disabled="Boolean(fixedAmountCents)"
        />
      </label>
      <label>资金去向
        <Select
          v-model:value="kind"
          :options="[
            ...(refundAllowed ? [{ value: 'REFUND', label: '退还家长' }] : []),
            ...(transferAllowed
              ? [{ value: 'TRANSFER', label: '转余额' }]
              : []),
          ]"
        />
      </label>
    </div>
    <div v-if="kind === 'REFUND'" class="space-y-2">
      <div class="billing-toolbar">
        <label>实退渠道
          <Select
            v-model:value="channelId"
            aria-label="实退渠道"
            allow-clear
            :options="channelOptions"
          />
        </label>
        <label>实退日
          <DatePicker
            :value="refundDate || undefined"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            :disabled-date="(date) => date.format('YYYY-MM-DD') > campus.today"
            @update:value="
              (value) => (refundDate = typeof value === 'string' ? value : '')
            "
          />
        </label>
      </div>
      <div
        v-if="source === 'LINE' && (knownSources.length || restores.length)"
        class="space-y-2"
      >
        <div
          v-for="(entry, index) in restores"
          :key="index"
          class="billing-toolbar"
        >
          <label>原预收款标识
            <Input
              v-model:value="entry.depositId"
              :disabled="
                Boolean(
                  knownSources.find(
                    (item) => item.depositId === entry.depositId,
                  ),
                )
              "
            />
          </label>
          <label>恢复预收（元）
            <Input
              v-model:value="entry.amount"
              inputmode="decimal"
              :placeholder="
                formatMoney(
                  knownSources.find(
                    (item) => item.depositId === entry.depositId,
                  )?.availableCents,
                )
              "
            />
          </label>
          <Button @click="restores.splice(index, 1)">移除此笔</Button>
        </div>
        <p v-for="item in knownSources" :key="item.depositId">
          原预收 {{ item.depositId }} · 可恢复
          {{ formatMoney(item.availableCents) }}
        </p>
      </div>
      <Button
        v-if="source === 'LINE'"
        @click="
          restores.push({
            depositId:
              knownSources.find(
                (item) =>
                  !restores.some((row) => row.depositId === item.depositId),
              )?.depositId ?? '',
            amount: '',
          })
        "
      >
        指定恢复原预收款
      </Button>
      <BillingReadState
        v-if="catalog.failed.value"
        :failed="true"
        message="实退渠道读取失败。"
        @retry="catalog.refresh"
      />
    </div>
    <div class="billing-toolbar">
      <label v-if="originalEndDate && !embedded">提前终止截止日（选填）
        <DatePicker
          :value="newEndDate || undefined"
          aria-label="提前终止截止日"
          format="YYYY-MM-DD"
          value-format="YYYY-MM-DD"
          :disabled-date="
            (date) => {
              const day = date.format('YYYY-MM-DD');
              return Boolean(
                (startDate && day < startDate) ||
                (originalEndDate && day > originalEndDate),
              );
            }
          "
          @update:value="
            (value) => (newEndDate = typeof value === 'string' ? value : '')
          "
        />
      </label>
      <label>处置原因<Input v-model:value="reason" aria-label="处置原因" /></label>
    </div>
    <p v-if="changedAmount" role="alert">{{ changedAmount }}</p>
    <Alert v-if="error" type="error" show-icon :title="error" />
    <div v-if="quote" aria-live="polite">
      <p>
        原笔可处理 {{ formatMoney(quote.result.remainingCents) }} · 所选月可处理
        {{ formatMoney(quote.result.monthRemainingCents) }}
      </p>
      <p>
        恢复余额 {{ formatMoney(quote.result.restoreBalanceCents) }} · 恢复预收
        {{ formatMoney(quote.result.restoreDepositCents) }} · 实退
        {{ formatMoney(quote.result.externalRefundCents) }} · 转余额
        {{ formatMoney(quote.result.transferCents) }}
      </p>
      <p v-for="warning in quote.result.warnings" :key="warning.reason">
        {{ warning.reason }}
      </p>
    </div>
    <Space wrap>
      <Button @click="emit('cancel')">返回</Button>
      <Button
        :loading="loading"
        :type="quote ? 'default' : 'primary'"
        @click="preview"
      >
        核对资金分配
      </Button>
      <Button v-if="quote" :disabled="loading" type="primary" @click="review">
        {{ embedded ? '使用此分配' : '核对并确认' }}
      </Button>
    </Space>
    <BillingConfirm :command="command" />
  </section>
</template>
