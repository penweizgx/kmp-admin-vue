<script setup lang="ts">
import type { FormInstance } from 'antdv-next';

import type { ClazzType } from '#/api/clazz';

import { computed, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Drawer,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Select,
  Space,
} from 'antdv-next';

import {
  buildClazzCreateRequest,
  createClazzApi,
  gradeLevelOptions,
} from '#/api/clazz';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';

import { useAcademicTermOptions } from '../../composables/useAcademicTermOptions';
import { applyFieldErrors, describeClazzError } from '../../utils/form-errors';
import { toTermGroups } from '../../utils/term-options';
import {
  clazzTypeAvailability,
  endTermBeforeStart,
  endTermCandidates,
  startTermCandidates,
  validateClazzCreateForm,
} from '../page-logic';

interface ClazzCreateFormState {
  campusId: null | string;
  /** 校区选择组件透出的 `stage`：决定年级域与「能否建升级制」。 */
  campusStage: null | string;
  capacity: null | number;
  clazzType: ClazzType | null;
  endTermId: null | string;
  gradeLevel?: string;
  name: string;
  startGradeLevel: null | string;
  startTermId: null | string;
}

const emit = defineEmits<{ saved: [id: null | string] }>();

const clazzTypeOptions = [
  { label: $t('page.clazz.common.clazzTypePromotion'), value: 'PROMOTION' },
  {
    label: $t('page.clazz.common.clazzTypeNonPromotion'),
    value: 'NON_PROMOTION',
  },
];

/** 建班表单的本地拦截文案；用字面量 key 而不是拼字符串，保证 i18n 可静态分析。 */
const createFormMessages: Record<string, string> = {
  campusRequired: $t('page.clazz.list.form.campusRequired'),
  campusStageMissing: $t('page.clazz.list.form.campusStageMissing'),
  capacityInvalid: $t('page.clazz.list.form.capacityInvalid'),
  clazzTypeRequired: $t('page.clazz.list.form.clazzTypeRequired'),
  endTermOrder: $t('page.clazz.list.form.endTermOrder'),
  gradeLevelTooLong: $t('page.clazz.list.form.gradeLevelTooLong'),
  nameHasGradeWord: $t('page.clazz.list.form.nameHasGradeWord'),
  nameRequired: $t('page.clazz.list.form.nameRequired'),
  nameTooLong: $t('page.clazz.list.form.nameTooLong'),
  startGradeNotInStage: $t('page.clazz.list.form.startGradeNotInStage'),
  startGradeRequired: $t('page.clazz.list.form.startGradeRequired'),
  startTermMustBePromotion: $t('page.clazz.list.form.startTermMustBePromotion'),
  startTermRequired: $t('page.clazz.list.form.startTermRequired'),
  trainingNoPromotion: $t('page.clazz.list.form.trainingNoPromotion'),
};

const paramInvalidMessage = $t('page.clazz.list.form.paramInvalid');
const versionConflictMessage = $t('page.clazz.term.form.versionConflict');

const router = useRouter();
const currentCampus = useCampusStore();
const access = useClazzAccess();
const {
  terms: createTerms,
  load: loadTerms,
  clear: clearTerms,
} = useAcademicTermOptions();
const createOpen = ref(false);
const creating = ref(false);
const createFormRef = ref<FormInstance | null>(null);
const createForm = reactive<ClazzCreateFormState>({
  campusId: null,
  campusStage: null,
  capacity: null,
  clazzType: null,
  endTermId: null,
  gradeLevel: '',
  name: '',
  startGradeLevel: null,
  startTermId: null,
});
const createGradeOptions = computed(() =>
  gradeLevelOptions(createForm.campusStage),
);

const createTypeSelectable = computed(() =>
  clazzTypeAvailability(createForm.campusStage),
);

const createClazzTypeOptions = computed(() =>
  clazzTypeOptions.map((option) => ({
    ...option,
    disabled:
      option.value === 'PROMOTION' && !createTypeSelectable.value.PROMOTION,
  })),
);

const createStartTermOptions = computed(() =>
  toTermGroups(startTermCandidates(createTerms.value, createForm.clazzType)),
);
const createEndTermOptions = computed(() =>
  toTermGroups(endTermCandidates(createTerms.value)),
);
/** 升级制必须引用升级型学期；该校区没有升级型学期时页面要给出"先去建学期"的引导。 */
const createPromotionTermMissing = computed(
  () =>
    createForm.clazzType === 'PROMOTION' &&
    !createTerms.value.some((term) => term.termType === 'PROMOTION'),
);

function goCreateTerm(): void {
  void router.push('/clazz/term');
}

function openCreate(): void {
  // 按钮已按 canOpenClazz 禁用 + tooltip；函数入口再兜底一次，防止模板外的调用绕过
  if (!access.canOpenClazz.value) return;
  createForm.campusId = currentCampus.campusId;
  createForm.campusStage = currentCampus.stage || null;
  createForm.capacity = null;
  createForm.clazzType = null;
  createForm.endTermId = null;
  createForm.gradeLevel = '';
  createForm.name = '';
  createForm.startGradeLevel = null;
  createForm.startTermId = null;
  void loadTerms(currentCampus.campusId);
  createOpen.value = true;
}

// 切换类型必须清空已选起始学期：残留一个自由型学期会被后端 90001 拒
watch(
  () => createForm.clazzType,
  (next, previous) => {
    if (next === previous) return;
    createForm.startTermId = null;
    if (next !== 'PROMOTION') createForm.startGradeLevel = null;
  },
);

async function submitCreate(): Promise<void> {
  if (!access.canOpenClazz.value) return;
  try {
    await createFormRef.value?.validate();
  } catch {
    return;
  }

  const startTerm = createTerms.value.find(
    (term) => term.termId === createForm.startTermId,
  );
  const issue = validateClazzCreateForm({
    campusId: createForm.campusId,
    campusStage: createForm.campusStage,
    capacity: createForm.capacity,
    clazzType: createForm.clazzType,
    endTermBeforeStart: endTermBeforeStart(
      createTerms.value,
      createForm.startTermId,
      createForm.endTermId,
    ),
    endTermId: createForm.endTermId,
    gradeLevel: createForm.gradeLevel,
    name: createForm.name,
    startGradeLevel: createForm.startGradeLevel,
    startTermId: createForm.startTermId,
    startTermType: startTerm?.termType ?? null,
  });
  if (issue) {
    message.warning(createFormMessages[issue.messageKey] ?? issue.messageKey);
    return;
  }
  if (
    !createForm.campusId ||
    !createForm.clazzType ||
    !createForm.startTermId
  ) {
    return;
  }

  const gradeLevel = (createForm.gradeLevel ?? '').trim();
  creating.value = true;
  try {
    const accepted = await createClazzApi(
      buildClazzCreateRequest({
        campusId: createForm.campusId,
        capacity: createForm.capacity,
        clazzType: createForm.clazzType,
        commandId: crypto.randomUUID(),
        endTermId: createForm.endTermId ?? undefined,
        gradeLevel:
          createForm.clazzType === 'NON_PROMOTION' && gradeLevel
            ? gradeLevel
            : undefined,
        name: createForm.name.trim(),
        startGradeLevel:
          createForm.clazzType === 'PROMOTION'
            ? (createForm.startGradeLevel ?? undefined)
            : undefined,
        startTermId: createForm.startTermId,
      }),
    );
    message.success($t('page.clazz.list.message.createSuccess'));
    createOpen.value = false;
    emit('saved', accepted?.aggregateId ?? null);
  } catch (error) {
    if (
      applyFieldErrors(createFormRef.value, error, {
        campusId: 'campusId',
        capacity: 'capacity',
        clazzType: 'clazzType',
        endTermId: 'endTermId',
        gradeLevel: 'gradeLevel',
        name: 'name',
        startGradeLevel: 'startGradeLevel',
        startTermId: 'startTermId',
      })
    ) {
      return;
    }
    const described = describeClazzError(error, {
      idempotencyConflict: $t('page.clazz.term.form.idempotencyConflict'),
      paramInvalid: paramInvalidMessage,
      versionConflict: versionConflictMessage,
    });
    if (described) {
      message.error(described);
      return;
    }
    const body = pickApiResponse(error);
    message.error(resolveErrorMessage(body?.code, body?.msg));
  } finally {
    creating.value = false;
  }
}

watch(
  createOpen,
  (open) => {
    if (!open) clearTerms();
  },
  { flush: 'sync' },
);
defineExpose({ open: openCreate });
</script>

<template>
  <Drawer
    v-model:open="createOpen"
    :title="$t('page.clazz.list.createTitle')"
    :size="600"
  >
    <!-- 建班必须引用学期：没有学期就引导去学期页，不报错也不静默失败 -->
    <Alert
      v-if="createForm.campusId && createTerms.length === 0"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.clazz.list.warning.noTerm')"
    >
      <template #action>
        <Button size="small" @click="goCreateTerm">
          {{ $t('page.clazz.common.goCreateTerm') }}
        </Button>
      </template>
    </Alert>
    <Alert
      v-else-if="createPromotionTermMissing"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.clazz.list.warning.noPromotionTerm')"
    >
      <template #action>
        <Button size="small" @click="goCreateTerm">
          {{ $t('page.clazz.common.goCreateTerm') }}
        </Button>
      </template>
    </Alert>

    <Form
      ref="createFormRef"
      :label-col="{ span: 7 }"
      :model="createForm"
      :wrapper-col="{ span: 17 }"
    >
      <FormItem
        :label="$t('page.clazz.list.filters.clazzType')"
        name="clazzType"
        :rules="[
          {
            message: $t('page.clazz.list.form.clazzTypeRequired'),
            required: true,
          },
        ]"
      >
        <!-- 培训机构校区（stage = TRAINING）没有年级域 ⇒ 升级制选项禁用 -->
        <Select
          v-model:value="createForm.clazzType"
          :options="createClazzTypeOptions"
        />
      </FormItem>
      <FormItem
        v-if="createForm.campusStage && !createTypeSelectable.PROMOTION"
        :wrapper-col="{ offset: 7, span: 17 }"
      >
        <div class="text-muted-foreground text-xs">
          {{ $t('page.clazz.list.form.trainingNoPromotion') }}
        </div>
      </FormItem>

      <FormItem
        :label="$t('page.clazz.common.name')"
        name="name"
        :rules="[
          {
            message: $t('page.clazz.list.form.nameRequired'),
            required: true,
          },
        ]"
      >
        <Input v-model:value="createForm.name" :maxlength="64" show-count />
      </FormItem>

      <!-- 升级制：年级域下拉；名称不得含年级词（本地词表按校区学段拦截） -->
      <FormItem
        v-if="createForm.clazzType === 'PROMOTION'"
        :label="$t('page.clazz.common.startGradeLevel')"
        name="startGradeLevel"
        :rules="[
          {
            message: $t('page.clazz.list.form.startGradeRequired'),
            required: true,
          },
        ]"
      >
        <Select
          v-model:value="createForm.startGradeLevel"
          :options="createGradeOptions"
        />
      </FormItem>

      <!-- 非升级制：学校类是年级域下拉，培训机构是自由文本（可留空、≤32 字符） -->
      <FormItem
        v-else-if="createForm.clazzType === 'NON_PROMOTION'"
        :label="$t('page.clazz.common.gradeLevel')"
        name="gradeLevel"
      >
        <Select
          v-if="createGradeOptions.length > 0"
          v-model:value="createForm.gradeLevel"
          :allow-clear="true"
          :options="createGradeOptions"
        />
        <Input
          v-else
          v-model:value="createForm.gradeLevel"
          :maxlength="32"
          :placeholder="$t('page.clazz.list.form.gradeLevelFreeText')"
          show-count
        />
      </FormItem>

      <FormItem
        :label="$t('page.clazz.common.startTerm')"
        name="startTermId"
        :rules="[
          {
            message: $t('page.clazz.list.form.startTermRequired'),
            required: true,
          },
        ]"
      >
        <Select
          v-model:value="createForm.startTermId"
          :options="createStartTermOptions"
        />
      </FormItem>

      <FormItem :label="$t('page.clazz.common.endTerm')" name="endTermId">
        <Select
          v-model:value="createForm.endTermId"
          :allow-clear="true"
          :options="createEndTermOptions"
          :placeholder="$t('page.clazz.common.longTerm')"
        />
      </FormItem>

      <FormItem :label="$t('page.clazz.common.capacity')" name="capacity">
        <InputNumber
          v-model:value="createForm.capacity"
          :max="999"
          :min="1"
          :placeholder="$t('page.clazz.common.unset')"
          :precision="0"
          class="w-full"
        />
      </FormItem>

      <FormItem :wrapper-col="{ offset: 7, span: 17 }">
        <!-- 班级没有任何日期字段：时间一律选学期，没有"升级"这一操作 -->
        <div class="text-muted-foreground text-xs">
          {{ $t('page.clazz.listDetail.effectiveHint') }}
        </div>
        <div class="text-muted-foreground text-xs">
          {{ $t('page.clazz.listDetail.deriveRule') }}
        </div>
      </FormItem>
    </Form>

    <template #footer>
      <Space>
        <Button @click="createOpen = false">
          {{ $t('page.clazz.common.cancel') }}
        </Button>
        <Button :loading="creating" type="primary" @click="submitCreate">
          {{ $t('page.clazz.common.save') }}
        </Button>
      </Space>
    </template>
  </Drawer>
</template>
