<script setup lang="ts">
import type {
  BillingCampus,
  BillingDue,
  BillingGap,
  BillingStudent,
} from '#/api/billing-types';
import type { KmpMetricItem, KmpStatusTone } from '#/ui2/components';

import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Button,
  Empty,
  Input,
  Pagination,
  Select,
  Table,
  Tooltip,
} from 'antdv-next';

import { billingApi } from '#/api/billing';
import { BILLING_ACCESS } from '#/features/billing/access';
import { GAP_STATES, studentLabel } from '#/features/billing/forms';
import { useBillingRead } from '#/features/billing/useBillingRead';
import { KmpMetricStrip, KmpStatusPill } from '#/ui2/components';

import BillingReadState from './BillingReadState.vue';
import ChargeEditor from './ChargeEditor.vue';

const { campus } = defineProps<{ campus: BillingCampus }>();
const emit = defineEmits<{ requestError: [error: unknown] }>();
const route = useRoute();
const router = useRouter();
const api = billingApi(campus.id);
const onError = (error: unknown) => emit('requestError', error);
const canCharge = campus.permissions.includes(BILLING_ACCESS.charge);
const keyword = ref('');
const clazzId = ref<string>();
const subjectId = ref<string>();
const status = ref<BillingGap['status']>();
const filters = ref<{
  keyword?: string;
  clazzId?: string;
  subjectId?: string;
  status?: BillingGap['status'];
}>({});
const page = ref(1);
const studentId = ref<string>();
const gap = ref<BillingGap>();
const lookUpStudents = ref(false);
const deepValue = (key: string) => {
  const value = route.query[key];
  return typeof value === 'string' ? value : undefined;
};
const selection = computed(() =>
  route.name === 'BillingCharge' && route.query.campus === campus.id
    ? route.fullPath
    : undefined,
);
watch(
  selection,
  () => {
    if (!selection.value) return;
    studentId.value = deepValue('student');
    gap.value = undefined;
    clazzId.value = deepValue('clazz') ?? clazzId.value;
    subjectId.value = deepValue('subject') ?? subjectId.value;
  },
  { immediate: true },
);

const classes = useBillingRead(() => campus.id, api.classes, onError);
const catalog = useBillingRead(() => campus.id, api.catalog, onError);
const dues = useBillingRead(
  () =>
    !studentId.value && !lookUpStudents.value
      ? { ...filters.value, page: page.value - 1 }
      : undefined,
  api.dues,
  onError,
);
const students = useBillingRead(
  () =>
    !studentId.value && lookUpStudents.value
      ? {
          keyword: filters.value.keyword,
          clazzId: filters.value.clazzId,
          page: page.value - 1,
        }
      : undefined,
  api.students,
  onError,
);
const visibleDues = computed(() => dues.value.value?.items ?? []);
const classOptions = computed(() =>
  (classes.value.value ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
);
const subjectOptions = computed(() =>
  (catalog.value.value?.subjects ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
);
const statusOptions = computed(() =>
  Object.entries(GAP_STATES).map(([value, label]) => ({
    value,
    label:
      dues.value.value?.summary?.[value as BillingGap['status']] === undefined
        ? label
        : `${label}（${dues.value.value.summary[value as BillingGap['status']] ?? 0}）`,
  })),
);

function gapTone(state: BillingGap['status']): KmpStatusTone {
  if (state === 'NEVER_PAID' || state === 'GAP') return 'danger';
  if (state === 'DUE') return 'warning';
  return 'info';
}

const dueMetricItems = computed<KmpMetricItem[]>(() => {
  const summary = dues.value.value?.summary;
  if (!summary) return [];
  const entries: {
    key: BillingGap['status'];
    label: string;
    tone: KmpMetricItem['tone'];
  }[] = [
    { key: 'NEVER_PAID', label: GAP_STATES.NEVER_PAID, tone: 'danger' },
    { key: 'GAP', label: GAP_STATES.GAP, tone: 'danger' },
    { key: 'DUE', label: GAP_STATES.DUE, tone: 'warning' },
    { key: 'SOON', label: GAP_STATES.SOON, tone: 'info' },
  ];
  return entries.map(({ key, label, tone }) => {
    const count = summary[key] ?? 0;
    return {
      key,
      label,
      tone: count > 0 ? tone : 'default',
      value: `${count} 项`,
    };
  });
});

function studentSecondary(student: BillingStudent) {
  return student.clazzName || '';
}

const columns = [
  { key: 'student', title: '学生 / 班级', width: 220 },
  { key: 'subject', title: '项目', width: 150, ellipsis: true },
  { key: 'paidThrough', title: '已缴至', width: 120 },
  { key: 'gap', title: '缺口 / 提醒', width: 280 },
  {
    key: 'actions',
    title: '操作',
    align: 'right' as const,
    fixed: 'right' as const,
    width: 96,
  },
];

function search() {
  page.value = 1;
  lookUpStudents.value =
    Boolean(keyword.value.trim()) && !status.value && !subjectId.value;
  filters.value = {
    keyword: keyword.value.trim() || undefined,
    clazzId: clazzId.value,
    subjectId: subjectId.value,
    status: status.value,
  };
}
function reset() {
  keyword.value = '';
  clazzId.value = undefined;
  subjectId.value = undefined;
  status.value = undefined;
  search();
}
function chooseStudent(student: BillingStudent, due?: BillingDue) {
  gap.value = due?.gap;
  studentId.value = student.id;
}
function changeStudent() {
  const linkedStudent = deepValue('student');
  studentId.value = undefined;
  gap.value = undefined;
  if (linkedStudent)
    void router.replace({
      name: 'BillingCharge',
      query: { campus: campus.id },
    });
}
</script>

<template>
  <div class="bc-page">
    <!-- Compact Single-Row Filter Bar -->
    <div class="bc-filter-bar">
      <div class="bc-filter-fields">
        <Input
          v-model:value="keyword"
          allow-clear
          aria-label="姓名或学籍号"
          class="bc-filter-keyword"
          placeholder="姓名或学籍号"
          @press-enter="search"
        />
        <Select
          v-model:value="clazzId"
          allow-clear
          aria-label="班级"
          class="bc-filter-select"
          :options="classOptions"
          placeholder="全部班级"
        />
        <Select
          v-model:value="subjectId"
          allow-clear
          aria-label="项目"
          class="bc-filter-select"
          :options="subjectOptions"
          placeholder="全部项目"
        />
        <Select
          v-model:value="status"
          allow-clear
          aria-label="待收状态"
          class="bc-filter-status"
          :options="statusOptions"
          placeholder="全部状态"
        />
        <div class="bc-filter-actions">
          <Button :disabled="Boolean(studentId)" type="primary" @click="search">
            查询
          </Button>
          <Button :disabled="Boolean(studentId)" @click="reset">重置</Button>
        </div>
      </div>
      <Button
        v-if="canCharge"
        @click="
          router.push({
            name: 'BillingBatch',
            query: { campus: campus.id, clazz: clazzId, subject: subjectId },
          })
        "
      >
        批量收费
      </Button>
    </div>

    <ChargeEditor
      v-if="studentId"
      :key="studentId"
      :campus="campus"
      :student-id="studentId"
      :gap="gap"
      :linked-deposit="deepValue('deposit')"
      :linked-rate="deepValue('rate')"
      :linked-subject="deepValue('subject')"
      :linked-from="deepValue('from')"
      :linked-to="deepValue('to')"
      :review-month="deepValue('month')"
      :catalog="catalog.value.value"
      @catalog-changed="catalog.refresh"
      @change-student="changeStudent"
      @request-error="onError"
    />

    <!-- Student Lookup Results Panel -->
    <section v-else-if="lookUpStudents" class="bc-panel">
      <div class="bc-panel__header">
        <h2 class="bc-panel__title">学生搜索结果</h2>
      </div>
      <BillingReadState
        :failed="students.failed.value"
        @retry="students.refresh"
      />
      <div v-if="students.value.value?.items.length" class="bc-student-list">
        <div
          v-for="student in students.value.value.items"
          :key="student.id"
          class="bc-student-row"
        >
          <div class="bc-cell-stack">
            <span class="bc-cell-primary">{{ student.name }}</span>
            <span v-if="studentSecondary(student)" class="bc-cell-sub kmp-tabular">
              {{ studentSecondary(student) }}
            </span>
          </div>
          <Button
            v-if="canCharge"
            size="small"
            type="primary"
            @click="chooseStudent(student)"
          >
            办理
          </Button>
          <Button
            v-else
            size="small"
            type="link"
            @click="
              router.push({
                name: 'BillingStudents',
                query: { campus: campus.id, student: student.id },
              })
            "
          >
            查看档案
          </Button>
        </div>
      </div>
      <Empty
        v-else-if="!students.loading.value && !students.failed.value"
        description="未匹配到学生。办理收费需先有学生档案。"
      />
      <div v-if="students.value.value" class="bc-pagination">
        <Pagination
          v-model:current="page"
          :page-size="students.value.value.size"
          :show-size-changer="false"
          :show-total="(total: number) => `共 ${total} 条`"
          :total="students.value.value.total"
        />
      </div>
    </section>

    <!-- Pending Dues Table -->
    <template v-else>
      <BillingReadState
        :failed="
          dues.failed.value || catalog.failed.value || classes.failed.value
        "
        @retry="
          dues.refresh();
          catalog.refresh();
          classes.refresh();
        "
      />

      <KmpMetricStrip
        v-if="dueMetricItems.length && !dues.failed.value"
        :items="dueMetricItems"
      />

      <div v-if="!dues.failed.value" class="kmp-table bc-table-wrap">
        <Table
          class="billing-table"
          :columns="columns"
          :data-source="visibleDues"
          :loading="dues.loading.value"
          :pagination="false"
          :row-key="
            (row: BillingDue) =>
              [row.student.id, row.gap.subjectId, row.gap.startDate].join('-')
          "
          :scroll="{ x: 790 }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'student'">
              <Tooltip :title="studentLabel(record.student)">
                <div class="bc-cell-stack">
                  <span class="bc-cell-primary">{{ record.student.name }}</span>
                  <span
                    v-if="studentSecondary(record.student)"
                    class="bc-cell-sub kmp-tabular"
                  >
                    {{ studentSecondary(record.student) }}
                  </span>
                </div>
              </Tooltip>
            </template>
            <span v-else-if="column.key === 'subject'" class="bc-cell-primary">
              {{ record.gap.subjectName }}
            </span>
            <span
              v-else-if="column.key === 'paidThrough'"
              class="bc-cell-secondary kmp-tabular"
            >
              {{ record.gap.paidThrough ?? '—' }}
            </span>
            <div v-else-if="column.key === 'gap'" class="bc-gap-cell">
              <KmpStatusPill
                :label="GAP_STATES[(record.gap as BillingGap).status]"
                size="sm"
                :tone="gapTone((record.gap as BillingGap).status)"
              />
              <span class="bc-cell-secondary kmp-tabular">
                {{ record.gap.startDate }} 至 {{ record.gap.endDate }}
              </span>
            </div>
            <template v-else-if="column.key === 'actions'">
              <Button
                v-if="canCharge"
                size="small"
                type="link"
                @click="chooseStudent(record.student, record as BillingDue)"
              >
                办理
              </Button>
              <Button
                v-else
                size="small"
                type="link"
                @click="
                  router.push({
                    name: 'BillingStudents',
                    query: { campus: campus.id, student: record.student.id },
                  })
                "
              >
                查看档案
              </Button>
            </template>
          </template>
          <template #emptyText>
            暂无待收费项目，可按姓名或学籍号查询学生。
          </template>
        </Table>
      </div>

      <div v-if="dues.value.value && !dues.failed.value" class="bc-pagination">
        <Pagination
          v-model:current="page"
          :page-size="dues.value.value.size"
          :show-size-changer="false"
          :show-total="(total: number) => `共 ${total} 条`"
          :total="dues.value.value.total"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.bc-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bc-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.bc-filter-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bc-filter-keyword {
  width: 196px;
}

.bc-filter-select {
  width: 140px;
}

.bc-filter-status {
  width: 156px;
}

.bc-filter-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.bc-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.bc-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bc-panel__title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.bc-student-list {
  display: flex;
  flex-direction: column;
}

.bc-student-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.bc-student-row:last-child {
  border-bottom: none;
}

.bc-table-wrap {
  min-width: 0;
}

.bc-cell-stack {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  line-height: 1.3;
}

.bc-cell-primary {
  font-size: 13px;
  font-weight: 500;
  color: var(--kmp-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bc-cell-secondary {
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
  white-space: nowrap;
}

.bc-cell-sub {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bc-gap-cell {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.bc-pagination {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 768px) {
  .bc-filter-keyword,
  .bc-filter-select,
  .bc-filter-status {
    flex: 1 1 140px;
    width: auto;
  }
}
</style>
