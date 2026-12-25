<script setup lang="ts">
import type {
  BillingCampus,
  BillingRate,
  BillingRateInput,
  BillingSettingsInput,
  BillingSubject,
  BillingSubjectInput,
} from '#/api/billing-types';

import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute } from 'vue-router';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Input,
  InputNumber,
  message,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { PERIOD_MODES } from '#/features/billing/forms';
import { formatMoney, toMinorUnits } from '#/features/billing/money';
import { billingSettingsReturnRoute } from '#/features/billing/settings-navigation';
import { useBillingCommand } from '#/features/billing/useBillingCommand';
import { useBillingRead } from '#/features/billing/useBillingRead';
import { KmpStatusPill } from '#/ui2/components';

import BillingConfirm from './BillingConfirm.vue';
import BillingReadState from './BillingReadState.vue';
import { useBillingDecision } from './useBillingDecision';

const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{ requestError: [error: unknown] }>();
const route = useRoute();
const returnRoute = computed(() =>
  billingSettingsReturnRoute(route.query, campus.id),
);
const { ask, BillingDecision } = useBillingDecision();
const api = billingApi(campus.id);
const onError = (error: unknown) => emit('requestError', error);
const catalog = useBillingRead(() => campus.id, api.catalog, onError);
const command = useBillingCommand(() => campus.id);
const tab = ref('catalog');
const settings = ref<BillingSettingsInput>();
const settingsVersion = ref('');
const channelName = ref('');
const drawer = ref<'rate' | 'subject'>();
const subjectId = ref<string>();
const editingSubject = ref<BillingSubject>();
const editingRate = ref<BillingRate>();
const subject = ref<BillingSubjectInput>({
  name: '',
  kind: 'TIME',
  collectionTiming: 'ADVANCE',
  attendanceLinked: false,
  active: true,
});
const rate = ref<BillingRateInput>({
  subjectId: '',
  name: '',
  amountCents: '0',
  unit: 'MONTH',
  active: true,
});
const amount = ref('');
const daily = ref('');
const dailyCharge = ref('');
const issue = ref('');
const timeBased = computed(() => subject.value.kind === 'TIME');
const advance = computed(
  () => timeBased.value && subject.value.collectionTiming === 'ADVANCE',
);
const after = computed(
  () => timeBased.value && subject.value.collectionTiming === 'AFTER',
);
const rateOptions = {
  DAY: '天',
  MONTH: '月',
  QUARTER: '季度',
  TERM: '学期',
  PIECE: '件',
  SET: '套',
  TIME: '次',
};
const rateColumns = [
  { dataIndex: 'name', title: '标准', width: 180 },
  { key: 'amount', title: '单价 / 单位', align: 'right' as const, width: 140 },
  { key: 'daily', title: '日退额', align: 'right' as const, width: 112 },
  { key: 'usageCount', title: '使用人数', align: 'right' as const, width: 96 },
  { key: 'status', title: '状态', width: 96 },
  { key: 'action', title: '操作', align: 'right' as const, width: 96 },
];

function settingsPayload(saved: BillingSettingsInput): BillingSettingsInput {
  return {
    channels: saved.channels.map((item) => ({ ...item })),
    renewalNoticeDays: saved.renewalNoticeDays,
    depositsEnabled: saved.depositsEnabled,
    balanceReminder: saved.balanceReminder,
    depositNoticeDays: saved.depositNoticeDays,
    partialMonthMode: saved.partialMonthMode,
  };
}
const dirty = computed(
  () =>
    !!(
      settings.value &&
      catalog.value.value &&
      JSON.stringify(settings.value) !==
        JSON.stringify(settingsPayload(catalog.value.value.settings))
    ),
);

function loadSettingsDraft() {
  const saved = catalog.value.value?.settings;
  if (!saved) return;
  settings.value = settingsPayload(saved);
  settingsVersion.value = saved.version;
  issue.value = '';
}
watch(
  () => catalog.value.value?.settings,
  () => {
    if (!settings.value) loadSettingsDraft();
  },
  { immediate: true },
);

function editSubject(item?: BillingSubject) {
  editingSubject.value = item;
  subject.value = item
    ? {
        name: item.name,
        kind: item.kind,
        collectionTiming: item.collectionTiming,
        attendanceLinked: item.attendanceLinked,
        leavePolicy: item.leavePolicy,
        leaveThresholdDays: item.leaveThresholdDays,
        refundMode: item.refundMode,
        dailyRefundCents: item.dailyRefundCents,
        postChargeMode: item.postChargeMode,
        dailyChargeCents: item.dailyChargeCents,
        active: item.active,
      }
    : {
        name: '',
        kind: 'TIME',
        collectionTiming: 'ADVANCE',
        attendanceLinked: false,
        active: true,
      };
  daily.value =
    typeof item?.dailyRefundCents === 'string'
      ? formatMoney(item.dailyRefundCents)
      : '';
  dailyCharge.value =
    typeof item?.dailyChargeCents === 'string'
      ? formatMoney(item.dailyChargeCents)
      : '';
  issue.value = '';
  drawer.value = 'subject';
}

function editRate(parent: BillingSubject, item?: BillingRate) {
  subjectId.value = parent.id;
  editingRate.value = item;
  rate.value = item
    ? {
        subjectId: parent.id,
        name: item.name,
        amountCents: item.amountCents,
        unit: item.unit,
        dailyRefundCents: item.dailyRefundCents,
        active: item.active,
      }
    : {
        subjectId: parent.id,
        name: '',
        amountCents: '0',
        unit: parent.kind === 'TIME' ? 'MONTH' : 'TIME',
        active: true,
      };
  daily.value =
    typeof item?.dailyRefundCents === 'string'
      ? formatMoney(item.dailyRefundCents)
      : '';
  amount.value = item ? formatMoney(item.amountCents) : '';
  issue.value = '';
  drawer.value = 'rate';
}

function closeDrawer() {
  if (command.confirmation.value) return;
  drawer.value = undefined;
  issue.value = '';
}

function afterSave() {
  drawer.value = undefined;
  catalog.refresh();
  message.success('收费设置已保存');
}

function saveSubject() {
  const draft = subject.value;
  const refund = advance.value && draft.attendanceLinked;
  const postCharge = after.value;
  const refundCents = daily.value ? toMinorUnits(daily.value) : undefined;
  const chargeCents = dailyCharge.value
    ? toMinorUnits(dailyCharge.value)
    : undefined;
  if (
    !draft.name.trim() ||
    refundCents === null ||
    chargeCents === null ||
    (postCharge &&
      draft.postChargeMode === 'ATTENDED_DAYS' &&
      (!draft.attendanceLinked || chargeCents === undefined))
  ) {
    issue.value = '请核对项目名称、金额及考勤计费条件。';
    return;
  }
  const input: BillingSubjectInput = {
    name: draft.name.trim(),
    kind: draft.kind,
    active: draft.active,
    collectionTiming: timeBased.value
      ? (draft.collectionTiming ?? 'ADVANCE')
      : undefined,
    attendanceLinked: timeBased.value && draft.attendanceLinked,
    leavePolicy: refund ? draft.leavePolicy : undefined,
    leaveThresholdDays:
      refund && draft.leavePolicy === 'CONSECUTIVE'
        ? draft.leaveThresholdDays
        : undefined,
    refundMode: refund ? draft.refundMode : undefined,
    dailyRefundCents:
      refund && draft.refundMode === 'FIXED' ? refundCents : undefined,
    postChargeMode: postCharge ? draft.postChargeMode : undefined,
    dailyChargeCents:
      postCharge && draft.postChargeMode === 'ATTENDED_DAYS'
        ? chargeCents
        : undefined,
  };
  const original = editingSubject.value;
  command.prepare({
    title: input.active ? '核对收费项目' : '确认停用收费项目',
    details: [
      input.name,
      input.kind === 'TIME' ? '按时间收费' : '按次收费',
      ...(original
        ? [
            `当前有效方案 ${original.usageCount} 人`,
            `待处理月度费用 ${original.pendingStudentCount ?? 0} 人、${original.pendingMonthCount ?? 0} 项`,
            ...(original.affectedMonths?.length
              ? [`待处理月份 ${original.affectedMonths.join('、')}`]
              : []),
          ]
        : []),
    ],
    submit: (commandId) =>
      api.saveSubject({
        ...input,
        commandId,
        id: original?.id,
        expectedVersion: original?.version,
        confirmed: true,
      }),
    onSuccess: afterSave,
    onRejected: (error) => {
      onError(error);
      catalog.refresh();
    },
  });
}

function saveRate() {
  const draft = rate.value;
  const cents = toMinorUnits(amount.value);
  const refundCents = daily.value ? toMinorUnits(daily.value) : undefined;
  if (!draft.name.trim() || cents === null || refundCents === null) {
    issue.value = '请填写标准名称和有效金额，免费金额填 0。';
    return;
  }
  const input: BillingRateInput = {
    ...draft,
    name: draft.name.trim(),
    amountCents: cents,
    dailyRefundCents: refundCents,
  };
  const original = editingRate.value;
  command.prepare({
    title: input.active ? '核对收费标准' : '确认停用收费标准',
    details: [
      `${input.name} · ${formatMoney(cents)} 元 / ${rateOptions[input.unit]}${cents === '0' ? ' · 免费' : ''}`,
      ...(original
        ? [`当前在用 ${original.usageCount} 人，原收费记录保留登记时的价格。`]
        : []),
    ],
    submit: (commandId) =>
      api.saveRate({
        ...input,
        commandId,
        id: original?.id,
        expectedVersion: original?.version,
        confirmed: true,
      }),
    onSuccess: afterSave,
    onRejected: (error) => {
      onError(error);
      catalog.refresh();
    },
  });
}

function addChannel() {
  const name = channelName.value.trim();
  if (
    !settings.value ||
    !name ||
    settings.value.channels.some((channel) => channel.name === name)
  )
    return;
  const id = `CUSTOM_${crypto.randomUUID().slice(0, 8)}`;
  settings.value.channels.push({ id, name, active: true });
  channelName.value = '';
}

function saveSettings() {
  const original = catalog.value.value?.settings;
  if (!settings.value || !original || !dirty.value) return;
  const input = settingsPayload(settings.value);
  if (
    !Number.isInteger(input.renewalNoticeDays) ||
    !Number.isInteger(input.depositNoticeDays) ||
    input.renewalNoticeDays < 0 ||
    input.depositNoticeDays < 0 ||
    input.channels.some((channel) => !channel.name.trim())
  ) {
    issue.value = '提醒天数必须为非负整数，渠道名称不能为空。';
    return;
  }
  const version =
    settingsVersion.value === original.version
      ? settingsVersion.value
      : original.version;
  command.prepare({
    title: '核对校区收费偏好',
    details: [
      `续费提醒提前 ${input.renewalNoticeDays} 天 · 预收提醒 ${input.depositNoticeDays} 天`,
      `启用渠道 ${
        input.channels
          .filter((item) => item.active)
          .map((item) => item.name)
          .join('、') || '无'
      }`,
      original.depositsEnabled && !input.depositsEnabled
        ? `关闭新收预收款。现有未结 ${original.openDepositCount} 笔，${formatMoney(original.openDepositCents)} 元，仍可查询和处置。`
        : `新收预收款 ${input.depositsEnabled ? '启用' : '关闭'}`,
      ...(version === settingsVersion.value
        ? []
        : [
            `期间已有其他更新。服务端当前续费提醒 ${original.renewalNoticeDays} 天，预收提醒 ${original.depositNoticeDays} 天，请核对当前编辑。`,
          ]),
    ],
    submit: (commandId) =>
      api.saveSettings({
        ...input,
        commandId,
        expectedVersion: version,
        confirmed: true,
      }),
    onSuccess: () => {
      settings.value = undefined;
      afterSave();
    },
    onRejected: (error) => {
      onError(error);
      catalog.refresh();
    },
  });
}

const currentRateParent = computed(() =>
  catalog.value.value?.subjects.find(({ id }) => id === subjectId.value),
);
const dailyExample = computed(() => {
  const cents = toMinorUnits(daily.value);
  if (
    cents === null ||
    !advance.value ||
    !subject.value.attendanceLinked ||
    subject.value.refundMode !== 'FIXED'
  )
    return undefined;
  const threshold =
    subject.value.leavePolicy === 'CONSECUTIVE'
      ? (subject.value.leaveThresholdDays ?? 1)
      : 1;
  return threshold > 5
    ? '连续请假 5 天未达到门槛，应退 0.00 元。'
    : `符合规则的请假 5 天 × ${formatMoney(cents)} 元 = ${formatMoney((BigInt(cents) * 5n).toString())} 元。`;
});
onBeforeRouteLeave(() => {
  if (command.confirmation.value) return false;
  if (!dirty.value && !drawer.value) return true;
  return new Promise<boolean>((resolve) => {
    ask({
      title: '放弃尚未保存的设置？',
      okText: '放弃修改',
      cancelText: '继续编辑',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
});
</script>

<template>
  <BillingDecision />
  <div class="bst-page">
    <div v-if="returnRoute" class="bst-top-nav">
      <RouterLink v-slot="{ navigate }" :to="returnRoute" custom>
        <Button @click="navigate">返回校区设置</Button>
      </RouterLink>
    </div>

    <BillingReadState :failed="catalog.failed.value" @retry="catalog.refresh" />
    <Spin
      v-if="catalog.loading.value && !catalog.value.value"
      class="w-full py-10"
    />

    <Tabs v-if="catalog.value.value" v-model:active-key="tab" class="bst-tabs">
      <Tabs.TabPane key="catalog" tab="项目与标准">
        <div class="bst-tab-head">
          <Button type="primary" @click="editSubject()">新建项目</Button>
        </div>

        <Empty
          v-if="!catalog.value.value.subjects.length"
          description="尚无收费项目，可先新建项目。"
        />

        <div v-else class="bst-subject-list">
          <section
            v-for="item in catalog.value.value.subjects"
            :key="item.id"
            class="bst-panel"
          >
            <div class="bst-panel__head">
              <div class="bst-panel__title-wrap">
                <h2 class="bst-panel__title">{{ item.name }}</h2>
                <KmpStatusPill
                  :label="item.active ? '启用' : '已停用'"
                  size="sm"
                  :tone="item.active ? 'success' : 'neutral'"
                />
              </div>
              <Space wrap>
                <Button size="small" @click="editSubject(item)">
                  编辑项目
                </Button>
                <Button
                  v-if="item.active"
                  size="small"
                  @click="editRate(item)"
                >
                  新增标准
                </Button>
              </Space>
            </div>

            <div class="bst-subject-meta kmp-tabular">
              <span>
                {{
                  item.kind === 'QUANTITY'
                    ? '按次'
                    : item.collectionTiming === 'AFTER'
                      ? '按时间 · 事后收费'
                      : '按时间 · 提前收费'
                }}
              </span>
              <template v-if="item.kind === 'TIME'">
                <span class="bst-dot">·</span>
                <span>{{
                  item.attendanceLinked ? '联动考勤' : '独立计费'
                }}</span>
              </template>
              <span class="bst-dot">·</span>
              <span>当前有效方案 {{ item.usageCount }} 人</span>
              <template v-if="item.affectedMonths?.length">
                <span class="bst-dot">·</span>
                <span>
                  待处理月份 {{ item.affectedMonths.join('、') }} ·
                  {{ item.pendingStudentCount }} 人
                </span>
              </template>
            </div>

            <div class="kmp-table bst-table-wrap">
              <Table
                class="billing-table"
                :columns="rateColumns"
                :data-source="item.rates"
                :pagination="false"
                row-key="id"
                :scroll="{ x: 580 }"
                size="small"
              >
                <template #bodyCell="{ column, record }">
                  <span
                    v-if="column.key === 'amount'"
                    class="bst-amount kmp-tabular"
                  >
                    {{ formatMoney(record.amountCents) }} /
                    {{ rateOptions[(record as BillingRate).unit] }}
                    {{ record.amountCents === '0' ? '· 免费' : '' }}
                  </span>
                  <span
                    v-else-if="column.key === 'daily'"
                    class="bst-cell-secondary kmp-tabular"
                  >
                    {{
                      typeof record.dailyRefundCents !== 'string'
                        ? '沿用项目'
                        : formatMoney(record.dailyRefundCents)
                    }}
                  </span>
                  <span
                    v-else-if="column.key === 'usageCount'"
                    class="bst-cell-secondary kmp-tabular"
                  >
                    {{ record.usageCount }}
                  </span>
                  <KmpStatusPill
                    v-else-if="column.key === 'status'"
                    :label="record.active ? '启用' : '已停用'"
                    size="sm"
                    :tone="record.active ? 'success' : 'neutral'"
                  />
                  <Button
                    v-else-if="column.key === 'action'"
                    size="small"
                    type="link"
                    @click="editRate(item, record as BillingRate)"
                  >
                    编辑标准
                  </Button>
                </template>
              </Table>
            </div>
          </section>
        </div>
      </Tabs.TabPane>

      <Tabs.TabPane key="preferences" tab="校区偏好">
        <div v-if="settings" class="bst-pref-stack">
          <section class="bst-panel">
            <h2 class="bst-panel__title">收款渠道</h2>
            <div class="bst-channel-list">
              <div
                v-for="channel in settings.channels"
                :key="channel.id"
                class="billing-toolbar"
              >
                <label>
                  渠道名称
                  <Input v-model:value="channel.name" />
                </label>
                <Checkbox v-model:checked="channel.active">启用</Checkbox>
              </div>
              <div class="billing-toolbar">
                <label>
                  新渠道名称
                  <Input v-model:value="channelName" />
                </label>
                <Button @click="addChannel">添加渠道</Button>
              </div>
            </div>
          </section>

          <section class="bst-panel">
            <h2 class="bst-panel__title">提醒与收款规则</h2>
            <div class="billing-toolbar">
              <label>
                续费提前提醒天数
                <InputNumber
                  v-model:value="settings.renewalNoticeDays"
                  class="kmp-tabular"
                  :min="0"
                  :precision="0"
                />
              </label>
              <label>
                预收超期提醒天数
                <InputNumber
                  v-model:value="settings.depositNoticeDays"
                  class="kmp-tabular"
                  :min="0"
                  :precision="0"
                />
              </label>
              <label>
                不足月默认方式
                <Select
                  v-model:value="settings.partialMonthMode"
                  :options="PERIOD_MODES"
                />
              </label>
            </div>
            <Space wrap>
              <Checkbox v-model:checked="settings.depositsEnabled">
                允许新收预收款
              </Checkbox>
              <Checkbox v-model:checked="settings.balanceReminder">
                提示可用余额
              </Checkbox>
            </Space>
            <Alert
              v-if="
                catalog.value.value.settings.depositsEnabled &&
                !settings.depositsEnabled
              "
              :message="`旧预收款继续可办理，未结 ${catalog.value.value.settings.openDepositCount} 笔 · ${formatMoney(catalog.value.value.settings.openDepositCents)} 元。`"
              show-icon
              type="warning"
            />
          </section>

          <Alert
            v-if="settingsVersion !== catalog.value.value.settings.version"
            message="偏好已被更新。当前输入已保留，保存前重新核对版本和配置。"
            show-icon
            type="warning"
          />
          <Alert v-if="issue" :message="issue" show-icon type="error" />
          <div class="bst-pref-footer">
            <Button :disabled="!dirty" @click="loadSettingsDraft">
              放弃修改
            </Button>
            <Button :disabled="!dirty" type="primary" @click="saveSettings">
              保存偏好
            </Button>
          </div>
        </div>
      </Tabs.TabPane>
    </Tabs>

    <Drawer
      :open="Boolean(drawer)"
      :title="drawer === 'subject' ? '收费项目' : '收费标准'"
      width="min(640px, 100vw)"
      @close="closeDrawer"
    >
      <div v-if="drawer === 'subject'" class="grid gap-4">
        <label class="grid gap-1.5">
          项目名称
          <Input v-model:value="subject.name" />
        </label>
        <div class="billing-toolbar">
          <label>
            计费类型
            <Select
              v-model:value="subject.kind"
              :options="[
                { value: 'TIME', label: '按时间' },
                { value: 'QUANTITY', label: '按次' },
              ]"
            />
          </label>
          <label v-if="timeBased">
            收取时点
            <Select
              v-model:value="subject.collectionTiming"
              :options="[
                { value: 'ADVANCE', label: '提前收费' },
                { value: 'AFTER', label: '事后收费' },
              ]"
            />
          </label>
        </div>
        <Checkbox v-if="timeBased" v-model:checked="subject.attendanceLinked">
          按考勤确定月度费用依据
        </Checkbox>
        <div v-if="advance && subject.attendanceLinked" class="billing-toolbar">
          <label>
            请假规则
            <Select
              v-model:value="subject.leavePolicy"
              :options="[
                { value: 'ANY', label: '按符合条件的请假天' },
                { value: 'CONSECUTIVE', label: '连续请假满天数' },
                { value: 'MANUAL', label: '人工判断' },
              ]"
            />
          </label>
          <label v-if="subject.leavePolicy === 'CONSECUTIVE'">
            连续请假门槛
            <InputNumber
              v-model:value="subject.leaveThresholdDays"
              class="kmp-tabular"
              :min="1"
              :precision="0"
            />
          </label>
          <label>
            按日退费方式
            <Select
              v-model:value="subject.refundMode"
              :options="[
                { value: 'FIXED', label: '固定日退额' },
                { value: 'PRORATED', label: '应缴金额按日折算' },
                { value: 'MANUAL', label: '人工核额' },
              ]"
            />
          </label>
          <label v-if="subject.refundMode === 'FIXED'">
            日退额（元）
            <Input v-model:value="daily" class="kmp-tabular" inputmode="decimal" />
          </label>
        </div>
        <div v-if="after" class="billing-toolbar">
          <label>
            后收口径
            <Select
              v-model:value="subject.postChargeMode"
              :options="[
                { value: 'FIXED', label: '固定金额' },
                {
                  value: 'ATTENDED_DAYS',
                  label: '实到乘日价',
                  disabled: !subject.attendanceLinked,
                },
                { value: 'MANUAL', label: '人工核额' },
              ]"
            />
          </label>
          <label v-if="subject.postChargeMode === 'ATTENDED_DAYS'">
            日价（元）
            <Input
              v-model:value="dailyCharge"
              class="kmp-tabular"
              inputmode="decimal"
            />
          </label>
        </div>
        <Alert
          v-if="dailyExample"
          :message="dailyExample"
          show-icon
          type="info"
        />
        <Checkbox v-model:checked="subject.active">启用项目</Checkbox>
      </div>

      <div v-else-if="drawer === 'rate'" class="grid gap-4">
        <p class="bst-rate-parent">{{ currentRateParent?.name }}</p>
        <label class="grid gap-1.5">
          标准名称
          <Input v-model:value="rate.name" />
        </label>
        <label class="grid gap-1.5">
          单价（元）
          <Input
            v-model:value="amount"
            class="kmp-tabular"
            inputmode="decimal"
            placeholder="免费填 0"
          />
        </label>
        <label class="grid gap-1.5">
          单位
          <Select
            v-model:value="rate.unit"
            :options="
              Object.entries(rateOptions)
                .filter(([value]) =>
                  currentRateParent?.kind === 'TIME'
                    ? ['DAY', 'MONTH', 'QUARTER', 'TERM'].includes(value)
                    : ['PIECE', 'SET', 'TIME'].includes(value),
                )
                .map(([value, label]) => ({ value, label }))
            "
          />
        </label>
        <label
          v-if="
            currentRateParent?.kind === 'TIME' &&
            currentRateParent.attendanceLinked
          "
          class="grid gap-1.5"
        >
          日退额（元）
          <Input
            v-model:value="daily"
            class="kmp-tabular"
            inputmode="decimal"
            placeholder="留空沿用项目，0 表示不退"
          />
        </label>
        <Checkbox v-model:checked="rate.active">启用标准</Checkbox>
      </div>

      <Alert
        v-if="issue"
        class="mt-3"
        :message="issue"
        show-icon
        type="error"
      />

      <template #footer>
        <div class="bst-pref-footer">
          <Button @click="closeDrawer">取消</Button>
          <Button
            type="primary"
            @click="drawer === 'subject' ? saveSubject() : saveRate()"
          >
            核对并保存
          </Button>
        </div>
      </template>
    </Drawer>

    <BillingConfirm :command="command" />
  </div>
</template>

<style scoped>
.bst-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bst-top-nav {
  display: flex;
  align-items: center;
}

.bst-tab-head {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.bst-subject-list,
.bst-pref-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bst-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.bst-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bst-panel__title-wrap {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bst-panel__title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bst-subject-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bst-dot {
  color: var(--kmp-text-muted);
}

.bst-table-wrap {
  min-width: 0;
}

.bst-amount {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bst-cell-secondary {
  font-size: 13px;
  color: var(--kmp-text-secondary);
}

.bst-channel-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bst-pref-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.bst-rate-parent {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}
</style>
