<script lang="ts" setup>
import type { FormInstance } from 'antdv-next';
import type { Dayjs } from 'dayjs';

import type { AcademicTermView, ClazzDetailView } from '#/api/clazz';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Descriptions,
  DescriptionsItem,
  Drawer,
  Empty,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Result,
  Select,
  Space,
  Spin,
  Tooltip,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  buildClazzReviseRequest,
  closeClazzApi,
  getClazzApi,
  gradeLevelOptions,
  listAcademicTermsApi,
  reopenClazzApi,
  reviseClazzApi,
} from '#/api/clazz';
import { ErrorCode, pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import ClazzRosterCard from '../components/clazz-roster-card.vue';
import ClazzIdText from '../components/id-text.vue';
import ClazzStatusTag from '../components/status-tag.vue';
import ClazzTeachingStaffCard from '../components/teaching-staff-card.vue';
import {
  applyFieldErrors,
  describeClazzError,
  extractVersionConflict,
} from '../utils/form-errors';
import {
  canCloseByState,
  canReopenByState,
  CLAZZ_TERM_PICKER_SIZE,
  clazzReviseConflicts,
  formatEffectiveRange,
  gateClazzAction,
  groupTermsForPicker,
  hasClazzReviseConflict,
  reopenEntryVisible,
} from './page-logic';

defineOptions({ name: 'ClazzListDetailPage' });

const clazzTypeLabels: Record<string, string> = {
  NON_PROMOTION: $t('page.clazz.common.clazzTypeNonPromotion'),
  PROMOTION: $t('page.clazz.common.clazzTypePromotion'),
};

function clazzStatusTone(status?: string) {
  return status === 'ACTIVE' ? 'success' : 'neutral';
}

function clazzStatusLabel(status?: string) {
  if (status === 'ACTIVE') return $t('page.clazz.status.ACTIVE');
  if (status === 'CLOSED') return $t('page.clazz.status.CLOSED');
  return status ?? '—';
}

const clazzTypeOptions = [
  { label: $t('page.clazz.common.clazzTypePromotion'), value: 'PROMOTION' },
  {
    label: $t('page.clazz.common.clazzTypeNonPromotion'),
    value: 'NON_PROMOTION',
  },
];

interface ClazzReviseFormState {
  capacity: null | number;
  clearCapacity: boolean;
  clearEndTermId: boolean;
  clearGradeLevel: boolean;
  endTermId: null | string;
  gradeLevel?: string;
  name: string;
  reason: string;
}

interface ClazzCloseFormState {
  closeDate: Dayjs | null;
  endTermId: null | string;
  reason: string;
}

const route = useRoute();
const router = useRouter();
const currentCampus = useCampusStore();
const access = useClazzAccess();

const clazz = ref<ClazzDetailView | null>(null);
const loading = ref(false);
const notFound = ref(false);

/** 「解释学期」：指定后用 T8 的 `?termId=` 切换派生口径；`null` = 按当前日期自动解释。 */
const interpretTermId = ref<null | string>(null);
const terms = ref<AcademicTermView[]>([]);

const reviseOpen = ref(false);
const revising = ref(false);
const reviseFormRef = ref<FormInstance | null>(null);
const reviseForm = reactive<ClazzReviseFormState>({
  capacity: null,
  clearCapacity: false,
  clearEndTermId: false,
  clearGradeLevel: false,
  endTermId: null,
  gradeLevel: '',
  name: '',
  reason: '',
});

const closeOpen = ref(false);
const closing = ref(false);
const closeForm = reactive<ClazzCloseFormState>({
  closeDate: null,
  endTermId: null,
  reason: '',
});

const reopenOpen = ref(false);
const reopening = ref(false);
const reopenReason = ref('');

const clazzId = computed(() => {
  const value = route.params.clazzId;
  if (typeof value === 'string') return value;
  return Array.isArray(value) ? (value[0] ?? '') : '';
});

const termOptions = computed(() => toTermGroups(terms.value));

const gradeOptions = computed(() =>
  gradeLevelOptions(clazz.value?.campusStage ?? null),
);

/** 在读期：`effectiveToDate = null` ⇒ 「未定」，绝不渲染成哨兵日期。 */
const effectiveRange = computed(() =>
  formatEffectiveRange(
    clazz.value?.effectiveFromDate,
    clazz.value?.effectiveToDate,
    $t('page.clazz.common.notSet'),
  ),
);

const reviseGate = computed(() => gateClazzAction(access.canUpdateClazz.value));
const closeGate = computed(() =>
  gateClazzAction(
    access.canCloseClazz.value,
    clazz.value ? canCloseByState(clazz.value.status) : true,
  ),
);
const reopenGate = computed(() =>
  gateClazzAction(
    access.canCloseClazz.value,
    clazz.value ? canReopenByState(clazz.value.status) : true,
  ),
);

/** 升级制的起始年级展示名（只做 code → 名称的本地化，不做任何派生计算）。 */
const startGradeName = computed(() => {
  const code = clazz.value?.startGradeLevel;
  if (!code) return '—';
  return (
    gradeOptions.value.find((option) => option.value === code)?.label ?? code
  );
});

function toTermGroups(items: AcademicTermView[]) {
  return groupTermsForPicker(items).map((group) => ({
    label:
      group.year === null
        ? $t('page.clazz.common.termGroupFree')
        : $t('page.clazz.common.termGroupYear', { year: group.year }),
    options: group.terms.map((term) => ({
      label: term.name,
      value: term.termId,
    })),
  }));
}

function calendarDate(value: Dayjs | null | undefined): string | undefined {
  return value ? value.format('YYYY-MM-DD') : undefined;
}

function actionTooltip(gate: {
  disabled: boolean;
  reason: null | string;
}): string {
  return gate.reason === 'no-permission'
    ? $t('page.clazz.access.noPermission')
    : '';
}

async function loadClazz(): Promise<void> {
  // T8 需要 org:clazz:read：缺码时不发请求（后端会回 403 红 toast，本页还会渲染成
  // "暂无数据"，把权限不足显示成数据为空）
  if (!access.canReadClazz.value) {
    clazz.value = null;
    notFound.value = false;
    loading.value = false;
    return;
  }
  if (!clazzId.value) {
    notFound.value = true;
    return;
  }

  loading.value = true;
  notFound.value = false;
  try {
    const result = await getClazzApi(clazzId.value, {
      termId: interpretTermId.value ?? undefined,
    });
    clazz.value = result.campusId === currentCampus.campusId ? result : null;
    notFound.value = !clazz.value;
  } catch (error) {
    const body = pickApiResponse(error);
    if (body?.code === ErrorCode.CLAZZ_NOT_FOUND) {
      notFound.value = true;
    } else if (body?.code === ErrorCode.ACADEMIC_TERM_NOT_FOUND) {
      // 解释学期不存在：退回「按当前日期自动解释」，不让整页挂掉
      message.warning($t('page.clazz.listDetail.error.notFoundTerm'));
      interpretTermId.value = null;
      await loadClazz();
    } else {
      message.error(resolveErrorMessage(body?.code, body?.msg));
    }
  } finally {
    loading.value = false;
  }
}

/**
 * 解释学期候选 = 该班级校区的可用集合（校区级 ∪ 租户级）。
 *
 * ⚠️ 这是一次 T1，需要 **`org:term:read`**（与班级详情的 `org:clazz:read` 是两个码）：
 * 缺学期读码时不发请求，解释学期下拉留空并禁用——详情本身照常展示。
 */
async function loadTerms(campusId: null | string): Promise<void> {
  if (!access.canReadTerm.value) {
    terms.value = [];
    return;
  }
  try {
    const result = await listAcademicTermsApi({
      campusId: campusId ?? undefined,
      size: CLAZZ_TERM_PICKER_SIZE,
    });
    terms.value = result.items;
  } catch {
    terms.value = [];
  }
}

function backToList(): void {
  void router.push('/clazz/list');
}

function openRevise(): void {
  // 按钮已按 canUpdateClazz 禁用 + tooltip；函数入口再兜底一次
  if (!access.canUpdateClazz.value) return;
  const current = clazz.value;
  if (!current) return;

  reviseForm.name = current.name;
  reviseForm.capacity = current.capacity;
  reviseForm.endTermId = current.endTermId;
  reviseForm.gradeLevel = current.gradeLevel ?? '';
  reviseForm.clearCapacity = false;
  reviseForm.clearEndTermId = false;
  reviseForm.clearGradeLevel = false;
  reviseForm.reason = '';
  reviseOpen.value = true;
  void loadTerms(current.campusId);
}

/*
 * 勾「清空」时**从表单移除该字段本体**（PLAN §5.6）：payload 里只留 clear 标志。
 * 控件仍然可编辑，所以「填了值又勾清空」这一冲突状态仍可能出现，
 * 由 submitRevise 里的 clazzReviseConflicts 兜底**阻止提交**（后端同时收到两者是 90001）。
 * 取消勾选时恢复当前值，避免"清空没生效却看着像被改过"。
 */
watch(
  () => reviseForm.clearCapacity,
  (checked) => {
    reviseForm.capacity = checked ? null : (clazz.value?.capacity ?? null);
  },
);
watch(
  () => reviseForm.clearEndTermId,
  (checked) => {
    reviseForm.endTermId = checked ? null : (clazz.value?.endTermId ?? null);
  },
);
watch(
  () => reviseForm.clearGradeLevel,
  (checked) => {
    reviseForm.gradeLevel = checked ? '' : (clazz.value?.gradeLevel ?? '');
  },
);

async function submitRevise(): Promise<void> {
  if (!access.canUpdateClazz.value) return;
  const current = clazz.value;
  if (!current) return;

  try {
    await reviseFormRef.value?.validate();
  } catch {
    return;
  }

  const reason = reviseForm.reason.trim();
  if (!reason) {
    message.warning($t('page.clazz.listDetail.form.reasonRequired'));
    return;
  }

  const name = reviseForm.name.trim();
  if (!name) {
    message.warning($t('page.clazz.listDetail.form.nameRequired'));
    return;
  }
  if (name.length > 64) {
    message.warning($t('page.clazz.list.form.nameTooLong'));
    return;
  }
  if (reviseForm.capacity !== null && !capacityInRange(reviseForm.capacity)) {
    message.warning($t('page.clazz.listDetail.form.capacityInvalid'));
    return;
  }

  // 清空标志与同名字段同时提交 ⇒ 后端 90001 ⇒ 前端必须阻止提交
  if (
    hasClazzReviseConflict(
      clazzReviseConflicts({
        capacity: reviseForm.capacity,
        clearCapacity: reviseForm.clearCapacity,
        clearEndTermId: reviseForm.clearEndTermId,
        clearGradeLevel: reviseForm.clearGradeLevel,
        endTermId: reviseForm.endTermId,
        gradeLevel: reviseForm.gradeLevel,
      }),
    )
  ) {
    message.warning($t('page.clazz.listDetail.form.clearFlagConflict'));
    return;
  }

  const gradeLevel = (reviseForm.gradeLevel ?? '').trim();
  revising.value = true;
  try {
    await reviseClazzApi(
      current.clazzId,
      buildClazzReviseRequest({
        capacity: reviseForm.clearCapacity ? undefined : reviseForm.capacity,
        clearCapacity: reviseForm.clearCapacity || undefined,
        clearEndTermId: reviseForm.clearEndTermId || undefined,
        clearGradeLevel: reviseForm.clearGradeLevel || undefined,
        commandId: crypto.randomUUID(),
        endTermId: reviseForm.endTermId ?? undefined,
        expectedVersion: current.version,
        gradeLevel:
          current.clazzType === 'NON_PROMOTION' && gradeLevel
            ? gradeLevel
            : undefined,
        name,
        reason,
      }),
    );
    message.success($t('page.clazz.listDetail.message.reviseSuccess'));
    reviseOpen.value = false;
    // 改名 / 改学期会影响服务端派生结果 ⇒ 必须回读，不沿用本地值
    await loadClazz();
  } catch (error) {
    if (
      applyFieldErrors(reviseFormRef.value, error, {
        capacity: 'capacity',
        endTermId: 'endTermId',
        gradeLevel: 'gradeLevel',
        name: 'name',
        reason: 'reason',
      })
    ) {
      return;
    }
    const conflict = extractVersionConflict(error);
    if (conflict) {
      if (clazz.value) {
        clazz.value = {
          ...clazz.value,
          version: conflict.currentVersion ?? clazz.value.version,
        };
      }
      message.warning($t('page.clazz.term.form.versionConflict'));
      return;
    }
    const described = describeClazzError(error, {
      idempotencyConflict: $t('page.clazz.term.form.idempotencyConflict'),
      paramInvalid: $t('page.clazz.list.form.paramInvalid'),
      versionConflict: $t('page.clazz.term.form.versionConflict'),
    });
    if (described) {
      message.error(described);
      return;
    }
    const body = pickApiResponse(error);
    message.error(resolveErrorMessage(body?.code, body?.msg));
  } finally {
    revising.value = false;
  }
}

/** 容量 `1..999`（`null` = 未设置，合法）。 */
function capacityInRange(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 999;
}

function openClose(): void {
  // 结班 / 重开同为 org:clazz:close：按钮已按权限 + 状态禁用，这里再兜底
  if (!access.canCloseClazz.value) return;
  const current = clazz.value;
  if (!current) return;
  // 默认业务今天；该日期只进事件，不代表班级结束时间
  closeForm.closeDate = dayjs();
  closeForm.endTermId = current.endTermId;
  closeForm.reason = '';
  closeOpen.value = true;
}

async function submitClose(): Promise<void> {
  if (!access.canCloseClazz.value) return;
  const current = clazz.value;
  if (!current) return;

  const closeDate = calendarDate(closeForm.closeDate);
  if (!closeDate) {
    message.warning($t('page.clazz.listDetail.form.closeDateRequired'));
    return;
  }
  const reason = closeForm.reason.trim();
  if (!reason) {
    message.warning($t('page.clazz.listDetail.form.reasonRequired'));
    return;
  }

  closing.value = true;
  try {
    await closeClazzApi(current.clazzId, {
      closeDate,
      commandId: crypto.randomUUID(),
      endTermId: closeForm.endTermId ?? undefined,
      expectedVersion: current.version,
      reason,
    });
    message.success($t('page.clazz.listDetail.message.closeSuccess'));
    closeOpen.value = false;
    await loadClazz();
  } catch (error) {
    const described = describeClazzError(error, {
      idempotencyConflict: $t('page.clazz.term.form.idempotencyConflict'),
      paramInvalid: $t('page.clazz.list.form.paramInvalid'),
      versionConflict: $t('page.clazz.term.form.versionConflict'),
    });
    if (described) {
      message.error(described);
      return;
    }
    const body = pickApiResponse(error);
    message.error(resolveErrorMessage(body?.code, body?.msg));
  } finally {
    closing.value = false;
  }
}

function openReopen(): void {
  if (!access.canCloseClazz.value) return;
  reopenReason.value = '';
  reopenOpen.value = true;
}

async function submitReopen(): Promise<void> {
  if (!access.canCloseClazz.value) return;
  const current = clazz.value;
  if (!current) return;

  const reason = reopenReason.value.trim();
  if (!reason) {
    message.warning($t('page.clazz.listDetail.form.reasonRequired'));
    return;
  }

  reopening.value = true;
  try {
    await reopenClazzApi(current.clazzId, {
      commandId: crypto.randomUUID(),
      reason,
    });
    message.success($t('page.clazz.listDetail.message.reopenSuccess'));
    reopenOpen.value = false;
    await loadClazz();
  } catch (error) {
    const described = describeClazzError(error, {
      paramInvalid: $t('page.clazz.list.form.paramInvalid'),
      versionConflict: $t('page.clazz.term.form.versionConflict'),
    });
    if (described) {
      message.error(described);
      return;
    }
    const body = pickApiResponse(error);
    message.error(resolveErrorMessage(body?.code, body?.msg));
  } finally {
    reopening.value = false;
  }
}

onMounted(async () => {
  await loadClazz();
  if (clazz.value) await loadTerms(clazz.value.campusId);
});
</script>

<template>
  <div class="kmp-clazz-detail p-5">
    <KmpPageHeader
      :subtitle="clazz?.resolvedTermName || undefined"
      :title="clazz?.displayName || $t('page.clazz.listDetail.title')"
    >
      <template #actions>
        <KmpStatusPill
          v-if="clazz"
          :label="clazzStatusLabel(clazz.status)"
          :tone="clazzStatusTone(clazz.status)"
        />
        <Button @click="backToList">
          {{ $t('page.clazz.common.back') }}
        </Button>
        <!-- 无权限时可见但禁用 + tooltip（failOpen：不隐藏入口） -->
        <Tooltip :title="actionTooltip(reviseGate)">
          <Button
            :disabled="reviseGate.disabled || !clazz"
            type="primary"
            @click="openRevise"
          >
            {{ $t('page.clazz.common.edit') }}
          </Button>
        </Tooltip>
        <Tooltip :title="actionTooltip(closeGate)">
          <Button :disabled="closeGate.disabled || !clazz" @click="openClose">
            {{ $t('page.clazz.common.close') }}
          </Button>
        </Tooltip>
        <!-- 重开只在 CLOSED 时出现；与结班同权限码 -->
        <Tooltip
          v-if="clazz && reopenEntryVisible(clazz.status)"
          :title="actionTooltip(reopenGate)"
        >
          <Button :disabled="reopenGate.disabled" @click="openReopen">
            {{ $t('page.clazz.common.reopen') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <!-- 缺读权限：不发 T8，整页改成警告 + 重试 / 返回列表 -->
    <Result
      v-if="!access.canReadClazz.value"
      status="warning"
      :title="$t('page.clazz.access.clazzDetailDenied')"
    >
      <template #extra>
        <Space>
          <Button type="primary" @click="loadClazz">
            {{ $t('page.clazz.access.retry') }}
          </Button>
          <Button @click="backToList">
            {{ $t('page.clazz.common.back') }}
          </Button>
        </Space>
      </template>
    </Result>

    <Result
      v-else-if="notFound"
      status="warning"
      :title="$t('page.clazz.listDetail.error.notFound')"
    >
      <template #extra>
        <Button type="primary" @click="backToList">
          {{ $t('page.clazz.listDetail.error.backToList') }}
        </Button>
      </template>
    </Result>

    <Spin v-else :spinning="loading" class="block">
      <template v-if="clazz">
        <!-- 应结班是提示不是错误：不隐藏数据、不禁用按钮、不自动结班 -->
        <Alert
          v-if="clazz.graduationWarning"
          class="mb-3"
          :description="
            clazz.graduationWarningText ||
            $t('page.clazz.status.GRADUATION_WARNING_FALLBACK')
          "
          :message="$t('page.clazz.status.GRADUATION_WARNING')"
          show-icon
          type="warning"
        />
        <div class="text-muted-foreground mb-3 text-xs">
          {{ $t('page.clazz.listDetail.graduationHint') }}
        </div>

        <!-- 解释学期：切换派生口径，回答「按哪个学期看」 -->
        <div class="kmp-control-bar mb-4">
          <span class="text-sm font-medium">{{
            $t('page.clazz.listDetail.filters.term')
          }}</span>
          <Select
            v-model:value="interpretTermId"
            :allow-clear="true"
            :disabled="!access.canReadTerm.value"
            :options="termOptions"
            :placeholder="$t('page.clazz.listDetail.filters.termAuto')"
            style="min-width: 240px"
            @change="loadClazz"
          />
          <span class="text-muted-foreground text-xs">
            {{ $t('page.clazz.listDetail.resolvedTermHint') }}
          </span>
        </div>

        <section class="kmp-panel" data-testid="kmp-clazz-base-panel">
          <Descriptions
            bordered
            :column="2"
            size="small"
            :title="$t('page.clazz.listDetail.sectionBase')"
          >
            <DescriptionsItem :label="$t('page.clazz.listDetail.clazzId')">
              <ClazzIdText :value="clazz.clazzId" />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.list.filters.campus')">
              <span v-if="clazz.campusName">{{ clazz.campusName }}</span>
              <ClazzIdText v-else :value="clazz.campusId" />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.list.filters.clazzType')">
              {{ clazzTypeLabels[clazz.clazzType] ?? clazz.clazzType }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.name')">
              {{ clazz.name }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.displayName')">
              <!-- 派生展示名只用服务端值 -->
              {{ clazz.displayName }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.capacity')">
              <span class="kmp-tabular">
                {{ clazz.capacity ?? $t('page.clazz.common.unset') }}
              </span>
            </DescriptionsItem>
            <DescriptionsItem
              v-if="clazz.clazzType === 'PROMOTION'"
              :label="$t('page.clazz.common.startGradeLevel')"
            >
              {{ startGradeName }}
            </DescriptionsItem>
            <DescriptionsItem
              v-else
              :label="$t('page.clazz.common.gradeLevel')"
            >
              {{ clazz.gradeLevel ?? '—' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.startTerm')">
              <span v-if="clazz.startTermName">{{ clazz.startTermName }}</span>
              <ClazzIdText v-else :value="clazz.startTermId" />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.endTerm')">
              <span v-if="clazz.endTermName">{{ clazz.endTermName }}</span>
              <span v-else>{{ $t('page.clazz.common.longTerm') }}</span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.status')">
              <KmpStatusPill
                :label="clazzStatusLabel(clazz.status)"
                :tone="clazzStatusTone(clazz.status)"
              />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.version')">
              <ClazzIdText :value="clazz.version" />
            </DescriptionsItem>
          </Descriptions>
        </section>

        <section class="kmp-panel mt-4" data-testid="kmp-clazz-derived-panel">
          <Descriptions
            bordered
            :column="2"
            size="small"
            :title="$t('page.clazz.listDetail.sectionDerived')"
          >
            <DescriptionsItem :label="$t('page.clazz.common.currentGrade')">
              {{ clazz.currentGradeName ?? '—' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.timeStatus')">
              <ClazzStatusTag :time-status="clazz.timeStatus" />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.resolvedTerm')">
              <!-- 必须显示：它回答「为什么显示这个年级」 -->
              <Space>
                <span>{{ clazz.resolvedTermName ?? '—' }}</span>
                <ClazzIdText :value="clazz.resolvedTermId" />
              </Space>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.campusStage')">
              {{ clazz.campusStage ?? '—' }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.clazz.listDetail.effectiveRange')"
            >
              <!-- 结束学期为空 ⇒ 服务端下发 null ⇒ 显示「未定」，不用哨兵日期 -->
              <Space class="kmp-tabular">
                <span>{{ effectiveRange.from }}</span>
                <span>~</span>
                <span>{{ effectiveRange.to }}</span>
              </Space>
              <div class="text-muted-foreground text-xs">
                {{ $t('page.clazz.listDetail.effectiveHint') }}
              </div>
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.clazz.status.GRADUATION_WARNING')"
            >
              <ClazzStatusTag
                :graduation-warning="clazz.graduationWarning"
                :graduation-warning-text="clazz.graduationWarningText"
              />
              <span v-if="!clazz.graduationWarning">—</span>
            </DescriptionsItem>
          </Descriptions>

          <div class="text-muted-foreground mt-3 flex flex-col gap-1 text-xs">
            <span>{{ $t('page.clazz.listDetail.deriveRule') }}</span>
            <span>{{ $t('page.clazz.listDetail.displayNameRule') }}</span>
            <span>{{ $t('page.clazz.listDetail.timeStatusHint') }}</span>
          </div>
        </section>

        <!--
          任课教师区块（**F4-A，真数据**）：数据源 `GET /api/staffing/clazzes/{clazzId}/teachings`
          （`staff:teaching:read`），只含生效中的任教段；分配 / 解除任教走 staffing 的既有写端点。
          它与下面的"学生名册"区块**必须分开**：原来一个 Card 同时装两个占位，
          现在一半真一半假会让占位说明失去语义（用户看不出哪半没做）。
        -->
        <ClazzTeachingStaffCard class="mt-4" :clazz-id="clazzId" />

        <!--
          学生名册区块（**F4-B，真数据**）：数据源 `GET /api/enrollment/clazzes/{clazzId}/roster`
          （`enroll:roster:read`，P3-S5b 交付；**班级维度**的码，与 `enroll:student:read` 刻意分开）。
          占位期"不得显示当前人数"的禁令已解除：P3-S6（2026-10-11）把真实的 `EnrollmentPort`
          接上后，名册与结班守卫用的是同一个口径。
          ⚠️ 主班 / 辅助班计数**分别显示**（`primaryCount` / `auxiliaryCount` 永不合并），
          且**不显示容量占用**——本端点契约里没有容量，也不该由前端自己算。
        -->
        <ClazzRosterCard
          v-if="clazz.clazzId === clazzId"
          :key="clazzId"
          class="mt-4"
          :clazz-id="clazzId"
          :campus-id="clazz.campusId"
          :campus-name="clazz.campusName"
        />
      </template>

      <Empty
        v-else-if="!loading"
        :description="$t('page.clazz.common.empty')"
      />
    </Spin>

    <Drawer
      v-model:open="reviseOpen"
      :title="$t('page.clazz.listDetail.reviseTitle')"
      :size="600"
    >
      <Alert
        class="mb-3"
        show-icon
        type="info"
        :message="$t('page.clazz.listDetail.frozenHint')"
      />

      <Form
        ref="reviseFormRef"
        :label-col="{ span: 7 }"
        :model="reviseForm"
        :wrapper-col="{ span: 17 }"
      >
        <FormItem
          :label="$t('page.clazz.common.name')"
          name="name"
          :rules="[
            {
              message: $t('page.clazz.listDetail.form.nameRequired'),
              required: true,
            },
          ]"
        >
          <Input v-model:value="reviseForm.name" :maxlength="64" show-count />
        </FormItem>

        <FormItem :label="$t('page.clazz.common.capacity')" name="capacity">
          <InputNumber
            v-model:value="reviseForm.capacity"
            :max="999"
            :min="1"
            :precision="0"
            style="width: 100%"
          />
        </FormItem>
        <FormItem :wrapper-col="{ offset: 7, span: 17 }">
          <Checkbox v-model:checked="reviseForm.clearCapacity">
            {{ $t('page.clazz.listDetail.form.clearCapacity') }}
          </Checkbox>
        </FormItem>

        <FormItem :label="$t('page.clazz.common.endTerm')" name="endTermId">
          <Select
            v-model:value="reviseForm.endTermId"
            :allow-clear="true"
            :options="termOptions"
            :placeholder="$t('page.clazz.common.longTerm')"
          />
        </FormItem>
        <FormItem :wrapper-col="{ offset: 7, span: 17 }">
          <Checkbox v-model:checked="reviseForm.clearEndTermId">
            {{ $t('page.clazz.listDetail.form.clearEndTerm') }}
          </Checkbox>
        </FormItem>

        <!-- 非升级制才有静态年级；升级制的年级由系统派生，不存在这个输入项 -->
        <FormItem
          v-if="clazz?.clazzType === 'NON_PROMOTION'"
          :label="$t('page.clazz.common.gradeLevel')"
          name="gradeLevel"
        >
          <Select
            v-if="gradeOptions.length > 0"
            v-model:value="reviseForm.gradeLevel"
            :allow-clear="true"
            :options="gradeOptions"
          />
          <Input
            v-else
            v-model:value="reviseForm.gradeLevel"
            :maxlength="32"
            :placeholder="$t('page.clazz.list.form.gradeLevelFreeText')"
            show-count
          />
        </FormItem>
        <FormItem
          v-if="clazz?.clazzType === 'NON_PROMOTION'"
          :wrapper-col="{ offset: 7, span: 17 }"
        >
          <Checkbox v-model:checked="reviseForm.clearGradeLevel">
            {{ $t('page.clazz.listDetail.form.clearGradeLevel') }}
          </Checkbox>
        </FormItem>

        <!-- 四个建设期事实：置灰，且不进 payload -->
        <FormItem :wrapper-col="{ offset: 7, span: 17 }">
          <div class="text-muted-foreground text-xs">
            {{ $t('page.clazz.listDetail.frozenTitle') }}
          </div>
        </FormItem>
        <FormItem :label="$t('page.clazz.list.filters.campus')">
          {{ currentCampus.campusName }}
        </FormItem>
        <FormItem :label="$t('page.clazz.list.filters.clazzType')">
          <Select
            :options="clazzTypeOptions"
            :value="clazz?.clazzType"
            disabled
          />
        </FormItem>
        <FormItem
          v-if="clazz?.clazzType === 'PROMOTION'"
          :label="$t('page.clazz.common.startGradeLevel')"
        >
          <Select
            :options="gradeOptions"
            :value="clazz?.startGradeLevel"
            disabled
          />
        </FormItem>
        <FormItem :label="$t('page.clazz.common.startTerm')">
          <Select :options="termOptions" :value="clazz?.startTermId" disabled />
        </FormItem>

        <FormItem
          :label="$t('page.clazz.common.reason')"
          name="reason"
          :rules="[
            {
              message: $t('page.clazz.listDetail.form.reasonRequired'),
              required: true,
            },
          ]"
        >
          <Input.TextArea v-model:value="reviseForm.reason" :rows="3" />
        </FormItem>
      </Form>

      <template #footer>
        <Space>
          <Button @click="reviseOpen = false">
            {{ $t('page.clazz.common.cancel') }}
          </Button>
          <Button :loading="revising" type="primary" @click="submitRevise">
            {{ $t('page.clazz.common.save') }}
          </Button>
        </Space>
      </template>
    </Drawer>

    <Modal
      v-model:open="closeOpen"
      :confirm-loading="closing"
      :ok-text="$t('page.clazz.common.confirm')"
      :title="$t('page.clazz.listDetail.closeTitle')"
      @ok="submitClose"
    >
      <p v-if="clazz" class="font-medium">{{ clazz.displayName }}</p>
      <Alert
        v-if="!(closeForm.endTermId ?? clazz?.endTermId)"
        class="mb-3"
        show-icon
        type="warning"
        :message="$t('page.clazz.common.longTermCloseWarning')"
      />
      <Form :label-col="{ span: 8 }" :wrapper-col="{ span: 16 }">
        <FormItem :label="$t('page.clazz.common.endTerm')">
          <Select
            v-model:value="closeForm.endTermId"
            :allow-clear="true"
            :options="termOptions"
            :placeholder="$t('page.clazz.common.longTerm')"
          />
        </FormItem>
        <FormItem :label="$t('page.clazz.listDetail.closeDate')">
          <DatePicker
            v-model:value="closeForm.closeDate"
            format="YYYY-MM-DD"
            style="width: 100%"
          />
          <div class="text-muted-foreground text-xs">
            {{ $t('page.clazz.common.closeDateHint') }}
          </div>
        </FormItem>
        <FormItem :label="$t('page.clazz.common.reason')">
          <Input.TextArea v-model:value="closeForm.reason" :rows="2" />
        </FormItem>
      </Form>
    </Modal>

    <Modal
      v-model:open="reopenOpen"
      :confirm-loading="reopening"
      :ok-text="$t('page.clazz.common.confirm')"
      :title="$t('page.clazz.listDetail.reopenTitle')"
      @ok="submitReopen"
    >
      <p v-if="clazz" class="font-medium">{{ clazz.displayName }}</p>
      <Alert
        class="mb-3"
        show-icon
        type="info"
        :message="$t('page.clazz.common.reopenHint')"
      />
      <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
        <FormItem :label="$t('page.clazz.common.reason')">
          <Input.TextArea v-model:value="reopenReason" :rows="2" />
        </FormItem>
      </Form>
    </Modal>
  </div>
</template>

<style scoped>
.kmp-control-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.kmp-panel {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
  padding: 16px;
}
</style>
