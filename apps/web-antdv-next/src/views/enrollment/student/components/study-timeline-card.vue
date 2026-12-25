<script lang="ts" setup>
import type {
  StudyTimelineBoard,
  StudyTimelineTermGroup,
  StudyTimelineYearGroup,
} from '../page-logic';

import type {
  EnrollmentErrorKind,
  MembershipType,
  StudentStudyTimelineItem,
  StudentStudyTimelineView,
} from '#/api/enrollment-utils';

import { computed, onMounted, ref, watch } from 'vue';

import { DictTag } from '#/components/dict';

import {
  Alert,
  Button,
  Card,
  Empty,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
} from 'antdv-next';

import { getStudentStudyTimelineApi } from '#/api/enrollment';
import { describeEnrollmentError } from '#/api/enrollment-utils';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import {
  groupStudyTimeline,
  studyTimelineDisplayName,
  studyTimelineGradeText,
  studyTimelineRowKey,
  studyTimelineTermRange,
  studyTimelineWarningText,
} from '../page-logic';

/**
 * 就读轨迹区块（端点 62，复用 `enroll:student:read`，不分页、无 `termId`），与端点 54 归属历史并列。
 * 渲染纪律：不重排后端序（仅稳定分桶）、轴外行折叠保留、年级仅取后端且 `graduationWarning` 非错误。
 * 详见 docs/frontend/design-notes.md#view-study-timeline
 */
defineOptions({ name: 'StudyTimelineCard' });

const props = defineProps<{
  /**
   * 父页面的"写后刷新"信号：入班 / 调班 / 移出 / 离校都会改归属，而这些动作走的是
   * 上面的 54 卡，本卡不在同一条取数链上 —— 父页面每成功一次就把它 +1，这里跟着重取。
   *
   * 初始 mount **不**由它驱动（详情页首屏直接调 `loadArchive/loadHistory`，不 bump 计数），
   * 所以打开档案仍然只发**一次** 62 请求。
   */
  refreshToken?: number;
  /** 当前学生 id（原文透传，不做任何数字化）。 */
  studentId: string;
}>();

const access = useEnrollmentAccess();

const view = ref<null | StudentStudyTimelineView>(null);
const rows = ref<StudentStudyTimelineItem[]>([]);
const loading = ref(false);
const failure = ref<null | { kind: EnrollmentErrorKind; message: string }>(
  null,
);
/** 归属类型筛选：`ALL` ⇒ 不发 `membershipType`（**不把空串发给后端**）。 */
const filterValue = ref<'ALL' | MembershipType>('ALL');
/**
 * 是否**已经出过一次结果**：`onMounted` 在首次渲染后才跑，没有这个标记首帧会先闪一下
 * 空态，而"还没查过"与"查过确实没有"是两个结论。
 */
const loaded = ref(false);

/** 缺读码时不发请求（发了只会拿到 403 红 toast，把权限问题显示成"加载失败"）。 */
const blockedByPermission = computed(() => !access.canReadStudent.value);

const state = computed<'empty' | 'failed' | 'notFound' | 'ready'>(() => {
  if (failure.value) {
    return failure.value.kind === 'notActive' ? 'notFound' : 'failed';
  }
  return rows.value.length > 0 ? 'ready' : 'empty';
});

/** 进查询参数的归属类型：`ALL` ⇒ `undefined`，`buildQuery` 会整个跳过这个键。 */
const membershipType = computed<MembershipType | undefined>(() =>
  filterValue.value === 'ALL' ? undefined : filterValue.value,
);

const board = computed<StudyTimelineBoard>(() =>
  groupStudyTimeline(rows.value),
);

/** 失败详情：后端 `msg` 优先（已由 `resolveErrorMessage` 兜底成本地文案）。 */
const failureDetail = computed(() => failure.value?.message ?? '');

/** 服务端观察日：回显报文里的值，缺失就空着（不拿浏览器时间顶替）。 */
const asOfDateText = computed(() => view.value?.asOfDate ?? '');

const summaryText = computed(() => {
  if (rows.value.length === 0) return '';
  return $t('page.enrollment.timeline.totalRows', {
    offAxis: board.value.axisOffRowCount,
    total: rows.value.length,
    years: board.value.yearGroups.length,
  });
});

const filterOptions = computed(() => [
  { label: $t('page.enrollment.timeline.typeAll'), value: 'ALL' },
  { label: $t('page.enrollment.common.typePrimary'), value: 'PRIMARY' },
  { label: $t('page.enrollment.common.typeAuxiliary'), value: 'AUXILIARY' },
]);

/** 学年桶里的行展平（**保持后端顺序**：学期桶已经按 `ordinalInYear` 排好）。 */
function yearRows(group: StudyTimelineYearGroup): StudentStudyTimelineItem[] {
  return group.terms.flatMap((term: StudyTimelineTermGroup) => term.items);
}

function yearTitle(group: StudyTimelineYearGroup): string {
  return group.year === null
    ? $t('page.enrollment.timeline.yearUnknown')
    : $t('page.enrollment.timeline.yearGroup', { year: group.year });
}

/** 年级列文本：未派生（含越界）时给"年级未派生"，**不是** `—` 也不是 `0`。 */
function gradeText(row: StudentStudyTimelineItem): string {
  const name = studyTimelineGradeText(row);
  if (name === '') return $t('page.enrollment.timeline.gradeNotDerived');
  const code = row.derivedGradeLevel;
  // `derivedGrade` 缺失时 `studyTimelineGradeText` 已经回退成 code，别再重复一遍
  if (!code || code === name) return name;
  return `${name}（${code}）`;
}

function warningText(row: StudentStudyTimelineItem): string {
  return studyTimelineWarningText(
    row,
    $t('page.enrollment.timeline.graduationWarningFallback'),
  );
}

function segmentText(row: StudentStudyTimelineItem): string {
  return `${row.segmentFrom} ~ ${row.segmentTo}`;
}

/** 归属起止：`validTo = null` 是"未闭合"，显示成"未结束"而不是空。 */
function validityText(row: StudentStudyTimelineItem): string {
  const open = row.validTo === null;
  return open
    ? `${row.validFrom} → ${$t('page.enrollment.common.openEnded')}`
    : `${row.validFrom} → ${row.validTo}`;
}

/**
 * 点击班级名 → 班级详情页。
 *
 * 只带路径不带查询参数（与「班级归属历史」同一口径）：班级列表页自己解析"业务今天"，
 * 这里塞时点进去会造成两处口径。
 */
function rosterLink(clazzId: string): string {
  return `/clazz/list/${clazzId}`;
}

const timelineColumns = computed(() => [
  {
    dataIndex: 'termName',
    key: 'term',
    title: $t('page.enrollment.timeline.columns.term'),
    width: 190,
  },
  {
    dataIndex: 'derivedDisplayName',
    key: 'display',
    title: $t('page.enrollment.timeline.columns.display'),
  },
  {
    dataIndex: 'membershipType',
    key: 'membershipType',
    title: $t('page.enrollment.timeline.columns.membershipType'),
    width: 100,
  },
  {
    dataIndex: 'segment',
    key: 'segment',
    title: $t('page.enrollment.timeline.columns.segment'),
    width: 210,
  },
  {
    dataIndex: 'validity',
    key: 'validity',
    title: $t('page.enrollment.timeline.columns.validity'),
    width: 200,
  },
  {
    dataIndex: 'effectiveStatus',
    key: 'effectiveStatus',
    title: $t('page.enrollment.timeline.columns.effectiveStatus'),
    width: 100,
  },
]);

/** 轴外分区没有学期坐标 ⇒ 不给它留一列空的「学期」。 */
const offAxisColumns = computed(() =>
  timelineColumns.value.filter((column) => column.key !== 'term'),
);

async function reload(): Promise<void> {
  if (blockedByPermission.value) {
    view.value = null;
    rows.value = [];
    failure.value = null;
    loaded.value = false;
    return;
  }
  if (!props.studentId) {
    view.value = null;
    rows.value = [];
    failure.value = { kind: 'notActive', message: '' };
    loaded.value = true;
    return;
  }

  loading.value = true;
  failure.value = null;
  try {
    const next = await getStudentStudyTimelineApi(props.studentId, {
      membershipType: membershipType.value,
    });
    view.value = next;
    // 顺序原样保留：后端排序是契约的一部分。
    rows.value = next.items;
  } catch (error) {
    const response = pickApiResponse(error);
    const kind = describeEnrollmentError(error);
    view.value = null;
    rows.value = [];
    failure.value = {
      kind,
      message: resolveErrorMessage(
        response?.code,
        response?.msg,
        $t('page.enrollment.timeline.loadFailed'),
      ),
    };
  } finally {
    loading.value = false;
    loaded.value = true;
  }
}

onMounted(reload);

watch(
  () =>
    [
      props.studentId,
      props.refreshToken,
      blockedByPermission.value,
      filterValue.value,
    ] as const,
  () => {
    // 换学生 / 换筛选先清空，避免把上一个孩子的轨迹当成这个孩子的
    view.value = null;
    rows.value = [];
    failure.value = null;
    loaded.value = false;
    void reload();
  },
);
</script>

<template>
  <Card size="small" :title="$t('page.enrollment.timeline.title')">
    <template #extra>
      <Space :size="8">
        <span v-if="loaded && asOfDateText" class="text-foreground/70 text-xs">
          {{ $t('page.enrollment.timeline.asOfDate', { date: asOfDateText }) }}
        </span>
        <Select
          v-model:value="filterValue"
          class="w-32"
          :options="filterOptions"
          size="small"
        />
        <Tooltip :title="$t('page.enrollment.common.refresh')">
          <Button
            :loading="loading"
            size="small"
            :disabled="blockedByPermission"
            @click="reload"
          >
            {{ $t('page.enrollment.common.refresh') }}
          </Button>
        </Tooltip>
      </Space>
    </template>

    <Alert
      v-if="blockedByPermission"
      show-icon
      type="warning"
      :message="$t('page.enrollment.access.detailDenied')"
    />

    <Spin v-else :spinning="loading">
      <!-- 还没出过结果：什么都不下结论（连"暂无"都不是） -->
      <div v-if="!loaded" class="min-h-16"></div>

      <template v-else-if="state === 'ready'">
        <div class="text-foreground/70 mb-3 text-xs">
          {{ summaryText }}
          <span v-if="board.onAxisRowCount === 0">
            · {{ $t('page.enrollment.timeline.offAxis') }}
          </span>
        </div>

        <div
          v-for="group in board.yearGroups"
          :key="`year-${group.year ?? 'unknown'}`"
          class="mb-4"
        >
          <div class="mb-2 flex items-center gap-2">
            <span class="font-medium">{{ yearTitle(group) }}</span>
            <span class="text-foreground/60 text-xs">
              {{ $t('page.enrollment.timeline.columns.term') }}
              {{ group.terms.length }}
            </span>
          </div>
          <Table
            :columns="timelineColumns"
            :data-source="yearRows(group)"
            :pagination="false"
            :row-key="studyTimelineRowKey"
            :scroll="{ x: 1000 }"
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'term'">
                <div>{{ record.termName || '—' }}</div>
                <div class="text-foreground/60 text-xs">
                  {{ studyTimelineTermRange(record) }}
                </div>
              </template>
              <template v-else-if="column.key === 'display'">
                <RouterLink :to="rosterLink(record.clazzId)">
                  {{ studyTimelineDisplayName(record) }}
                </RouterLink>
                <Tag
                  v-if="record.graduationWarning"
                  class="ml-2"
                  color="orange"
                  :title="warningText(record)"
                >
                  {{ $t('page.enrollment.timeline.graduationWarningTag') }}
                </Tag>
                <div class="text-foreground/70 text-xs">
                  {{ gradeText(record) }} · {{ record.clazzName }}
                  <template v-if="record.campusName">
                    · {{ record.campusName }}
                  </template>
                </div>
              </template>
              <template v-else-if="column.key === 'membershipType'">
                <DictTag
                  dict-code="membership_type"
                  :fallback="
                    record.membershipType === 'PRIMARY'
                      ? $t('page.enrollment.common.typePrimary')
                      : $t('page.enrollment.common.typeAuxiliary')
                  "
                  :value="record.membershipType"
                />
              </template>
              <template v-else-if="column.key === 'segment'">
                {{ segmentText(record) }}
              </template>
              <template v-else-if="column.key === 'validity'">
                {{ validityText(record) }}
              </template>
              <template v-else-if="column.key === 'effectiveStatus'">
                {{
                  record.effectiveStatus === 'ACTIVE'
                    ? $t('page.enrollment.common.effectiveActive')
                    : $t('page.enrollment.common.effectiveEnded')
                }}
              </template>
            </template>
          </Table>
        </div>

        <!-- 轴外分区：不丢弃、不编造学期 -->
        <div v-if="board.axisOffRowCount > 0">
          <Alert
            class="mb-2"
            show-icon
            type="info"
            :message="$t('page.enrollment.timeline.offAxis')"
            :description="$t('page.enrollment.timeline.offAxisHint')"
          />
          <Table
            :columns="offAxisColumns"
            :data-source="board.offAxis"
            :pagination="false"
            :row-key="studyTimelineRowKey"
            :scroll="{ x: 900 }"
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'display'">
                <RouterLink :to="rosterLink(record.clazzId)">
                  {{ studyTimelineDisplayName(record) }}
                </RouterLink>
                <Tag class="ml-2">
                  {{ $t('page.enrollment.timeline.offAxis') }}
                </Tag>
                <Tag
                  v-if="record.graduationWarning"
                  class="ml-2"
                  color="orange"
                  :title="warningText(record)"
                >
                  {{ $t('page.enrollment.timeline.graduationWarningTag') }}
                </Tag>
                <div class="text-foreground/70 text-xs">
                  {{ record.clazzName }}
                </div>
              </template>
              <template v-else-if="column.key === 'membershipType'">
                <DictTag
                  dict-code="membership_type"
                  :fallback="
                    record.membershipType === 'PRIMARY'
                      ? $t('page.enrollment.common.typePrimary')
                      : $t('page.enrollment.common.typeAuxiliary')
                  "
                  :value="record.membershipType"
                />
              </template>
              <template v-else-if="column.key === 'segment'">
                {{ segmentText(record) }}
              </template>
              <template v-else-if="column.key === 'validity'">
                {{ validityText(record) }}
              </template>
              <template v-else-if="column.key === 'effectiveStatus'">
                {{
                  record.effectiveStatus === 'ACTIVE'
                    ? $t('page.enrollment.common.effectiveActive')
                    : $t('page.enrollment.common.effectiveEnded')
                }}
              </template>
            </template>
          </Table>
        </div>
      </template>

      <Empty
        v-else-if="state === 'empty'"
        :description="$t('page.enrollment.timeline.empty')"
      />

      <Alert
        v-else-if="state === 'notFound'"
        show-icon
        type="error"
        :message="$t('page.enrollment.timeline.notFound')"
      />

      <Alert
        v-else
        show-icon
        type="warning"
        :message="failureDetail || $t('page.enrollment.timeline.loadFailed')"
      >
        <template #action>
          <Button size="small" @click="reload">
            {{ $t('page.enrollment.access.retry') }}
          </Button>
        </template>
      </Alert>
    </Spin>
  </Card>
</template>
