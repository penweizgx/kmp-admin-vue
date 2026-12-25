<script lang="ts" setup>
import type {
  ClazzTeachingError,
  ClazzTeachingView,
} from '#/api/clazz-teaching';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Empty,
  message,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
} from 'antdv-next';

import {
  classifyClazzTeachingError,
  countClazzTeachingsByType,
  listClazzTeachingsApi,
  resolveClazzTeachingBlockState,
} from '#/api/clazz-teaching';
import { releaseTeachingApi } from '#/api/employee';
import {
  describeEmployeeError,
  shouldRefreshAfterError,
} from '#/api/employee-utils';
import { resolveTeachingTypeLabel } from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

import ClazzTeachingAssignModal from './teaching-assign-modal.vue';

/** 独立加载班级任课教师，分别展示无权限、不存在、空名单与加载失败。 */
defineOptions({ name: 'ClazzTeachingStaffCard' });

const props = defineProps<{
  /** 当前班级 id（T8 给的 `clazzId`，原文透传，不做任何数字化）。 */
  clazzId: string;
}>();

const access = useEmployeeAccess();

const rows = ref<ClazzTeachingView[]>([]);
const loading = ref(false);
const failure = ref<ClazzTeachingError | null>(null);
/**
 * 是否**已经出过一次结果**。
 *
 * 没有它会出现一次**加载期闪现**：`onMounted` 在首次渲染**之后**才跑，于是首帧
 * `state` 是 `empty` ⇒ 用户先看到"这个班还没有安排任课教师"，请求回来才变成真数据。
 * 那与"真的没有老师"是**两个不同的结论**，不能混在同一帧里。本仓校区页也踩过同一个坑。
 */
const loaded = ref(false);

const state = computed(() =>
  resolveClazzTeachingBlockState(failure.value, rows.value),
);

/** 失败详情：**只给 `failed` 用**（网络 / 5xx / 403 时后端 `msg` 就是最有用的诊断）。 */
const failureDetail = computed(() => failure.value?.message ?? '');

const blockedByPermission = computed(() => !access.canReadClazzTeaching.value);

/** 分配任教还要能发 `staff:employee:list`（选择器是远程搜索，缺它搜不出人）。 */
const canAssign = computed(
  () => access.canAssignTeaching.value && access.canListEmployees.value,
);
const canRelease = computed(() => access.canReleaseTeaching.value);

function assignDenyReason(): string {
  if (!access.canAssignTeaching.value) {
    return $t('page.clazz.teaching.noAssignPermission');
  }
  if (!access.canListEmployees.value) {
    return $t('page.clazz.teaching.noEmployeeListPermission');
  }
  return '';
}

const assignGate = computed(() => ({
  allowed: canAssign.value,
  reason: assignDenyReason(),
}));

async function reload(): Promise<void> {
  // 缺 `staff:teaching:read` 时不发请求：端点已接线 @PreAuthorize，
  // 发了只会拿到 403 红 toast，而界面会把它显示成"加载失败"（权限问题误导成网络问题）。
  if (blockedByPermission.value) {
    rows.value = [];
    failure.value = null;
    loaded.value = false;
    return;
  }
  if (!props.clazzId) {
    // 路径里没有 clazzId（不该发生；路由不带它进不来）——按"班级不存在"处理，不发请求
    rows.value = [];
    failure.value = { kind: 'notFound', message: '' };
    loaded.value = true;
    return;
  }

  loading.value = true;
  failure.value = null;
  try {
    rows.value = await listClazzTeachingsApi(props.clazzId);
  } catch (error) {
    rows.value = [];
    failure.value = classifyClazzTeachingError(error);
  } finally {
    loading.value = false;
    loaded.value = true;
  }
}

onMounted(reload);

watch(
  () => [props.clazzId, blockedByPermission.value] as const,
  () => {
    // 换班级时先清空（含"已出过结果"标记），避免把上一个班的老师显示成这个班的
    rows.value = [];
    failure.value = null;
    loaded.value = false;
    void reload();
  },
);

/** 逐类型计数（**逐行累加**：两个班主任就是 2，不会被压成 1）。 */
const typeCountText = computed(() => {
  const counts = countClazzTeachingsByType(rows.value);
  if (counts.length === 0) return '';
  return counts
    .map((item) =>
      $t('page.clazz.teaching.typeCountItem', {
        count: item.count,
        type: resolveTeachingTypeLabel(item.type),
      }),
    )
    .join(' · ');
});

const totalText = computed(() =>
  $t('page.clazz.teaching.totalCount', { count: rows.value.length }),
);

const columns = [
  { key: 'employee', title: $t('page.clazz.teaching.columnEmployee') },
  { key: 'type', title: $t('page.clazz.teaching.columnType') },
  { key: 'fromDate', title: $t('page.clazz.teaching.columnFromDate') },
  {
    key: 'actions',
    title: $t('page.clazz.teaching.columnActions'),
    width: 120,
  },
];

// ── 分配任教 ─────────────────────────────────────────────────────────────────

const assignOpen = ref(false);

function openAssign(): void {
  if (!assignGate.value.allowed) return;
  assignOpen.value = true;
}

// ── 解除任教（二次确认）─────────────────────────────────────────────────────

const releaseTarget = ref<ClazzTeachingView | null>(null);
const releasing = ref(false);
const releaseError = ref<null | string>(null);

function openRelease(row: ClazzTeachingView): void {
  if (!canRelease.value) return;
  releaseTarget.value = row;
  releaseError.value = null;
}

function closeRelease(): void {
  releaseTarget.value = null;
  releaseError.value = null;
}

async function confirmRelease(): Promise<void> {
  const target = releaseTarget.value;
  if (!target) return;
  releasing.value = true;
  releaseError.value = null;
  try {
    // `releasedEndDate` **刻意不传**：缺省 = 昨天（"今天仍算在教"）；
    // 若该段是今天新建的，后端按"截止日早于起始日"直接物理移除该段——
    // 两条语义都写在确认框里，用户不必猜。
    const receipt = await releaseTeachingApi(target.employeeId, {
      clazzId: props.clazzId,
      type: target.type,
    });
    message.success(
      receipt.recordedEvents > 0
        ? $t('page.clazz.teaching.releaseSuccess')
        : $t('page.clazz.teaching.releaseNoChange'),
    );
    closeRelease();
    await reload();
  } catch (error) {
    const described = describeEmployeeError(error);
    releaseError.value = described.message;
    // 段可能已被别人解除 / 员工已注销 ⇒ 重取本区块，让用户看到当前真实状态
    if (shouldRefreshAfterError(described.kind)) await reload();
  } finally {
    releasing.value = false;
  }
}
</script>

<template>
  <Card size="small" :title="$t('page.clazz.teaching.title')">
    <template #extra>
      <Tooltip :title="assignGate.reason">
        <span>
          <Button
            :disabled="!assignGate.allowed"
            size="small"
            type="primary"
            @click="openAssign"
          >
            {{ $t('page.clazz.teaching.assignTitle') }}
          </Button>
        </span>
      </Tooltip>
    </template>

    <Alert
      v-if="blockedByPermission"
      :message="$t('page.clazz.teaching.noReadPermission')"
      show-icon
      type="warning"
    />

    <Spin v-else :spinning="loading">
      <!-- 第一次结果回来之前什么都不下结论（否则会先闪一句"还没有安排任课教师"） -->
      <div v-if="!loaded" class="min-h-16"></div>

      <!-- ready：真数据。顺序沿用服务端，不排序、不给排序控件 -->
      <template v-else-if="state === 'ready'">
        <div class="text-muted-foreground mb-2 text-xs">
          {{ totalText
          }}<span v-if="typeCountText"> · {{ typeCountText }}</span>
        </div>
        <Table
          :columns="columns"
          :data-source="rows"
          :pagination="false"
          :row-key="
            (record: ClazzTeachingView) => `${record.employeeId}-${record.type}`
          "
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'employee'">
              {{ record.employeeName }}
              <div class="text-muted-foreground text-xs">
                {{ record.employeeId }}
              </div>
            </template>
            <template v-else-if="column.key === 'type'">
              <Tag color="blue">
                {{ resolveTeachingTypeLabel(record.type, record.typeName) }}
              </Tag>
              <div class="text-muted-foreground text-xs">
                {{ record.derivedRoleCode }}
              </div>
            </template>
            <template v-else-if="column.key === 'fromDate'">
              {{ record.fromDate }}
            </template>
            <template v-else-if="column.key === 'actions'">
              <Tooltip
                :title="
                  canRelease
                    ? ''
                    : $t('page.clazz.teaching.noReleasePermission')
                "
              >
                <span>
                  <Button
                    :disabled="!canRelease"
                    danger
                    size="small"
                    type="link"
                    @click="openRelease(record)"
                  >
                    {{ $t('page.clazz.teaching.releaseTitle') }}
                  </Button>
                </span>
              </Tooltip>
            </template>
          </template>
        </Table>
        <div class="text-muted-foreground mt-2 text-xs">
          {{ $t('page.clazz.teaching.multiHeadHint') }}
        </div>
      </template>

      <!-- empty：200 + []，**正常业务态**，不是错误 -->
      <template v-else-if="state === 'empty'">
        <Empty :description="$t('page.clazz.teaching.empty')" />
        <div class="text-muted-foreground mt-2 text-xs">
          {{ $t('page.clazz.teaching.emptyHint') }}
        </div>
      </template>

      <!-- notFound：400 + 90001，班级不存在（响亮拒绝，不是空数组） -->
      <template v-else-if="state === 'notFound'">
        <!-- 详情**故意留空**（见 `failureDetail` 上的注释）：这一支只有一句结论要传达，
             后端原文在这个分支上可能是不该露给用户的框架异常 ⇒ 不传 `description`
             （传空串会渲染出一条空白行） -->
        <Alert
          :description="failureDetail || undefined"
          :message="$t('page.clazz.teaching.notFound')"
          show-icon
          type="error"
        />
      </template>

      <!-- failed：网络 / 5xx / 403 ⇒ 真异常，给重试 -->
      <template v-else>
        <Space direction="vertical" size="small">
          <Alert
            :description="failureDetail"
            :message="$t('page.clazz.teaching.loadFailed')"
            show-icon
            type="error"
          />
          <Button size="small" @click="reload">
            {{ $t('page.clazz.teaching.retry') }}
          </Button>
        </Space>
      </template>
    </Spin>

    <ClazzTeachingAssignModal
      v-model:open="assignOpen"
      :clazz-id="clazzId"
      :rows="rows"
      @saved="reload"
    />

    <Modal
      :cancel-text="$t('page.clazz.teaching.cancel')"
      :confirm-loading="releasing"
      :ok-button-props="{ danger: true }"
      :ok-text="$t('page.clazz.teaching.releaseSubmit')"
      :open="releaseTarget !== null"
      :title="$t('page.clazz.teaching.releaseTitle')"
      :width="520"
      @cancel="closeRelease"
      @ok="confirmRelease"
    >
      <template v-if="releaseTarget">
        <p class="font-medium">
          {{ releaseTarget.employeeName }}（{{ releaseTarget.employeeId }}）
        </p>
        <p>
          <Tag color="blue">
            {{
              resolveTeachingTypeLabel(
                releaseTarget.type,
                releaseTarget.typeName,
              )
            }}
          </Tag>
          <span class="ml-2">{{ releaseTarget.fromDate }}</span>
        </p>
        <Alert
          class="mt-3"
          :description="$t('page.clazz.teaching.releaseHintDetail')"
          :message="$t('page.clazz.teaching.releaseHint')"
          show-icon
          type="warning"
        />
        <Alert
          v-if="releaseError"
          class="mt-3"
          :message="releaseError"
          show-icon
          type="error"
        />
      </template>
    </Modal>
  </Card>
</template>
