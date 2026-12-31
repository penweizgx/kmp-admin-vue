<script setup lang="ts">
import type {
  BillingCampus,
  BillingCatalog,
  BillingPlan,
  BillingPlanInput,
  BillingPlanPreview,
  BillingStudent,
} from '#/api/billing-types';

import { computed, ref } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Input,
  Modal,
  Select,
  Space,
  Tag,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { commandOutcome } from '#/features/billing/command-outcome';
import {
  billingErrorStatus,
  billingErrorText,
} from '#/features/billing/errors';
import { studentLabel } from '#/features/billing/forms';
import { formatMoney, toMinorUnits } from '#/features/billing/money';
import { usePendingBillingReceipts } from '#/features/billing/usePendingBillingReceipts';

import { useBillingDecision } from './useBillingDecision';

const props = defineProps<{
  campus: BillingCampus;
  catalog: BillingCatalog;
  students: BillingStudent[];
  plan?: BillingPlan;
}>();
const emit = defineEmits<{ requestError: [error: unknown]; saved: [] }>();
const { ask, BillingDecision } = useBillingDecision();
const api = billingApi(props.campus.id);
const pending = usePendingBillingReceipts(() => props.campus.id);
const subjectId = ref(props.plan?.subjectId);
const rateId = ref(props.plan?.rateId);
const startDate = ref(props.plan?.startDate ?? '');
const endDate = ref(props.plan?.endDate ?? '');
const pauses = ref(props.plan?.pauses.map((item) => ({ ...item })) ?? []);
const replace = ref(false);
const agreementMode = ref<BillingPlanInput['agreementMode']>('KEEP');
const agreement = ref(
  typeof props.plan?.agreementCents === 'string'
    ? formatMoney(props.plan.agreementCents)
    : '',
);
const agreementReason = ref(props.plan?.agreementReason ?? '');
const notice = ref('');
const working = ref(false);
interface PreparedPlan {
  student: BillingStudent;
  result?: BillingPlanPreview['items'][number];
  input?: BillingPlanInput;
  previewToken?: string;
  commandId?: string;
  release?: () => void;
  state: 'blocked' | 'failed' | 'ready' | 'saved' | 'skipped' | 'unknown';
  error?: string;
}
const preview = ref<PreparedPlan[]>([]);
const confirmation = ref(false);
const batch = computed(() => props.students.length > 1);
const states = {
  blocked: '预览失败',
  failed: '登记失败',
  ready: '可保存',
  saved: '已保存',
  skipped: '保留',
  unknown: '待核回执',
};
const awaiting = computed(() =>
  preview.value.filter(({ state }) => state === 'ready'),
);
const changed = computed(() =>
  preview.value.some(({ state }) => state === 'saved'),
);
const uncertain = computed(() =>
  preview.value.some(({ state }) => state === 'unknown'),
);

const allowAdjust = props.campus.permissions.includes(BILLING_ACCESS.adjust);
const subjects = computed(() =>
  props.catalog.subjects.filter(
    (item) => item.active || item.id === props.plan?.subjectId,
  ),
);
const rates = computed(
  () =>
    subjects.value
      .find(({ id }) => id === subjectId.value)
      ?.rates.filter((item) => item.active || item.id === props.plan?.rateId) ??
    [],
);
const labels = {
  ADD: '新增',
  REPLACE: '替换',
  EDIT: '修改',
  SKIP: '保留',
  CONFLICT: '冲突',
};

async function check() {
  if (working.value || confirmation.value || uncertain.value) return;
  if (
    !subjectId.value ||
    !rateId.value ||
    (startDate.value && endDate.value && endDate.value < startDate.value) ||
    pauses.value.some(
      (item) =>
        !item.startDate || !item.endDate || item.startDate > item.endDate,
    )
  ) {
    notice.value = '请核对项目、标准、方案期间及暂停起止日。';
    return;
  }
  const cents = toMinorUnits(agreement.value);
  if (
    agreementMode.value === 'SET' &&
    (cents === null || !agreementReason.value.trim())
  ) {
    notice.value = '协议价需要有效金额和原因，免费可填 0。';
    return;
  }
  const input: BillingPlanInput = {
    studentIds: props.students.map((student) => student.id),
    subjectId: subjectId.value,
    rateId: rateId.value,
    planId: props.plan?.id,
    startDate: startDate.value || undefined,
    endDate: endDate.value || null,
    pauses: pauses.value.map((pause) => ({ ...pause })),
    mode: replace.value ? 'REPLACE' : 'MISSING_ONLY',
    agreementMode: agreementMode.value,
    agreementCents: agreementMode.value === 'SET' ? cents : undefined,
    agreementReason:
      agreementMode.value === 'SET' ? agreementReason.value.trim() : undefined,
  };
  notice.value = '';
  working.value = true;
  try {
    const previous = new Map(preview.value.map((row) => [row.student.id, row]));
    const next: PreparedPlan[] = [];
    for (const student of props.students) {
      const existing = previous.get(student.id);
      if (existing?.state === 'saved') {
        next.push(existing);
        continue;
      }
      const individual = { ...input, studentIds: [student.id] };
      try {
        const result = await api.previewPlans(individual);
        const row = result.items[0];
        if (!row) {
          next.push({ student, state: 'blocked', error: '缺少学生预览结果。' });
          continue;
        }
        let state: PreparedPlan['state'] = 'ready';
        if (row.status === 'CONFLICT') state = 'blocked';
        if (row.status === 'SKIP') state = 'skipped';
        next.push({
          student,
          state,
          result: row,
          input: individual,
          previewToken: result.previewToken,
        });
      } catch (error) {
        emit('requestError', error);
        next.push({
          student,
          state: 'blocked',
          error: billingErrorText(error),
        });
      }
    }
    preview.value = next;
    if (awaiting.value.length > 0) confirmation.value = true;
    else notice.value = '暂无可保存的方案，请查看逐人结果。';
  } finally {
    working.value = false;
  }
}

async function submit(row: PreparedPlan) {
  if (!row.input || !row.previewToken) return;
  row.commandId ??= crypto.randomUUID();
  row.release ??= pending.remember(row.commandId);
  try {
    await api.savePlans({
      ...row.input,
      commandId: row.commandId,
      previewToken: row.previewToken,
    });
    row.state = 'saved';
    row.error = undefined;
    row.release();
  } catch (error) {
    emit('requestError', error);
    if (commandOutcome(billingErrorStatus(error)) === 'unknown') {
      row.state = 'unknown';
      row.error = '登记结果待核对，请先查询原回执。';
    } else {
      row.state = 'failed';
      row.error = billingErrorText(error);
      row.release();
    }
  }
}

async function save() {
  if (!confirmation.value || working.value) return;
  confirmation.value = false;
  working.value = true;
  try {
    for (const row of awaiting.value) await submit(row);
    if (!batch.value && changed.value) emit('saved');
  } finally {
    working.value = false;
  }
}

async function checkReceipt(row: PreparedPlan) {
  if (!row.commandId || working.value) return;
  working.value = true;
  try {
    const receipt = await api.receipt(row.commandId);
    if (receipt) {
      row.state = 'saved';
      row.error = undefined;
      row.release?.();
      if (!batch.value) emit('saved');
      return;
    }
    ask({
      title: '暂未查询到方案回执',
      content: '可以沿用原编号重新提交这一项方案。',
      okText: '重试原操作',
      async onOk() {
        working.value = true;
        try {
          await submit(row);
          if (!batch.value && row.state === 'saved') emit('saved');
        } finally {
          working.value = false;
        }
      },
    });
  } catch (error) {
    emit('requestError', error);
    row.error = '当前无法核对原回执。';
  } finally {
    working.value = false;
  }
}
</script>

<template>
  <BillingDecision />
  <div class="space-y-4">
    <div class="billing-toolbar">
      <label>项目<Select
          v-model:value="subjectId"
          :disabled="Boolean(plan)"
          :options="
            subjects.map(({ id, name }) => ({ value: id, label: name }))
          "
          @change="rateId = undefined"
      /></label>
      <label>标准<Select
          v-model:value="rateId"
          :options="
            rates.map(({ id, name, amountCents }) => ({
              value: id,
              label: `${name} · ${formatMoney(amountCents)} 元`,
            }))
          "
      /></label>
      <label>生效起日<DatePicker
          :value="startDate || undefined"
          format="YYYY-MM-DD"
          value-format="YYYY-MM-DD"
          @update:value="
            (value) => (startDate = typeof value === 'string' ? value : '')
          "
      /></label>
      <label>结束日<DatePicker
          :value="endDate || undefined"
          format="YYYY-MM-DD"
          value-format="YYYY-MM-DD"
          @update:value="
            (value) => (endDate = typeof value === 'string' ? value : '')
          "
      /></label>
    </div>
    <p v-if="!plan && !startDate" class="text-muted-foreground">
      首次配置默认使用入园日，已有方案的学生默认使用校区今天。预览会列出最终日期。
    </p>
    <div v-if="!plan && students.length > 1" class="space-y-2">
      <Checkbox v-model:checked="replace">替换已绑定标准</Checkbox>
      <p class="text-muted-foreground">默认只补缺项，已有协议价保持有效。</p>
    </div>
    <div v-if="allowAdjust" class="billing-toolbar">
      <label>
        协议价处理
        <Select
          v-model:value="agreementMode"
          :options="[
            { value: 'KEEP', label: '保留协议价' },
            { value: 'SET', label: '设置协议价' },
            { value: 'CLEAR', label: '清除协议价' },
          ]"
        />
      </label>
      <template v-if="agreementMode === 'SET'">
        <label>协议价（元）<Input v-model:value="agreement" inputmode="decimal" /></label>
        <label>原因<Input v-model:value="agreementReason" /></label>
      </template>
    </div>
    <div class="space-y-2">
      <p>暂停期间 · 暂停不会产生退款</p>
      <div
        v-for="(pause, index) in pauses"
        :key="index"
        class="billing-toolbar"
      >
        <label>暂停开始<DatePicker
            :value="pause.startDate || undefined"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            @update:value="
              (value) =>
                (pause.startDate = typeof value === 'string' ? value : '')
            "
        /></label>
        <label>暂停结束<DatePicker
            :value="pause.endDate || undefined"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            @update:value="
              (value) =>
                (pause.endDate = typeof value === 'string' ? value : '')
            "
        /></label>
        <Button @click="pauses.splice(index, 1)">删除暂停</Button>
      </div>
      <Button @click="pauses.push({ startDate: '', endDate: '' })">
        添加暂停期间
      </Button>
    </div>
    <Alert v-if="notice" show-icon type="warning" :message="notice" />
    <ul v-if="preview.length > 0" class="space-y-2" aria-live="polite">
      <li v-for="row in preview" :key="row.student.id">
        <Space wrap>
          <Tag>{{ states[row.state] }}</Tag>
          <Tag v-if="row.result">{{ labels[row.result.status] }}</Tag>
          {{ studentLabel(row.student) }}
          {{ row.result?.reason ?? row.error }}
          <Button
            v-if="row.state === 'unknown'"
            size="small"
            :loading="working"
            @click="checkReceipt(row)"
          >
            核对回执
          </Button>
        </Space>
      </li>
    </ul>
    <Space wrap class="flex justify-end">
      <Button v-if="changed && !uncertain" @click="$emit('saved')">
        完成并刷新档案
      </Button>
      <Button
        type="primary"
        :loading="working"
        :disabled="uncertain"
        @click="check"
      >
        预览方案变更
      </Button>
    </Space>
    <Modal
      v-model:open="confirmation"
      title="核对收费方案"
      ok-text="确认保存方案"
      cancel-text="返回修改"
      @ok="save"
    >
      <p>本次可保存 {{ awaiting.length }} 人，各学生分别登记。</p>
      <ul>
        <li v-for="row in awaiting" :key="row.student.id">
          {{ studentLabel(row.student) }} · {{ row.result?.plan?.rateName }} ·
          {{ formatMoney(row.result?.plan?.effectiveCents) }} 元 ·
          {{ row.result?.plan?.startDate }} 起
        </li>
      </ul>
    </Modal>
  </div>
</template>
