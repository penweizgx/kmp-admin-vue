<script setup lang="ts">
import type {
  ClassReportDetail,
  ClassReportStatus,
  ClassReportSummaryItem,
} from '#/api/attendance-types';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Descriptions,
  DescriptionsItem,
  Drawer,
  Empty,
  Input,
  message,
  Spin,
  Table,
  Tag,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  generateClassReportApi,
  getClassReportApi,
  listClassReportsApi,
} from '#/api/attendance';
import { pickApiResponse } from '#/api/types';
import { $t } from '#/locales';

import ClassReportPrintPreviewModal from './ClassReportPrintPreviewModal.vue';
import { canPrintClassReport } from './report-print-model';

const props = defineProps<{
  campusId: string;
  clazzId: string;
  month: string;
  open: boolean;
}>();
const emit = defineEmits<{
  updated: [status: ClassReportStatus];
  'update:open': [value: boolean];
}>();

const viewMode = ref<'detail' | 'search'>('detail');
const targetClazzId = ref('');
const targetMonth = ref('');
const loading = ref(false);
const generating = ref(false);
const report = ref<ClassReportDetail | null>(null);
const printOpen = ref(false);
const errorMissing = ref<string[]>([]);

// 查找报表筛选状态（返回详情/关闭抽屉不干扰主月表）
const searchGrade = ref('');
const searchTermId = ref('');
const searchMonth = ref('');
const searchLoading = ref(false);
const searchItems = ref<ClassReportSummaryItem[]>([]);

const STATUS_COLOR: Record<ClassReportStatus, string> = {
  GENERATED: 'success',
  PENDING_GENERATION: 'default',
  STALE: 'warning',
};

const canGenerate = computed(() =>
  Boolean(
    report.value?.actions.some((a) => a.action === 'GENERATE' && a.allowed),
  ),
);
const printable = computed(() => canPrintClassReport(report.value));

const studentColumns = [
  {
    dataIndex: 'studentName',
    key: 'name',
    title: $t('attendance.report.colStudent'),
  },
  {
    dataIndex: 'archiveVersion',
    key: 'ver',
    title: $t('attendance.report.colArchiveVer'),
    width: 90,
  },
  {
    dataIndex: 'requiredDays',
    key: 'req',
    title: $t('attendance.report.colRequired'),
    width: 80,
  },
  {
    dataIndex: 'presentDays',
    key: 'pres',
    title: $t('attendance.report.colPresent'),
    width: 80,
  },
  {
    dataIndex: 'leaveDays',
    key: 'leave',
    title: $t('attendance.report.colLeave'),
    width: 80,
  },
  {
    dataIndex: 'attendanceRate',
    key: 'rate',
    title: $t('attendance.report.colRate'),
    width: 100,
  },
];

const searchColumns = [
  {
    dataIndex: 'clazzDisplayName',
    key: 'clazz',
    title: $t('attendance.report.colClazz'),
  },
  {
    dataIndex: 'month',
    key: 'month',
    title: $t('attendance.report.colMonth'),
    width: 96,
  },
  {
    dataIndex: 'gradeLevel',
    key: 'grade',
    title: $t('attendance.report.colGrade'),
    width: 90,
  },
  {
    dataIndex: 'termName',
    key: 'term',
    title: $t('attendance.report.colTerm'),
    width: 130,
  },
  {
    dataIndex: 'status',
    key: 'status',
    title: $t('attendance.report.colStatus'),
    width: 96,
  },
  { key: 'action', title: $t('attendance.report.colAction'), width: 80 },
];

async function loadDetail() {
  if (
    !props.open ||
    !props.campusId ||
    !targetClazzId.value ||
    !targetMonth.value
  )
    return;
  loading.value = true;
  errorMissing.value = [];
  try {
    const res = await getClassReportApi(
      targetClazzId.value,
      targetMonth.value,
      props.campusId,
    );
    report.value = res;
    if (
      targetClazzId.value === props.clazzId &&
      targetMonth.value === props.month
    ) {
      emit('updated', res.status);
    }
  } finally {
    loading.value = false;
  }
}

async function runSearch() {
  if (!props.campusId) return;
  searchLoading.value = true;
  try {
    const res = await listClassReportsApi({
      campusId: props.campusId,
      gradeLevel: searchGrade.value.trim() || undefined,
      month: searchMonth.value || undefined,
      page: 1,
      size: 50,
      termId: searchTermId.value.trim() || undefined,
    });
    searchItems.value = res.items;
  } finally {
    searchLoading.value = false;
  }
}

function openSearchResult(item: ClassReportSummaryItem) {
  targetClazzId.value = item.clazzId;
  targetMonth.value = item.month;
  viewMode.value = 'detail';
  void loadDetail();
}

async function generate() {
  if (!report.value) return;
  generating.value = true;
  errorMissing.value = [];
  try {
    const res = await generateClassReportApi(
      targetClazzId.value,
      targetMonth.value,
      {
        campusId: props.campusId,
        commandId: crypto.randomUUID(),
        expectedReportVersion: report.value.reportVersion ?? '0',
      },
    );
    report.value = res;
    message.success(
      $t('attendance.report.generateSuccess', { v: res.reportVersion }),
    );
    if (
      targetClazzId.value === props.clazzId &&
      targetMonth.value === props.month
    ) {
      emit('updated', res.status);
    }
  } catch (error) {
    const body = pickApiResponse(error);
    if (
      body?.code === 60_007 &&
      body.data &&
      typeof body.data === 'object' &&
      'missingStudents' in body.data
    ) {
      const list =
        (
          body.data as {
            missingStudents?: { studentId: string; studentName?: string }[];
          }
        ).missingStudents ?? [];
      errorMissing.value = list.map((s) => s.studentName || s.studentId);
    }
  } finally {
    generating.value = false;
  }
}

watch(
  () => [props.open, props.clazzId, props.month],
  ([isOpen]) => {
    if (isOpen) {
      targetClazzId.value = props.clazzId;
      targetMonth.value = props.month;
      viewMode.value = 'detail';
      void loadDetail();
    }
  },
);
</script>

<template>
  <Drawer
    :open="open"
    :title="
      viewMode === 'search'
        ? $t('attendance.report.searchTitle')
        : $t('attendance.report.drawerTitle')
    "
    width="820px"
    @close="emit('update:open', false)"
  >
    <div v-if="viewMode === 'detail'" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Tag v-if="report" :color="STATUS_COLOR[report.status]">
            {{ $t(`attendance.report.status.${report.status}`) }}
          </Tag>
          <span
            v-if="report?.reportVersion"
            class="text-xs text-muted-foreground tabular-nums"
          >
            V{{ report.reportVersion }}
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            @click="
              viewMode = 'search';
              runSearch();
            "
          >
            {{ $t('attendance.report.findReports') }}
          </Button>
          <Button :disabled="!printable" @click="printOpen = true">
            {{ $t('attendance.report.openPrint') }}
          </Button>
          <Button
            :disabled="!canGenerate"
            :loading="generating"
            type="primary"
            @click="generate"
          >
            {{
              report?.status === 'PENDING_GENERATION'
                ? $t('attendance.report.generate')
                : $t('attendance.report.regenerate')
            }}
          </Button>
        </div>
      </div>

      <Alert
        v-if="report?.status === 'STALE'"
        :title="$t('attendance.report.staleNotice')"
        show-icon
        type="warning"
      />
      <Alert
        v-if="errorMissing.length > 0"
        :description="errorMissing.join('、')"
        :title="$t('attendance.report.missingArchives')"
        show-icon
        type="error"
      />

      <Spin :spinning="loading">
        <template v-if="report">
          <Descriptions :column="2" bordered size="small">
            <DescriptionsItem :label="$t('attendance.report.colClazz')">
              {{ report.clazzDisplayName }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.report.colMonth')">
              {{ report.month }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.report.colGrade')">
              {{ report.gradeLevel || '—' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.report.colTerm')">
              {{ report.termName || '—' }}
            </DescriptionsItem>
            <DescriptionsItem
              v-if="report.generatedAt"
              :label="$t('attendance.report.generatedAt')"
            >
              {{ report.generatedAt.slice(0, 16).replace('T', ' ') }}
            </DescriptionsItem>
            <DescriptionsItem
              v-if="report.generatedByName"
              :label="$t('attendance.report.generatedBy')"
            >
              {{ report.generatedByName }}
            </DescriptionsItem>
          </Descriptions>

          <Empty
            v-if="!report.payload"
            :description="$t('attendance.report.pendingEmpty')"
            class="mt-6"
          />
          <template v-else>
            <div
              class="mt-4 grid grid-cols-4 gap-3 rounded-md border bg-muted p-3 text-center text-sm"
            >
              <div>
                <div class="text-xs text-muted-foreground">
                  {{ $t('attendance.report.colRequired') }}
                </div>
                <div class="text-base font-semibold tabular-nums">
                  {{ report.payload.totals.requiredDays }}
                </div>
              </div>
              <div>
                <div class="text-xs text-muted-foreground">
                  {{ $t('attendance.report.colPresent') }}
                </div>
                <div
                  class="text-base font-semibold tabular-nums text-emerald-700"
                >
                  {{ report.payload.totals.presentDays }}
                </div>
              </div>
              <div>
                <div class="text-xs text-muted-foreground">
                  {{ $t('attendance.report.colLeave') }}
                </div>
                <div
                  class="text-base font-semibold tabular-nums text-amber-700"
                >
                  {{ report.payload.totals.leaveDays }}
                </div>
              </div>
              <div>
                <div class="text-xs text-muted-foreground">
                  {{ $t('attendance.report.colRate') }}
                </div>
                <div class="text-base font-semibold tabular-nums">
                  {{
                    report.payload.attendanceRate === null
                      ? $t('attendance.studentMonth.unavailable')
                      : `${report.payload.attendanceRate}%`
                  }}
                </div>
              </div>
            </div>

            <Table
              :columns="studentColumns"
              :data-source="report.payload.students"
              :pagination="false"
              class="mt-4"
              row-key="studentId"
              size="small"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'ver'">
                  V{{ record.archiveVersion }}
                </template>
                <template v-else-if="column.key === 'rate'">
                  {{
                    record.attendanceRate === null
                      ? $t('attendance.studentMonth.unavailable')
                      : `${record.attendanceRate}%`
                  }}
                </template>
              </template>
            </Table>
          </template>
        </template>
      </Spin>
    </div>

    <div v-else class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <Button
          @click="
            viewMode = 'detail';
            loadDetail();
          "
        >
          {{ $t('attendance.report.backToDetail') }}
        </Button>
        <DatePicker
          :placeholder="$t('attendance.report.filterMonth')"
          :value="searchMonth ? dayjs(`${searchMonth}-01`) : undefined"
          format="YYYY-MM"
          picker="month"
          @change="
            (_v: unknown, str: string | string[]) => {
              searchMonth = typeof str === 'string' ? str : '';
            }
          "
        />
        <Input
          v-model:value="searchGrade"
          :placeholder="$t('attendance.report.filterGrade')"
          allow-clear
          class="w-[130px]"
        />
        <Input
          v-model:value="searchTermId"
          :placeholder="$t('attendance.report.filterTerm')"
          allow-clear
          class="w-[150px]"
        />
        <Button :loading="searchLoading" type="primary" @click="runSearch">
          {{ $t('attendance.report.search') }}
        </Button>
      </div>

      <Spin :spinning="searchLoading">
        <Empty
          v-if="!searchLoading && searchItems.length === 0"
          :description="$t('attendance.report.searchEmpty')"
        />
        <Table
          v-else
          :columns="searchColumns"
          :data-source="searchItems"
          :pagination="false"
          row-key="(r: ClassReportSummaryItem) => `${r.clazzId}:${r.month}`"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'grade'">
              {{ record.gradeLevel || '—' }}
            </template>
            <template v-else-if="column.key === 'term'">
              {{ record.termName || '—' }}
            </template>
            <template v-else-if="column.key === 'status'">
              <Tag :color="STATUS_COLOR[record.status as ClassReportStatus]">
                {{ $t(`attendance.report.status.${record.status}`) }}
              </Tag>
            </template>
            <template v-else-if="column.key === 'action'">
              <Button
                size="small"
                type="link"
                @click="openSearchResult(record as ClassReportSummaryItem)"
              >
                {{ $t('attendance.report.open') }}
              </Button>
            </template>
          </template>
        </Table>
      </Spin>
    </div>

    <ClassReportPrintPreviewModal v-model:open="printOpen" :report="report" />
  </Drawer>
</template>
