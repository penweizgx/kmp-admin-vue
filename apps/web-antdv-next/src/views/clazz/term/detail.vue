<script lang="ts" setup>
import type { FormInstance } from 'antdv-next';
import type { Dayjs } from 'dayjs';

import type {
  AcademicTermDetailView,
  AcademicTermReviseRequest,
} from '#/api/clazz';

import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert,
  AutoComplete,
  Button,
  DatePicker,
  Descriptions,
  DescriptionsItem,
  Drawer,
  Empty,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Result,
  Space,
  Spin,
  Tooltip,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  buildTermReviseRequest,
  collectYearCandidates,
  enumLabel,
  getAcademicTermApi,
  listAcademicTermsApi,
  promotionYearRangeValid,
  reviseAcademicTermApi,
  termReviseNeedsConfirm,
} from '#/api/clazz';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import ClazzIdText from '../components/id-text.vue';
import ClazzStatusTag from '../components/status-tag.vue';
import {
  applyFieldErrors,
  describeClazzError,
  extractReinterpretCount,
  extractVersionConflict,
} from '../utils/form-errors';

defineOptions({ name: 'ClazzTermDetailPage' });

const termTypeLabels: Record<string, string> = {
  FREE: $t('page.clazz.term.field.typeFree'),
  PROMOTION: $t('page.clazz.term.field.typePromotion'),
};

function timeStatusTone(status?: string) {
  if (status === 'ACTIVE') return 'success';
  if (status === 'PLANNED') return 'info';
  return 'neutral';
}

function timeStatusLabel(status?: string) {
  if (status === 'ACTIVE') return $t('page.clazz.status.TIME_ACTIVE');
  if (status === 'PLANNED') return $t('page.clazz.status.TIME_PLANNED');
  if (status === 'ENDED') return $t('page.clazz.status.TIME_ENDED');
  return status ?? '—';
}

interface TermReviseFormState {
  fromDate: Dayjs | null;
  name: string;
  reason: string;
  toDate: Dayjs | null;
  /** 学年是「输入 + 候选下拉」：表单内保持字符串，提交前解析成 number。 */
  year: string;
}

const route = useRoute();
const router = useRouter();
const currentCampus = useCampusStore();
const access = useClazzAccess();

const term = ref<AcademicTermDetailView | null>(null);
const loading = ref(false);
const notFound = ref(false);

const reviseOpen = ref(false);
const revising = ref(false);
const reviseFormRef = ref<FormInstance | null>(null);
const reviseForm = reactive<TermReviseFormState>({
  fromDate: null,
  name: '',
  reason: '',
  toDate: null,
  year: '',
});

/** 学年候选（可用集合的现有 year 倒序 ∪ 推定值）：一律取服务端回显。 */
const yearCandidates = ref<number[]>([]);

/** 「重解释历史」确认框状态；确认后带 `confirmReinterpretHistory` **用同一 commandId** 重发。 */
const confirmOpen = ref(false);
const affectedClazzCount = ref<null | number>(null);
const pendingCommandId = ref<null | string>(null);
const pendingDiff = ref<string>('');

const termId = computed(() => {
  const value = route.params.termId;
  if (typeof value === 'string') return value;
  return Array.isArray(value) ? (value[0] ?? '') : '';
});

const yearOptions = computed(() =>
  yearCandidates.value.map((year) => ({
    label: String(year),
    value: String(year),
  })),
);

const referencedCount = computed(() => term.value?.referencedByClazzCount ?? 0);

const referencedText = computed(() =>
  term.value?.referencedByClazz
    ? $t('page.clazz.term.referenced', { count: referencedCount.value })
    : $t('page.clazz.term.notReferenced'),
);

function calendarDate(value: Dayjs | null | undefined): string | undefined {
  return value ? value.format('YYYY-MM-DD') : undefined;
}

function parsedYear(raw: string): null | number {
  const value = raw.trim();
  if (!value) return null;
  return /^\d{4}$/.test(value) ? Number(value) : null;
}

async function loadTerm(): Promise<void> {
  // T2 需要 org:term:read：缺码时不发请求（后端会回 403 红 toast，本页还会渲染成
  // "暂无数据"，把权限不足显示成数据为空）
  if (!access.canReadTerm.value) {
    term.value = null;
    notFound.value = false;
    loading.value = false;
    return;
  }
  if (!termId.value) {
    notFound.value = true;
    return;
  }

  loading.value = true;
  notFound.value = false;
  try {
    const result = await getAcademicTermApi(termId.value);
    term.value =
      result.campusId === null || result.campusId === currentCampus.campusId
        ? result
        : null;
    notFound.value = !term.value;
  } catch (error) {
    notFound.value = true;
    const body = pickApiResponse(error);
    if (body?.code !== 20_004) {
      // 非「学期不存在」的错误也要让人看见原因
      message.error(resolveErrorMessage(body?.code, body?.msg));
    }
  } finally {
    loading.value = false;
  }
}

/**
 * 学年候选：该学期所属 scope 的可用集合（校区级 ∪ 租户级）。
 *
 * ⚠️ 这也是一次 T1 请求 ⇒ 与详情同受 `org:term:read` 门控（缺码时同样不发）。
 */
async function loadYearCandidates(campusId: null | string): Promise<void> {
  if (!access.canReadTerm.value) {
    yearCandidates.value = [];
    return;
  }
  try {
    const result = await listAcademicTermsApi({
      campusId: campusId ?? undefined,
      size: 200,
    });
    yearCandidates.value = collectYearCandidates(
      result.items,
      result.items.find((item) => typeof item.suggestedYear === 'number')
        ?.suggestedYear,
    );
  } catch {
    yearCandidates.value = [];
  }
}

function openRevise(): void {
  // 按钮已按 canManageTerm 禁用 + tooltip；函数入口再兜底一次
  if (
    !access.canManageTerm.value ||
    term.value?.campusId !== currentCampus.campusId
  )
    return;
  const current = term.value;
  if (!current) return;

  reviseForm.name = current.name;
  reviseForm.fromDate = dayjs(current.fromDate);
  reviseForm.toDate = dayjs(current.toDate);
  reviseForm.reason = '';
  reviseForm.year =
    typeof current.year === 'number' ? String(current.year) : '';
  pendingCommandId.value = null;
  pendingDiff.value = '';
  reviseOpen.value = true;
  void loadYearCandidates(current.campusId);
}

/** 推定值只是"系统认为该填什么"的提示，点一下才落到表单，绝不自动覆盖。 */
function useSuggestedYear(): void {
  const suggested = term.value?.suggestedYear;
  if (typeof suggested === 'number') {
    reviseForm.year = String(suggested);
  }
}

interface RevisePlan {
  changed: { boundary: boolean; name: boolean; year: boolean };
  hasChange: boolean;
  request: AcademicTermReviseRequest;
}

function buildRevisePlan(commandId: string): null | RevisePlan {
  const current = term.value;
  if (!current) return null;

  const plan = buildTermReviseRequest(
    {
      fromDate: current.fromDate,
      name: current.name,
      toDate: current.toDate,
      year: current.year,
    },
    {
      commandId,
      expectedVersion: current.version,
      fromDate: calendarDate(reviseForm.fromDate),
      name: reviseForm.name.trim(),
      reason: reviseForm.reason.trim(),
      toDate: calendarDate(reviseForm.toDate),
      year: parsedYear(reviseForm.year),
    },
  );
  return plan;
}

function describeDiff(plan: RevisePlan): string {
  const current = term.value;
  if (!current) return '';
  const parts: string[] = [];
  if (plan.changed.year) {
    parts.push(
      `${$t('page.clazz.common.year')}: ${current.year ?? '—'} → ${reviseForm.year.trim() || '—'}`,
    );
  }
  if (plan.changed.boundary) {
    parts.push(
      `${$t('page.clazz.term.fromDate')}: ${current.fromDate} → ${calendarDate(reviseForm.fromDate) ?? '—'}`,
      `${$t('page.clazz.term.toDate')}: ${current.toDate} → ${calendarDate(reviseForm.toDate) ?? '—'}`,
    );
  }
  return parts.join('；');
}

async function sendRevise(
  commandId: string,
  confirmReinterpretHistory: boolean,
): Promise<void> {
  const current = term.value;
  if (!current) return;

  const plan = buildRevisePlan(commandId);
  if (!plan) return;
  if (confirmReinterpretHistory) {
    plan.request.confirmReinterpretHistory = true;
  }

  revising.value = true;
  try {
    await reviseAcademicTermApi(current.termId, plan.request);
    message.success($t('page.clazz.term.message.reviseSuccess'));
    confirmOpen.value = false;
    reviseOpen.value = false;
    pendingCommandId.value = null;
    // 改 year / 日期会重排旧、新两个分组的 ordinalInYear ⇒ 必须回读，不沿用本地旧值
    await loadTerm();
  } catch (error) {
    if (
      applyFieldErrors(reviseFormRef.value, error, {
        fromDate: 'fromDate',
        name: 'name',
        reason: 'reason',
        toDate: 'toDate',
        year: 'year',
      })
    ) {
      return;
    }

    const versionConflict = extractVersionConflict(error);
    if (versionConflict) {
      if (term.value) {
        term.value = {
          ...term.value,
          version: versionConflict.currentVersion ?? term.value.version,
        };
      }
      message.warning($t('page.clazz.term.form.versionConflict'));
      return;
    }

    // 兜底：忘记带 confirmReinterpretHistory 时后端 90001 并回显影响面 ⇒ 弹同一个确认框
    if (!confirmReinterpretHistory) {
      const count = extractReinterpretCount(error);
      if (count !== undefined) {
        affectedClazzCount.value = count;
        pendingCommandId.value = commandId;
        pendingDiff.value = describeDiff(plan);
        confirmOpen.value = true;
        return;
      }
    }

    const described = describeClazzError(error, {
      idempotencyConflict: $t('page.clazz.term.form.idempotencyConflict'),
      paramInvalid: $t('page.clazz.term.form.paramInvalid'),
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

async function submitRevise(): Promise<void> {
  if (
    !access.canManageTerm.value ||
    term.value?.campusId !== currentCampus.campusId
  )
    return;
  const current = term.value;
  if (!current) return;

  try {
    await reviseFormRef.value?.validate();
  } catch {
    return;
  }

  const reason = reviseForm.reason.trim();
  if (!reason) {
    message.warning($t('page.clazz.term.form.reasonRequired'));
    return;
  }

  const fromDate = calendarDate(reviseForm.fromDate);
  const toDate = calendarDate(reviseForm.toDate);
  if (!fromDate || !toDate) {
    message.warning($t('page.clazz.term.form.dateRequired'));
    return;
  }
  if (fromDate > toDate) {
    message.warning($t('page.clazz.term.form.dateOrder'));
    return;
  }

  if (current.termType === 'PROMOTION') {
    const year = parsedYear(reviseForm.year);
    if (reviseForm.year.trim() && year === null) {
      message.warning($t('page.clazz.term.form.yearRange'));
      return;
    }
    if (year !== null && !promotionYearRangeValid(year, fromDate, toDate)) {
      message.warning($t('page.clazz.term.form.yearRange'));
      return;
    }
  }

  const commandId = crypto.randomUUID();
  const plan = buildRevisePlan(commandId);
  if (!plan) return;
  if (!plan.hasChange) {
    message.warning($t('page.clazz.term.form.noChange'));
    return;
  }

  // 改已引用学期的 year / 边界：**必须先弹确认框**，确认后带 confirmReinterpretHistory 重发
  if (termReviseNeedsConfirm(current.referencedByClazz, plan.changed)) {
    affectedClazzCount.value = current.referencedByClazzCount;
    pendingCommandId.value = commandId;
    pendingDiff.value = describeDiff(plan);
    confirmOpen.value = true;
    return;
  }

  await sendRevise(commandId, false);
}

async function confirmReinterpret(): Promise<void> {
  const commandId = pendingCommandId.value ?? crypto.randomUUID();
  await sendRevise(commandId, true);
}

function backToList(): void {
  void router.push('/clazz/term');
}

onMounted(() => {
  void loadTerm();
});
</script>

<template>
  <div class="kmp-clazz-term-detail p-5">
    <KmpPageHeader
      :subtitle="term ? `${term.fromDate} – ${term.toDate}` : undefined"
      :title="term?.name || $t('page.clazz.term.detailTitle')"
    >
      <template #actions>
        <KmpStatusPill
          v-if="term"
          :label="timeStatusLabel(term.timeStatus)"
          :tone="timeStatusTone(term.timeStatus)"
        />
        <Button @click="backToList">
          {{ $t('page.clazz.common.back') }}
        </Button>
        <Tooltip
          v-if="term?.campusId"
          :title="
            access.canManageTerm.value
              ? ''
              : $t('page.clazz.access.noPermission')
          "
        >
          <Button
            :disabled="!access.canManageTerm.value || !term"
            type="primary"
            @click="openRevise"
          >
            {{ $t('page.clazz.common.edit') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <!-- 缺读权限：不发 T2，整页改成警告 + 重试 / 返回列表 -->
    <Result
      v-if="!access.canReadTerm.value"
      status="warning"
      :title="$t('page.clazz.access.termDetailDenied')"
    >
      <template #extra>
        <Space>
          <Button type="primary" @click="loadTerm">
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
      :title="$t('page.clazz.term.error.notFound')"
    >
      <template #extra>
        <Button type="primary" @click="backToList">
          {{ $t('page.clazz.term.error.backToList') }}
        </Button>
      </template>
    </Result>

    <Spin v-else :spinning="loading" class="block">
      <template v-if="term">
        <!-- 学年一致性软提示：只提示，不隐藏、不禁用任何数据与操作 -->
        <Alert
          v-if="term.yearWarning"
          class="mb-3"
          :description="term.yearWarningText || undefined"
          :message="$t('page.clazz.status.YEAR_WARNING_FALLBACK')"
          show-icon
          type="warning"
        />

        <Alert
          v-if="term.referencedByClazz"
          class="mb-3"
          :message="referencedText"
          :description="$t('page.clazz.term.referencedHint')"
          show-icon
          type="info"
        />

        <section class="kmp-panel" data-testid="kmp-clazz-term-meta-panel">
          <Descriptions bordered :column="2" size="small">
            <DescriptionsItem label="学期 ID">
              <ClazzIdText :value="term.termId" />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.name')">
              {{ term.name }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.year')">
              <Space>
                <span class="kmp-tabular">{{ term.year ?? '—' }}</span>
                <KmpStatusPill
                  v-if="typeof term.suggestedYear === 'number'"
                  :label="`${$t('page.clazz.term.suggestedYear')}: ${term.suggestedYear}`"
                  tone="info"
                />
              </Space>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.term.ordinalInYear')">
              <!-- 纯序号、系统按 (scope, year) 内 fromDate 排定：只读回显，不给输入项 -->
              <Tooltip :title="$t('page.clazz.term.ordinalInYearHint')">
                <span class="kmp-tabular">{{ term.ordinalInYear ?? '—' }}</span>
              </Tooltip>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.term.termType')">
              {{ enumLabel(term.termType, termTypeLabels) }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.schemeVersion')">
              <span class="kmp-tabular">#{{ term.schemeVersion }}</span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.term.fromDate')">
              <span class="kmp-tabular">{{ term.fromDate }}</span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.term.toDate')">
              <span class="kmp-tabular">{{ term.toDate }}</span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.timeStatus')">
              <KmpStatusPill
                :label="timeStatusLabel(term.timeStatus)"
                :tone="timeStatusTone(term.timeStatus)"
              />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.term.scope')">
              {{
                term.campusId === null
                  ? $t('academic.tenant')
                  : $t('academic.campus', { id: term.campusId })
              }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.campus')">
              <ClazzIdText v-if="term.campusId" :value="term.campusId" />
              <span v-else>{{ $t('page.clazz.common.tenantLevel') }}</span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.common.version')">
              <ClazzIdText :value="term.version" />
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.term.referenced')">
              {{ referencedText }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('page.clazz.status.YEAR_WARNING')">
              <ClazzStatusTag
                :year-warning="term.yearWarning"
                :year-warning-text="term.yearWarningText"
              />
              <span v-if="!term.yearWarning">—</span>
            </DescriptionsItem>
          </Descriptions>
        </section>
      </template>

      <Empty
        v-else-if="!loading"
        :description="$t('page.clazz.common.empty')"
      />
    </Spin>

    <Drawer
      v-model:open="reviseOpen"
      :title="$t('page.clazz.term.reviseTitle')"
      :size="560"
    >
      <Alert
        v-if="term?.referencedByClazz"
        class="mb-3"
        :message="referencedText"
        :description="$t('page.clazz.term.referencedHint')"
        show-icon
        type="warning"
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
              message: $t('page.clazz.term.form.nameRequired'),
              required: true,
            },
          ]"
        >
          <Input v-model:value="reviseForm.name" :maxlength="64" show-count />
        </FormItem>

        <!-- 学年只有升级型有；可编辑，但被引用时改它会触发确认框 -->
        <FormItem
          v-if="term?.termType === 'PROMOTION'"
          :label="$t('page.clazz.common.year')"
          name="year"
        >
          <AutoComplete
            v-model:value="reviseForm.year"
            :options="yearOptions"
            :placeholder="$t('page.clazz.term.yearCandidates')"
          />
        </FormItem>
        <FormItem
          v-if="term?.termType === 'PROMOTION'"
          :wrapper-col="{ offset: 7, span: 17 }"
        >
          <Space direction="vertical" size="small">
            <div class="text-muted-foreground text-xs">
              {{ $t('page.clazz.term.yearHint') }}
            </div>
            <div
              v-if="typeof term?.suggestedYear === 'number'"
              class="flex items-center gap-2 text-xs"
            >
              <span>
                {{ $t('page.clazz.term.suggestedYear') }}:
                {{ term?.suggestedYear }}
              </span>
              <Button size="small" type="link" @click="useSuggestedYear">
                {{ $t('page.clazz.term.useSuggestedYear') }}
              </Button>
            </div>
            <div class="text-muted-foreground text-xs">
              {{ $t('page.clazz.term.yearRangeHint') }}
            </div>
            <div class="text-muted-foreground text-xs">
              {{ $t('page.clazz.term.ordinalInYearHint') }}
            </div>
          </Space>
        </FormItem>

        <FormItem :label="$t('page.clazz.term.fromDate')" name="fromDate">
          <DatePicker
            v-model:value="reviseForm.fromDate"
            :allow-clear="false"
            format="YYYY-MM-DD"
            style="width: 100%"
          />
        </FormItem>
        <FormItem :label="$t('page.clazz.term.toDate')" name="toDate">
          <DatePicker
            v-model:value="reviseForm.toDate"
            :allow-clear="false"
            format="YYYY-MM-DD"
            style="width: 100%"
          />
        </FormItem>

        <FormItem
          :label="$t('page.clazz.common.reason')"
          name="reason"
          :rules="[
            {
              message: $t('page.clazz.term.form.reasonRequired'),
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
      v-model:open="confirmOpen"
      :confirm-loading="revising"
      :ok-text="$t('page.clazz.common.confirm')"
      :title="$t('page.clazz.term.confirmReinterpretTitle')"
      @ok="confirmReinterpret"
    >
      <p>
        {{
          affectedClazzCount === null
            ? $t('page.clazz.term.confirmReinterpretUnknownCount')
            : $t('page.clazz.term.confirmReinterpretContent', {
                count: affectedClazzCount,
              })
        }}
      </p>
      <p v-if="pendingDiff" class="text-muted-foreground">{{ pendingDiff }}</p>
    </Modal>
  </div>
</template>

<style scoped>
.kmp-panel {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
  padding: 16px;
}
</style>
