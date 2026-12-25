<script setup lang="ts">
import type {
  BillingCampus,
  BillingRateInput,
  BillingSubjectInput,
} from '#/api/billing-types';

import { ref } from 'vue';

import { Alert, Button, Input, Select } from 'antdv-next';

import { billingApi } from '#/api/billing';
import { formatMoney, toMinorUnits } from '#/features/billing/money';
import { useBillingCommand } from '#/features/billing/useBillingCommand';

import BillingConfirm from './BillingConfirm.vue';

const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{
  created: [rateId: string];
  requestError: [error: unknown];
}>();
const api = billingApi(campus.id);
const command = useBillingCommand(() => campus.id);
const subjectId = ref<string>();
const name = ref('');
const kind = ref<BillingSubjectInput['kind']>('QUANTITY');
const rateName = ref('普通');
const amount = ref('');
const error = ref('');

function save() {
  const cents = toMinorUnits(amount.value);
  if (!name.value.trim() || !rateName.value.trim() || cents === null) {
    error.value = '请填写项目名称、标准名称和有效单价。';
    return;
  }
  error.value = '';
  const project = { name: name.value.trim(), kind: kind.value };
  const standard = { name: rateName.value.trim(), cents };
  const saveRate = (id: string) => {
    const rate: BillingRateInput = {
      subjectId: id,
      name: standard.name,
      amountCents: standard.cents,
      unit: project.kind === 'TIME' ? 'MONTH' : 'TIME',
      active: true,
    };
    command.prepare({
      title: '核对临时收费标准',
      details: [
        project.name,
        `${rate.name} · ${formatMoney(rate.amountCents)} 元 / ${rate.unit === 'MONTH' ? '月' : '次'}`,
      ],
      acceptText: '保存并用于本次收费',
      submit: (commandId) =>
        api.saveRate({ ...rate, commandId, confirmed: true }),
      onSuccess: (receipt) => emit('created', receipt.entityId),
      onRejected: (failure) => emit('requestError', failure),
    });
  };
  if (subjectId.value) {
    saveRate(subjectId.value);
    return;
  }
  command.prepare({
    title: '核对临时收费项目',
    details: [
      project.name,
      project.kind === 'TIME' ? '按时间提前收费' : '按次收费',
      `拟配置 ${standard.name} · ${formatMoney(standard.cents)} 元`,
    ],
    acceptText: '确认新建项目',
    submit: (commandId) =>
      api.saveSubject({
        ...project,
        collectionTiming: project.kind === 'TIME' ? 'ADVANCE' : undefined,
        attendanceLinked: false,
        active: true,
        commandId,
        confirmed: true,
      }),
    onSuccess: (receipt) => {
      subjectId.value = receipt.entityId;
      saveRate(receipt.entityId);
    },
    onRejected: (failure) => emit('requestError', failure),
  });
}
</script>

<template>
  <div class="grid gap-4">
    <Alert
      v-if="subjectId"
      show-icon
      type="info"
      message="临时项目已创建，保存收费标准后可加入本次收费。"
    />
    <label>项目名称<Input v-model:value="name" :disabled="Boolean(subjectId)" /></label>
    <label>
      计费类型
      <Select
        v-model:value="kind"
        :disabled="Boolean(subjectId)"
        :options="[
          { value: 'QUANTITY', label: '按次' },
          { value: 'TIME', label: '按月提前收' },
        ]"
      />
    </label>
    <label>标准名称<Input v-model:value="rateName" /></label>
    <label>单价（元）<Input v-model:value="amount" inputmode="decimal" /></label>
    <Alert v-if="error" show-icon type="error" :message="error" />
    <div class="flex justify-end">
      <Button type="primary" @click="save">核对并保存</Button>
    </div>
    <BillingConfirm :command="command" />
  </div>
</template>
