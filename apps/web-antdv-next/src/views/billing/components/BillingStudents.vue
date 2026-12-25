<script setup lang="ts">
import type {
  BillingCampus,
  BillingGap,
  BillingPlan,
  BillingStudent,
} from '#/api/billing-types';
import type { KmpMetricItem, KmpStatusTone } from '#/ui2/components';

import { computed, onActivated, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Drawer,
  Empty,
  Input,
  message,
  Pagination,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { billingErrorText } from '#/features/billing/errors';
import {
  billingSourceLabel,
  GAP_STATES,
  PAYMENT_STATES,
  studentLabel,
} from '#/features/billing/forms';
import { formatMoney, sumMoney } from '#/features/billing/money';
import { useBillingCommand } from '#/features/billing/useBillingCommand';
import { useBillingRead } from '#/features/billing/useBillingRead';
import { KmpMetricStrip, KmpStatusPill } from '#/ui2/components';

import BillingConfirm from './BillingConfirm.vue';
import BillingReadState from './BillingReadState.vue';
import DispositionForm from './DispositionForm.vue';
import PlanEditor from './PlanEditor.vue';

const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{ requestError: [error: unknown] }>();
const route = useRoute();
const router = useRouter();
const api = billingApi(campus.id);
const onError = (error: unknown) => emit('requestError', error);
const can = (permission: string) => campus.permissions.includes(permission);
const limited = !can(BILLING_ACCESS.campusRead);
const showRecords = can(BILLING_ACCESS.record);
const showCharge = can(BILLING_ACCESS.charge);
const keyword = ref('');
const clazzId = ref<string>();
const departed = ref<'active' | 'departed'>();
const applied = ref<{ keyword?: string; clazzId?: string; departed?: boolean }>(
  {},
);
const page = ref(1);
const studentId = ref<string>();
const tab = ref('plans');
const editing = ref<BillingPlan>();
const planStudents = ref<BillingStudent[]>([]);
const batchBusy = ref(false);
const requestNotice = ref('');
const refund = ref<{ subjectId: string; amountCents: string }>();
const classes = useBillingRead(() => campus.id, api.classes, onError);
const catalog = useBillingRead(
  () => (limited ? undefined : campus.id),
  api.catalog,
  onError,
);
const statuses = useBillingRead(
  () => (limited ? { ...applied.value, page: page.value - 1 } : undefined),
  api.statuses,
  onError,
);
const roster = useBillingRead(
  () => (limited ? undefined : { ...applied.value, page: page.value - 1 }),
  api.students,
  onError,
);
const profile = useBillingRead(studentId, api.profile, onError);
const command = useBillingCommand(() => campus.id);

const classOptions = computed(() =>
  (classes.value.value ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
);

function paymentStateTone(
  state: keyof typeof PAYMENT_STATES,
): KmpStatusTone {
  if (state === 'PAID') return 'success';
  if (state === 'DUE') return 'warning';
  if (state === 'UNPAID') return 'danger';
  return 'neutral';
}

function gapTone(state: BillingGap['status']): KmpStatusTone {
  if (state === 'NEVER_PAID' || state === 'GAP') return 'danger';
  if (state === 'DUE') return 'warning';
  return 'info';
}

function studentSecondary(student: BillingStudent) {
  return student.clazzName || '';
}

watch(
  () => (route.name === 'BillingStudents' ? route.fullPath : undefined),
  (path) => {
    if (!path || limited) return;
    const id = route.query.student;
    if (typeof id === 'string' && id) {
      studentId.value = id;
      tab.value = route.query.tab === 'funds' ? 'funds' : 'plans';
    }
  },
  { immediate: true },
);
onActivated(() => {
  if (!limited && studentId.value && !profile.loading.value) profile.refresh();
});

function search() {
  page.value = 1;
  applied.value = {
    keyword: keyword.value.trim() || undefined,
    clazzId: clazzId.value,
    departed:
      limited || departed.value === undefined
        ? undefined
        : departed.value === 'departed',
  };
}

function edit(plan?: BillingPlan) {
  if (!profile.value.value) return;
  editing.value = plan;
  planStudents.value = [profile.value.value.student];
}

async function batch() {
  if (!clazzId.value || batchBusy.value) return;
  batchBusy.value = true;
  requestNotice.value = '';
  try {
    const response = await api.students({
      clazzId: clazzId.value,
      departed: false,
      size: 100,
    });
    if (response.total > 100 || response.items.length === 0) {
      requestNotice.value =
        response.items.length > 0
          ? '本次预览最多支持 100 人。'
          : '该班级没有可设置的在读学生。';
      return;
    }
    editing.value = undefined;
    planStudents.value = response.items;
  } catch (error) {
    onError(error);
    requestNotice.value = billingErrorText(error);
  } finally {
    batchBusy.value = false;
  }
}

function openCharge(gap?: BillingGap) {
  void router.push({
    name: 'BillingCharge',
    query: {
      campus: campus.id,
      student: studentId.value,
      subject: gap?.subjectId,
      rate: gap?.rateId,
      from: gap?.startDate,
      to: gap?.endDate,
    },
  });
}

function openRecords(record?: string) {
  void router.push({
    name: 'BillingRecords',
    query: { campus: campus.id, student: studentId.value, record },
  });
}

function openDeposits(deposit?: string) {
  void router.push({
    name: 'BillingDeposits',
    query: { campus: campus.id, student: studentId.value, deposit },
  });
}

function completeClearance() {
  const item = profile.value.value;
  if (
    !item ||
    item.clearance.status !== 'PENDING' ||
    item.clearance.blockers.length > 0
  )
    return;
  command.prepare({
    title: '确认离校清算',
    details: [
      studentLabel(item.student),
      '预收、余额、有效期间及其他未决费用已核清。',
    ],
    acceptText: '确认清算完成',
    submit: (commandId) =>
      api.clearStudent(item.student.id, {
        commandId,
        expectedVersion: item.version,
        confirmed: true,
      }),
    onSuccess: () => {
      message.success('清算已完成');
      profile.refresh();
    },
    onRejected: (error) => {
      onError(error);
      profile.refresh();
    },
  });
}

const statusColumns = [
  { title: '学生', dataIndex: 'name', width: 160 },
  { title: '班级', dataIndex: 'clazzName', width: 150 },
  { title: '收费项目', dataIndex: 'subjectName', width: 160 },
  { title: '缴费状态', key: 'status', width: 120 },
];
const blockerTitles: Record<string, string> = {
  BALANCE: '剩余余额',
  DEPOSIT: '未处置预收',
  COVERAGE: '有效服务期间',
  MONTH: '月度费用待办',
};
const funds = computed(() =>
  sumMoney(
    profile.value.value?.deposits.map((deposit) => deposit.remainingCents) ??
      [],
  ).toString(),
);

const profileMetrics = computed<KmpMetricItem[]>(() => {
  const current = profile.value.value;
  if (!current) return [];
  const activePlans = current.plans.filter((p) => p.active).length;
  const gapCount = current.gaps.length;
  return [
    {
      key: 'balance',
      label: '可用余额',
      tone: BigInt(current.balanceCents) > 0n ? 'info' : 'default',
      value: `${formatMoney(current.balanceCents)} 元`,
    },
    {
      key: 'deposits',
      label: '预收待处理',
      tone: BigInt(funds.value) > 0n ? 'warning' : 'default',
      value: `${formatMoney(funds.value)} 元`,
    },
    {
      key: 'plans',
      label: '生效方案',
      tone: 'default',
      value: `${activePlans} 项`,
      sub: `共 ${current.plans.length} 项`,
    },
    {
      key: 'gaps',
      label: '待缴缺口',
      tone: gapCount > 0 ? 'danger' : 'success',
      value: `${gapCount} 项`,
    },
  ];
});
</script>

<template>
  <div class="bs-page">
    <!-- Compact Single-Row Filter Bar -->
    <div class="bs-filter-bar">
      <div class="bs-filter-fields">
        <Input
          v-model:value="keyword"
          allow-clear
          aria-label="姓名或学籍号"
          class="bs-filter-keyword"
          placeholder="姓名或学籍号"
          @press-enter="search"
        />
        <Select
          v-model:value="clazzId"
          allow-clear
          aria-label="班级"
          class="bs-filter-select"
          :options="classOptions"
          placeholder="全部班级"
        />
        <Select
          v-if="!limited"
          v-model:value="departed"
          allow-clear
          aria-label="学籍状态"
          class="bs-filter-select"
          :options="[
            { value: 'active', label: '在读' },
            { value: 'departed', label: '离校' },
          ]"
          placeholder="全部学籍状态"
        />
        <Button type="primary" @click="search">查询</Button>
      </div>
      <Button
        v-if="!limited && can(BILLING_ACCESS.plan)"
        :disabled="!clazzId || !catalog.value.value"
        :loading="batchBusy"
        @click="batch"
      >
        批量设置方案
      </Button>
    </div>

    <Alert
      v-if="requestNotice"
      :message="requestNotice"
      show-icon
      type="warning"
    />

    <!-- Limited View: Class Payment Status Table -->
    <template v-if="limited">
      <div class="bs-section-head">
        <h2 class="bs-section-title">班级缴费状态</h2>
      </div>
      <BillingReadState
        :failed="statuses.failed.value || classes.failed.value"
        @retry="
          statuses.refresh();
          classes.refresh();
        "
      />
      <div v-if="!statuses.failed.value" class="kmp-table bs-table-wrap">
        <Table
          class="billing-table"
          :columns="statusColumns"
          :data-source="statuses.value.value?.items ?? []"
          :loading="statuses.loading.value"
          :pagination="false"
          :row-key="(row) => `${row.id}-${row.subjectId ?? ''}`"
          :scroll="{ x: 580 }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <KmpStatusPill
              v-if="column.key === 'status'"
              :label="
                PAYMENT_STATES[record.status as keyof typeof PAYMENT_STATES]
              "
              size="sm"
              :tone="
                paymentStateTone(record.status as keyof typeof PAYMENT_STATES)
              "
            />
          </template>
        </Table>
      </div>
      <div
        v-if="statuses.value.value && !statuses.failed.value"
        class="bs-pagination"
      >
        <Pagination
          v-model:current="page"
          :page-size="statuses.value.value.size"
          :show-size-changer="false"
          :show-total="(total: number) => `共 ${total} 条`"
          :total="statuses.value.value.total"
        />
      </div>
    </template>

    <!-- Full Split View: Hairline Roster Panel + Hairline Profile Panel -->
    <div v-else class="billing-split billing-student-split">
      <section class="bs-panel bs-roster-panel">
        <div class="bs-panel__header">
          <h2 class="bs-panel__title">学生名单</h2>
          <span v-if="roster.value.value" class="bs-panel__count kmp-tabular">
            {{ roster.value.value.total }} 人
          </span>
        </div>
        <BillingReadState
          :failed="roster.failed.value || classes.failed.value"
          @retry="
            roster.refresh();
            classes.refresh();
          "
        />
        <Spin v-if="roster.loading.value" class="w-full py-6" />
        <Empty
          v-else-if="!roster.value.value?.items.length"
          description="没有匹配的学生"
        />
        <div v-else class="bs-roster-list">
          <button
            v-for="student in roster.value.value.items"
            :key="student.id"
            :aria-pressed="student.id === studentId"
            class="bs-roster-item kmp-focus-ring"
            :class="{ 'is-active': student.id === studentId }"
            type="button"
            @click="studentId = student.id"
          >
            <span class="bs-roster-item__name">{{ student.name }}</span>
            <span
              v-if="studentSecondary(student)"
              class="bs-roster-item__sub kmp-tabular"
            >
              {{ studentSecondary(student) }}
            </span>
          </button>
        </div>
        <div v-if="roster.value.value" class="bs-roster-footer">
          <Pagination
            v-model:current="page"
            :page-size="roster.value.value.size"
            :show-size-changer="false"
            simple
            :total="roster.value.value.total"
          />
        </div>
      </section>

      <section class="bs-panel bs-detail-panel">
        <BillingReadState
          :failed="profile.failed.value || catalog.failed.value"
          @retry="
            profile.refresh();
            catalog.refresh();
          "
        />
        <Spin v-if="profile.loading.value" class="w-full py-10" />
        <Empty
          v-else-if="!profile.value.value && !profile.failed.value"
          description="选择学生，查看收费方案和资金情况"
        />
        <template v-if="profile.value.value">
          <div class="bs-profile-head">
            <div class="bs-profile-id">
              <div class="bs-profile-title-row">
                <h2 class="bs-profile-name">
                  {{ studentLabel(profile.value.value.student) }}
                </h2>
                <KmpStatusPill
                  :label="profile.value.value.student.departed ? '离校' : '在读'"
                  :tone="
                    profile.value.value.student.departed ? 'neutral' : 'success'
                  "
                />
              </div>
              <div class="bs-profile-links">
                <Button size="small" type="link" @click="tab = 'funds'">
                  查看余额与记录
                </Button>
                <Button size="small" type="link" @click="openDeposits()">
                  全部预收款
                </Button>
              </div>
            </div>
            <Button
              v-if="
                showCharge && profile.value.value.clearance.status !== 'CLEARED'
              "
              type="primary"
              @click="openCharge()"
            >
              去收费
            </Button>
          </div>

          <KmpMetricStrip :items="profileMetrics" />

          <Tabs v-model:active-key="tab" class="bs-tabs">
            <Tabs.TabPane key="plans" tab="方案与覆盖">
              <div
                v-if="
                  can(BILLING_ACCESS.plan) &&
                  catalog.value.value &&
                  profile.value.value.clearance.status !== 'CLEARED'
                "
                class="bs-tab-toolbar"
              >
                <Button @click="edit()">新增收费方案</Button>
              </div>
              <Empty
                v-if="!profile.value.value.plans.length"
                description="尚未配置收费方案"
              />
              <div v-else class="bs-plan-list">
                <div
                  v-for="plan in profile.value.value.plans"
                  :key="plan.id"
                  class="bs-plan-item"
                >
                  <div class="bs-plan-item__head">
                    <div class="bs-plan-item__title-wrap">
                      <span class="bs-plan-item__title">
                        {{ plan.subjectName }} · {{ plan.rateName }}
                      </span>
                      <KmpStatusPill
                        v-if="plan.effectiveCents === '0'"
                        label="无需缴费"
                        size="sm"
                        tone="neutral"
                      />
                      <KmpStatusPill
                        v-else-if="!plan.active"
                        label="已结束"
                        size="sm"
                        tone="neutral"
                      />
                      <KmpStatusPill
                        v-else
                        label="生效中"
                        size="sm"
                        tone="success"
                      />
                    </div>
                    <Button
                      v-if="
                        can(BILLING_ACCESS.plan) &&
                        profile.value.value.clearance.status !== 'CLEARED'
                      "
                      size="small"
                      type="link"
                      @click="edit(plan)"
                    >
                      维护方案
                    </Button>
                  </div>

                  <div class="bs-plan-item__meta kmp-tabular">
                    <span>
                      实际价
                      <strong>{{ formatMoney(plan.effectiveCents) }}</strong> 元
                    </span>
                    <span class="bs-dot">·</span>
                    <span>
                      {{ plan.startDate }} 至 {{ plan.endDate ?? '未设截止' }}
                    </span>
                    <template v-if="plan.agreementCents != null">
                      <span class="bs-dot">·</span>
                      <span>
                        个人协议价 {{ formatMoney(plan.agreementCents) }} 元
                      </span>
                    </template>
                  </div>

                  <p
                    v-for="pause in plan.pauses"
                    :key="pause.startDate"
                    class="bs-plan-item__sub kmp-tabular"
                  >
                    暂停 {{ pause.startDate }} 至 {{ pause.endDate }}
                  </p>

                  <div
                    v-for="item in profile.value.value.coverage?.filter(
                      (line) =>
                        line.subjectId === plan.subjectId && line.startDate,
                    )"
                    :key="item.id"
                    class="bs-plan-item__row kmp-tabular"
                  >
                    <span class="bs-plan-item__coverage">
                      已缴 {{ item.startDate }} 至 {{ item.endDate }}
                    </span>
                    <Button
                      v-if="showRecords"
                      size="small"
                      type="link"
                      @click="openRecords(item.recordId)"
                    >
                      查看原单
                    </Button>
                  </div>

                  <div
                    v-for="gap in profile.value.value.gaps.filter(
                      (item) => item.subjectId === plan.subjectId,
                    )"
                    :key="gap.startDate"
                    class="bs-plan-item__row kmp-tabular"
                  >
                    <div class="bs-gap-inline">
                      <KmpStatusPill
                        :label="GAP_STATES[gap.status]"
                        size="sm"
                        :tone="gapTone(gap.status)"
                      />
                      <span>{{ gap.startDate }} 至 {{ gap.endDate }}</span>
                    </div>
                    <Button
                      v-if="showCharge"
                      size="small"
                      type="link"
                      @click="openCharge(gap)"
                    >
                      补缴
                    </Button>
                  </div>
                </div>
              </div>
            </Tabs.TabPane>

            <Tabs.TabPane key="funds" tab="资金与记录">
              <div class="bs-funds-sections">
                <section class="bs-sub-section">
                  <h3 class="bs-sub-title">项目余额</h3>
                  <p
                    v-if="!profile.value.value.balances.length"
                    class="bs-empty-note"
                  >
                    暂无项目余额
                  </p>
                  <div v-else class="bs-list">
                    <div
                      v-for="balance in profile.value.value.balances"
                      :key="balance.subjectId"
                      class="bs-list-row"
                    >
                      <span class="bs-row-label">
                        {{
                          catalog.value.value?.subjects.find(
                            (item) => item.id === balance.subjectId,
                          )?.name ?? '项目余额'
                        }}
                      </span>
                      <div class="bs-row-right">
                        <span class="bs-amount kmp-tabular">
                          {{ formatMoney(balance.amountCents) }} 元
                        </span>
                        <Button
                          v-if="
                            can(BILLING_ACCESS.refund) &&
                            BigInt(balance.amountCents) > 0n
                          "
                          size="small"
                          @click="refund = balance"
                        >
                          退还余额
                        </Button>
                      </div>
                    </div>
                  </div>
                </section>

                <section class="bs-sub-section">
                  <div class="bs-sub-head">
                    <h3 class="bs-sub-title">预收原笔</h3>
                    <Button size="small" type="link" @click="openDeposits()">
                      全部预收款
                    </Button>
                  </div>
                  <p
                    v-if="!profile.value.value.deposits.length"
                    class="bs-empty-note"
                  >
                    暂无预收款
                  </p>
                  <div v-else class="bs-list">
                    <div
                      v-for="deposit in profile.value.value.deposits"
                      :key="deposit.id"
                      class="bs-list-row bs-list-row--top"
                    >
                      <div class="bs-deposit-info">
                        <p class="bs-row-label">
                          {{ billingSourceLabel(deposit) }} ·
                          <span class="kmp-tabular">{{
                            deposit.receivedDate
                          }}</span>
                          · {{ deposit.reason }}
                        </p>
                        <p class="bs-row-meta kmp-tabular">
                          待处理 {{ formatMoney(deposit.remainingCents) }} ·
                          其中待批 {{ formatMoney(deposit.pendingCents) }} ·
                          <strong>
                            可用 {{ formatMoney(deposit.availableCents) }}
                          </strong>
                        </p>
                        <p class="bs-row-sub kmp-tabular">
                          原额 {{ formatMoney(deposit.amountCents) }} · 已转用
                          {{ formatMoney(deposit.appliedCents) }} · 已退
                          {{ formatMoney(deposit.refundedCents) }} · 已留存
                          {{ formatMoney(deposit.retainedCents) }}
                        </p>
                      </div>
                      <Button
                        size="small"
                        type="link"
                        @click="openDeposits(deposit.id)"
                      >
                        查看预收原笔
                      </Button>
                    </div>
                  </div>
                </section>

                <section class="bs-sub-section">
                  <div class="bs-sub-head">
                    <h3 class="bs-sub-title">收费记录</h3>
                    <Button
                      v-if="showRecords"
                      size="small"
                      type="link"
                      @click="openRecords()"
                    >
                      全部收费记录
                    </Button>
                  </div>
                  <p v-if="!showRecords" class="bs-empty-note">
                    当前账号无收费流水查看权限。
                  </p>
                  <template v-else>
                    <p
                      v-if="!profile.value.value.records.length"
                      class="bs-empty-note"
                    >
                      暂无收费记录
                    </p>
                    <div v-else class="bs-list">
                      <div
                        v-for="record in profile.value.value.records"
                        :key="record.id"
                        class="bs-list-row"
                      >
                        <div class="bs-record-meta kmp-tabular">
                          <span class="bs-mono">{{ record.number }}</span>
                          <span class="bs-row-sub">{{
                            record.businessDate
                          }}</span>
                        </div>
                        <div class="bs-row-right">
                          <span class="bs-amount kmp-tabular">
                            {{ formatMoney(record.amountCents) }} 元
                          </span>
                          <span class="bs-row-sub kmp-tabular">
                            实退 {{ formatMoney(record.refundedCents) }} 元
                          </span>
                          <Button
                            size="small"
                            type="link"
                            @click="openRecords(record.id)"
                          >
                            查看记录
                          </Button>
                        </div>
                      </div>
                    </div>
                  </template>
                </section>
              </div>
            </Tabs.TabPane>

            <Tabs.TabPane key="clearance" tab="离校待办">
              <Alert
                v-if="profile.value.value.clearance.status === 'ACTIVE'"
                message="学生在读，暂无离校清算待办。"
                show-icon
                type="info"
              />
              <Alert
                v-else-if="profile.value.value.clearance.status === 'CLEARED'"
                message="离校清算已完成。"
                show-icon
                type="success"
              />
              <template v-else>
                <div class="bs-list">
                  <div
                    v-for="(item, index) in profile.value.value.clearance
                      .blockers"
                    :key="index"
                    class="bs-list-row"
                  >
                    <span class="bs-row-label kmp-tabular">
                      {{ blockerTitles[item.type] ?? item.type }}
                      <strong v-if="item.amountCents">
                        {{ formatMoney(item.amountCents) }} 元
                      </strong>
                    </span>
                    <Button
                      v-if="item.type.includes('BALANCE')"
                      size="small"
                      type="link"
                      @click="tab = 'funds'"
                    >
                      查看余额
                    </Button>
                    <Button
                      v-else-if="item.type.includes('DEPOSIT')"
                      size="small"
                      type="link"
                      @click="openDeposits(item.id ?? undefined)"
                    >
                      处理预收
                    </Button>
                    <Button
                      v-else-if="item.type.includes('MONTH')"
                      size="small"
                      type="link"
                      @click="
                        router.push({
                          name: 'BillingMonthly',
                          query: { campus: campus.id, student: studentId },
                        })
                      "
                    >
                      核对月度费用
                    </Button>
                    <Button
                      v-else-if="showRecords"
                      size="small"
                      type="link"
                      @click="openRecords()"
                    >
                      查看收费记录
                    </Button>
                  </div>
                </div>
                <Space
                  v-if="can(BILLING_ACCESS.clearance)"
                  class="mt-3"
                  wrap
                >
                  <Button
                    :disabled="profile.value.value.clearance.blockers.length > 0"
                    type="primary"
                    @click="completeClearance"
                  >
                    确认清算完成
                  </Button>
                </Space>
              </template>
            </Tabs.TabPane>
          </Tabs>
        </template>
      </section>
    </div>

    <Drawer
      v-if="route.name === 'BillingStudents'"
      :open="planStudents.length > 0"
      :title="editing ? '维护收费方案' : '设置收费方案'"
      width="min(720px, 100vw)"
      @close="planStudents = []"
    >
      <PlanEditor
        v-if="planStudents.length && catalog.value.value"
        :campus="campus"
        :catalog="catalog.value.value"
        :plan="editing"
        :students="planStudents"
        @request-error="onError"
        @saved="
          planStudents = [];
          profile.refresh();
          message.success('收费方案已保存');
        "
      />
    </Drawer>

    <Drawer
      v-if="route.name === 'BillingStudents'"
      :open="Boolean(refund)"
      title="退还项目余额"
      width="min(720px, 100vw)"
      @close="refund = undefined"
    >
      <DispositionForm
        v-if="refund"
        :campus="campus"
        :remaining-cents="refund.amountCents"
        source="BALANCE"
        :source-id="studentId ?? ''"
        source-label="项目余额"
        :subject-id="refund.subjectId"
        @cancel="refund = undefined"
        @request-error="onError"
        @success="
          refund = undefined;
          profile.refresh();
        "
      />
    </Drawer>

    <BillingConfirm :command="command" />
  </div>
</template>

<style scoped>
.bs-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bs-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.bs-filter-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bs-filter-keyword {
  width: 196px;
}

.bs-filter-select {
  width: 144px;
}

.bs-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.bs-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bs-table-wrap {
  min-width: 0;
}

.bs-pagination {
  display: flex;
  justify-content: flex-end;
}

/* Hairline Split Panels */
.bs-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
  min-width: 0;
}

.bs-roster-panel {
  padding: 12px;
}

.bs-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
}

.bs-panel__title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bs-panel__count {
  font-size: 12px;
  color: var(--kmp-text-muted);
}

.bs-roster-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 62vh;
  overflow-y: auto;
}

.bs-roster-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-left: 2px solid transparent;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 120ms ease,
    border-color 120ms ease;
}

.bs-roster-item:hover {
  background: var(--kmp-bg-hover);
}

.bs-roster-item.is-active {
  background: var(--kmp-bg-active-row);
  border-left-color: var(--kmp-primary);
}

.bs-roster-item__name {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.bs-roster-item.is-active .bs-roster-item__name {
  color: var(--kmp-primary-text);
  font-weight: 600;
}

.bs-roster-item__sub {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.bs-roster-footer {
  display: flex;
  justify-content: center;
  padding-top: 8px;
  border-top: 1px solid var(--kmp-border-subtle);
}

/* Profile Header */
.bs-profile-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.bs-profile-id {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bs-profile-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bs-profile-name {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bs-profile-links {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: -8px;
}

.bs-tab-toolbar {
  margin-bottom: 12px;
}

/* Hairline Plan Items (replaces nested Card) */
.bs-plan-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bs-plan-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
}

.bs-plan-item__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bs-plan-item__title-wrap {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bs-plan-item__title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bs-plan-item__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bs-plan-item__meta strong {
  color: var(--kmp-text-primary);
  font-weight: 600;
}

.bs-dot {
  color: var(--kmp-text-muted);
}

.bs-plan-item__sub {
  margin: 0;
  font-size: 12px;
  color: var(--kmp-text-muted);
}

.bs-plan-item__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--kmp-border-subtle);
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bs-gap-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

/* Funds & Records Hairline Lists */
.bs-funds-sections {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.bs-sub-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bs-sub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bs-sub-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bs-empty-note {
  margin: 0;
  font-size: 12.5px;
  color: var(--kmp-text-muted);
}

.bs-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
}

.bs-list-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.bs-list-row--top {
  align-items: flex-start;
}

.bs-list-row:last-child {
  border-bottom: none;
}

.bs-row-label {
  margin: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.bs-row-meta {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

.bs-row-sub {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--kmp-text-muted);
}

.bs-deposit-info {
  min-width: 0;
  flex: 1;
  word-break: break-word;
}

.bs-record-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}

.bs-mono {
  font-family: var(--kmp-font-mono);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.bs-row-right {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.bs-amount {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--kmp-text-primary);
  text-align: right;
}

@media (max-width: 768px) {
  .bs-filter-keyword,
  .bs-filter-select {
    flex: 1 1 140px;
    width: auto;
  }
}
</style>
