<script setup lang="ts">
import type { ChargeLineInput, ChargePreview } from '#/api/billing-types';

import { servicePeriod } from '#/features/billing/charge-review';
import { formatMoney } from '#/features/billing/money';

defineProps<{
  campus: string;
  student: string;
  day: string;
  quote: ChargePreview;
  inputs: ChargeLineInput[];
  payments: string[];
}>();
</script>
<template>
  <section
    class="my-3 space-y-3 break-words text-sm tabular-nums"
    aria-label="本次收费核对"
  >
    <div>
      <p class="text-xs text-muted-foreground">
        {{ campus }} · 业务日 {{ day }}
      </p>
      <h3 class="mt-1 break-all text-base font-semibold">{{ student }}</h3>
    </div>
    <div class="divide-y divide-border border-y border-border">
      <div v-for="(line, index) in quote.lines" :key="index" class="py-2">
        <div class="flex flex-wrap justify-between gap-2 font-medium">
          <span>{{ line.subjectName }} · {{ line.rateName }}</span><span>{{ formatMoney(line.amountCents) }} 元</span>
        </div>
        <div class="text-xs text-muted-foreground">
          {{ servicePeriod(line) }}
        </div>
        <p v-if="inputs[index]?.adjustmentReason" class="break-all text-xs">
          建议 {{ formatMoney(line.suggestedCents) }} 元 · 调整原因
          {{ inputs[index]?.adjustmentReason }}
        </p>
        <p
          v-for="deposit in inputs[index]?.deposits"
          :key="deposit.depositId"
          class="break-all text-xs"
        >
          预收原笔 #{{ deposit.depositId }} · 转用
          {{ formatMoney(deposit.amountCents) }} 元
        </p>
        <p
          v-if="line.balanceCents !== '0' || line.depositCents !== '0'"
          class="text-xs text-muted-foreground"
        >
          余额抵扣 {{ formatMoney(line.balanceCents) }} 元 · 预收转用
          {{ formatMoney(line.depositCents) }} 元
        </p>
      </div>
    </div>
    <dl class="space-y-1">
      <div
        v-for="item in [
          { title: '应缴', value: quote.dueCents },
          { title: '余额抵扣', value: quote.balanceCents },
          { title: '预收转用', value: quote.depositCents },
          { title: '应外收', value: quote.externalCents },
        ]"
        :key="item.title"
        class="flex justify-between gap-2"
      >
        <dt class="text-muted-foreground">{{ item.title }}</dt>
        <dd>{{ formatMoney(item.value) }} 元</dd>
      </div>
    </dl>
    <div class="rounded-md bg-muted p-3">
      <div
        class="flex flex-wrap items-center justify-between gap-2 font-semibold"
      >
        <span>实收合计</span><span class="text-lg">{{ formatMoney(quote.receivedCents) }} 元</span>
      </div>
      <div class="text-muted-foreground">{{ payments.join(' · ') }}</div>
      <p v-if="BigInt(quote.overpaymentCents) > 0n">
        超收转余额 {{ formatMoney(quote.overpaymentCents) }} 元 ·
        {{
          quote.lines.find(
            (line) => line.subjectId === quote.overpaymentSubjectId,
          )?.subjectName ?? quote.lines[0]?.subjectName
        }}
      </p>
    </div>
  </section>
</template>
