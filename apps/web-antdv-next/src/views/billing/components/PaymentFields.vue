<script setup lang="ts">
import type { BillingChannel } from '#/api/billing-types';

import { Button, Input, Select } from 'antdv-next';

export interface PaymentDraft {
  channelId?: string;
  amount: string;
}

defineProps<{ channels: BillingChannel[] }>();
const rows = defineModel<PaymentDraft[]>({ required: true });
</script>

<template>
  <div class="space-y-2">
    <div v-for="(row, index) in rows" :key="index" class="billing-toolbar">
      <label>
        渠道 {{ index + 1 }}
        <Select
          v-model:value="row.channelId"
          :options="
            channels
              .filter((item) => item.active)
              .map(({ id, name }) => ({ value: id, label: name }))
          "
        />
      </label>
      <label>
        实收金额（元）
        <Input
          v-model:value="row.amount"
          inputmode="decimal"
          placeholder="0.00"
        />
      </label>
      <Button @click="rows.splice(index, 1)">移除此渠道</Button>
    </div>
    <Button @click="rows.push({ amount: '' })">添加收款渠道</Button>
  </div>
</template>
