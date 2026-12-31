<script setup lang="ts">
import type {
  BillingCampus,
  BillingChannel,
  BillingLine,
} from '#/api/billing-types';

import { computed, ref } from 'vue';

import { Alert, Button, DatePicker, Input, Space } from 'antdv-next';

import { billingApi } from '#/api/billing';
import { billingConflictIds } from '#/features/billing/errors';
import { positiveCents, readPayments } from '#/features/billing/forms';
import { formatMoney, sumMoney } from '#/features/billing/money';
import { useBillingCommand } from '#/features/billing/useBillingCommand';

import BillingConfirm from './BillingConfirm.vue';
import { nextBusinessDay } from './fund-limits';
import PaymentFields from './PaymentFields.vue';

const props = defineProps<{
  campus: BillingCampus;
  channels: BillingChannel[];
  line: BillingLine;
  mode: 'coverage' | 'supplement';
  studentLabel: string;
}>();
const emit = defineEmits<{
  cancel: [];
  conflict: [recordId: string];
  reload: [];
  requestError: [error: unknown];
  success: [];
}>();
const command = useBillingCommand(() => props.campus.id);
const amount = ref('');
const reason = ref('');
const endDate = ref(props.line.endDate ?? '');
const renewal = computed(() =>
  endDate.value ? nextBusinessDay(endDate.value) : undefined,
);
const payments = ref([{ amount: '' }]);
const error = ref('');
const conflictIds = ref<string[]>([]);

function review() {
  const { campus, line, mode, studentLabel } = props;
  const api = billingApi(campus.id);
  const explanation = reason.value.trim();
  if (!explanation) {
    error.value = '请填写办理原因。';
    return;
  }
  error.value = '';
  conflictIds.value = [];
  const base = {
    expectedVersion: line.version,
    reason: explanation,
    confirmed: true,
  };
  const callbacks = {
    onSuccess: () => emit('success'),
    onRejected: (failure: unknown) => {
      conflictIds.value = billingConflictIds(failure);
      emit('requestError', failure);
      emit('reload');
    },
  };
  const details = [
    studentLabel,
    `${line.subjectName} · ${line.rateName}`,
    `原因 ${explanation}`,
  ];
  if (mode === 'coverage') {
    const newEnd = endDate.value;
    if (
      !newEnd ||
      newEnd === line.endDate ||
      (line.startDate && newEnd < line.startDate)
    ) {
      error.value = '请选择不同于当前截止日且不早于开始日的新截止日。';
      return;
    }
    command.prepare({
      title: '核对服务期间调整',
      acceptText: '确认调期',
      details: [
        ...details,
        `原截止日 ${line.endDate} · 新截止日 ${newEnd} · 续费起日 ${renewal.value}`,
      ],
      submit: (commandId) =>
        api.coverage(line.id, { ...base, commandId, endDate: newEnd }),
      ...callbacks,
    });
    return;
  }
  const amountCents = positiveCents(amount.value);
  const channels = readPayments(payments.value);
  if (
    !amountCents ||
    !channels?.length ||
    sumMoney(channels.map((item) => item.amountCents)) !== BigInt(amountCents)
  ) {
    error.value = '请输入正补收金额，实际渠道的合计须等于补收金额。';
    return;
  }
  command.prepare({
    title: '核对原明细补收',
    acceptText: '确认已收',
    details: [
      ...details,
      `补收 ${formatMoney(amountCents)} · 业务日 ${campus.today}`,
      ...channels.map(
        (item) =>
          `${props.channels.find(({ id }) => id === item.channelId)?.name ?? item.channelId} ${formatMoney(item.amountCents)}`,
      ),
    ],
    submit: (commandId) =>
      api.supplement(line.id, { ...base, commandId, amountCents, channels }),
    ...callbacks,
  });
}
</script>

<template>
  <div class="space-y-3">
    <h3 class="font-medium">
      {{ mode === 'coverage' ? '调整服务期间' : '原明细补收' }} ·
      {{ line.subjectName }}
    </h3>
    <p>
      当前期间 {{ line.startDate ?? '—' }} 至 {{ line.endDate ?? '—' }} · 原金额
      {{ formatMoney(line.amountCents) }}
    </p>
    <template v-if="mode === 'coverage'">
      <label class="grid gap-2">新截止日
        <DatePicker
          :value="endDate || undefined"
          format="YYYY-MM-DD"
          value-format="YYYY-MM-DD"
          :disabled-date="
            (date) =>
              Boolean(
                line.startDate && date.format('YYYY-MM-DD') < line.startDate,
              )
          "
          @update:value="
            (value) => (endDate = typeof value === 'string' ? value : '')
          "
        />
      </label>
      <p>续费起日 {{ renewal ?? '—' }}</p>
    </template>
    <template v-else>
      <label class="grid gap-2">补收金额（元）<Input v-model:value="amount" inputmode="decimal" /></label>
      <PaymentFields v-model="payments" :channels="channels" />
    </template>
    <label class="grid gap-2">办理原因<Input v-model:value="reason" /></label>
    <Alert v-if="error" type="error" show-icon :message="error" />
    <Space>
      <Button @click="emit('cancel')">返回原明细</Button><Button type="primary" @click="review">
        核对{{ mode === 'coverage' ? '调期' : '补收' }}
      </Button>
    </Space>
    <BillingConfirm :command="command" />
    <Space v-if="conflictIds.length" wrap>
      <Button
        v-for="id in conflictIds"
        :key="id"
        type="link"
        @click="emit('conflict', id)"
      >
        查看期间冲突单 SF{{ id }}
      </Button>
    </Space>
  </div>
</template>
