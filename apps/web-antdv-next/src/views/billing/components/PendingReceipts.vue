<script setup lang="ts">
import type { BillingCampus, BillingReceipt } from '#/api/billing-types';

import { nextTick, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Alert, Button, Space } from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { matchesChargeReceipt } from '#/features/billing/charge-review';
import { usePendingBillingReceipts } from '#/features/billing/usePendingBillingReceipts';

const { campus } = defineProps<{ campus: BillingCampus }>();
const router = useRouter();
const route = useRoute();
const receiptPanel = ref<HTMLElement>();
onMounted(async () => {
  if (route.query.focus === 'receipts') {
    await nextTick();
    receiptPanel.value?.focus();
  }
});
const { pending, forget } = usePendingBillingReceipts(() => campus.id);
const results = ref<Record<string, 'failed' | BillingReceipt | null>>({});
const busy = ref<string>();

async function check(id: string) {
  if (busy.value) return;
  busy.value = id;
  try {
    const receipt = await billingApi(campus.id).receipt(id);
    results.value[id] =
      receipt && (receipt.commandId !== id || !receipt.entityId)
        ? 'failed'
        : receipt;
  } catch {
    results.value[id] = 'failed';
  } finally {
    busy.value = undefined;
  }
}
</script>

<template>
  <div ref="receiptPanel" tabindex="-1">
    <Alert
      v-if="pending.length"
      class="mb-4"
      show-icon
      type="warning"
      message="有待核对的收费回执，请勿再次收付款。"
    >
      <template #description>
        <div v-for="id in pending" :key="id" class="my-2">
          <Space wrap>
            <span class="break-all">操作编号 {{ id }}</span>
            <Button size="small" :loading="busy === id" @click="check(id)">
              查询回执
            </Button>
            <span v-if="results[id] === 'failed'">暂时无法核对。</span>
            <span v-else-if="results[id] === null">暂未查到登记，请核实原流水。</span>
            <template v-else-if="results[id]">
              <span class="break-all">已登记 · 编号 {{ results[id]?.entityId }}</span>
              <Button
                v-if="
                  campus.permissions.includes(BILLING_ACCESS.record) &&
                  matchesChargeReceipt(results[id], id)
                "
                size="small"
                @click="
                  router.push({
                    name: 'BillingRecords',
                    query: { campus: campus.id, record: results[id]?.entityId },
                  })
                "
              >
                查看记录
              </Button>
              <Button size="small" @click="forget(id)">确认已核对</Button>
            </template>
          </Space>
        </div>
      </template>
    </Alert>
  </div>
</template>
