<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { EmployeeView, TeachingAssignmentView } from '#/api/employee';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  DatePicker,
  Form,
  FormItem,
  message,
  Modal,
  Select,
  Tag,
} from 'antdv-next';
import dayjs from 'dayjs';

import { assignTeachingApi, releaseTeachingApi } from '#/api/employee';
import { describeEmployeeError, TEACHING_TYPES } from '#/api/employee-utils';
import {
  findOpenTeaching,
  formatCampusName,
  formatClazzName,
  resolveTeachingTypeLabel,
  teachingReleaseOutcome,
} from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';
import { useDictStore } from '#/store/dict';

import ClazzSelect from './clazz-select.vue';

/** 管理员工任教分配与解除；日期和开放段约束在提交前预检。 */
const props = defineProps<{
  employee: EmployeeView | null;
  mode: 'assign' | 'release';
  open: boolean;
  /** 解除任教时必须给出目标段（同一班级同类型只有一条开放段）。 */
  teaching?: null | TeachingAssignmentView;
}>();

const emit = defineEmits<{
  saved: [recordedEvents: number];
  'update:open': [boolean];
}>();

const access = useEmployeeAccess();
const clazzId = ref<null | string>(null);
const type = ref<string>('HEAD_TEACHER');
const fromDate = ref<Dayjs | null>(dayjs());
const releasedEndDate = ref<Dayjs | null>(null);
const submitting = ref(false);
const actionError = ref<null | string>(null);

const dictStore = useDictStore();

const typeOptions = computed(() =>
  TEACHING_TYPES.map((item) => ({
    label: dictStore.getLabel(
      'teaching_type',
      item,
      resolveTeachingTypeLabel(item),
    ),
    value: item,
  })),
);

/** 本地预检：该员工在该班级是否已有**同类型**的开放段（精确，见文件头）。 */
const conflict = computed(() =>
  props.mode === 'assign'
    ? findOpenTeaching(props.employee?.teachings, clazzId.value, type.value)
    : null,
);

const target = computed(() => props.teaching ?? null);

const releaseOutcome = computed(() =>
  teachingReleaseOutcome(
    target.value?.fromDate,
    releasedEndDate.value ? releasedEndDate.value.format('YYYY-MM-DD') : null,
  ),
);

const canSubmit = computed(() => {
  if (props.mode === 'assign') {
    return Boolean(clazzId.value) && Boolean(fromDate.value) && !conflict.value;
  }
  // 解除任教：目标段必须有；`releasedEndDate` 可留空（缺省 = 昨天）
  return Boolean(target.value);
});

watch(
  () =>
    [
      props.open,
      props.mode,
      props.employee?.employeeId,
      props.teaching,
    ] as const,
  ([open]) => {
    if (!open) return;
    actionError.value = null;
    clazzId.value = props.teaching?.clazzId ?? null;
    type.value = props.teaching?.type ?? 'HEAD_TEACHER';
    fromDate.value = props.teaching?.fromDate
      ? dayjs(props.teaching.fromDate)
      : dayjs();
    releasedEndDate.value = null;
  },
  { immediate: true },
);

function close() {
  emit('update:open', false);
}

async function submit() {
  const employee = props.employee;
  if (!employee) return;
  submitting.value = true;
  actionError.value = null;
  try {
    const receipt =
      props.mode === 'assign'
        ? await assignTeachingApi(employee.employeeId, {
            clazzId: clazzId.value ?? '',
            fromDate: fromDate.value?.format('YYYY-MM-DD') ?? '',
            type: type.value as TeachingAssignmentView['type'],
          })
        : await releaseTeachingApi(employee.employeeId, {
            clazzId: target.value?.clazzId ?? '',
            ...(releasedEndDate.value
              ? { releasedEndDate: releasedEndDate.value.format('YYYY-MM-DD') }
              : {}),
            type: (target.value?.type ??
              'TEACHER') as TeachingAssignmentView['type'],
          });
    message.success(
      receipt.recordedEvents > 0
        ? $t(
            props.mode === 'assign'
              ? 'page.staffing.employee.teaching.assignSuccess'
              : 'page.staffing.employee.teaching.releaseSuccess',
          )
        : $t(
            props.mode === 'assign'
              ? 'page.staffing.employee.teaching.assignNoChange'
              : 'page.staffing.employee.teaching.releaseNoChange',
          ),
    );
    emit('saved', receipt.recordedEvents);
    close();
  } catch (error) {
    actionError.value = describeEmployeeError(error).message;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Modal
    :cancel-text="$t('page.staffing.employee.common.cancel')"
    :confirm-loading="submitting"
    :ok-button-props="{ disabled: !canSubmit }"
    :ok-text="
      $t(
        mode === 'assign'
          ? 'page.staffing.employee.teaching.assignSubmit'
          : 'page.staffing.employee.teaching.releaseSubmit',
      )
    "
    :open="open"
    :title="
      $t(
        mode === 'assign'
          ? 'page.staffing.employee.teaching.assignTitle'
          : 'page.staffing.employee.teaching.releaseTitle',
      )
    "
    @cancel="close"
    @ok="submit"
  >
    <p v-if="employee" class="font-medium">
      {{ employee.name }}（{{ employee.employeeId }}）
    </p>

    <!-- 分配任教 -->
    <template v-if="mode === 'assign'">
      <Alert
        class="my-3"
        :message="$t('page.staffing.employee.teaching.assignHint')"
        show-icon
        type="info"
      />
      <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
        <FormItem :label="$t('page.staffing.employee.teaching.clazz')" required>
          <ClazzSelect v-model="clazzId" />
        </FormItem>
        <FormItem :label="$t('page.staffing.employee.teaching.type')" required>
          <Select v-model:value="type" :options="typeOptions" class="w-full" />
        </FormItem>
        <FormItem
          :label="$t('page.staffing.employee.teaching.fromDate')"
          required
        >
          <DatePicker v-model:value="fromDate" class="w-full" />
        </FormItem>
      </Form>

      <Alert
        v-if="conflict"
        class="mt-3"
        :description="
          $t('page.staffing.employee.teaching.conflictDetail', {
            clazz: formatClazzName(conflict),
            type: resolveTeachingTypeLabel(conflict.type, conflict.typeName),
            from: conflict.fromDate,
          })
        "
        :message="$t('page.staffing.employee.teaching.conflict')"
        show-icon
        type="warning"
      />
      <Alert
        v-if="!access.canAssignTeaching"
        class="mt-3"
        :message="$t('page.staffing.employee.teaching.noAssignPermission')"
        show-icon
        type="warning"
      />
    </template>

    <!-- 解除任教 -->
    <template v-else>
      <Alert
        class="my-3"
        :description="$t('page.staffing.employee.teaching.releaseHintDetail')"
        :message="$t('page.staffing.employee.teaching.releaseHint')"
        show-icon
        type="warning"
      />
      <div v-if="target" class="mb-3">
        <Tag color="blue">
          {{ resolveTeachingTypeLabel(target.type, target.typeName) }}
        </Tag>
        <span class="ml-2">{{ formatClazzName(target) }}</span>
        <span class="text-muted-foreground ml-2">
          {{ formatCampusName(target) }} · {{ target.fromDate }} ~
          {{ target.endDate ?? $t('page.staffing.employee.teaching.open') }}
        </span>
      </div>
      <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
        <FormItem
          :label="$t('page.staffing.employee.teaching.releasedEndDate')"
        >
          <DatePicker
            v-model:value="releasedEndDate"
            :placeholder="
              $t('page.staffing.employee.teaching.releasedEndDatePlaceholder')
            "
            class="w-full"
          />
        </FormItem>
      </Form>
      <Alert
        v-if="releaseOutcome === 'remove'"
        class="mt-3"
        :message="$t('page.staffing.employee.teaching.removeWarning')"
        show-icon
        type="warning"
      />
      <Alert
        v-else
        class="mt-3"
        :message="$t('page.staffing.employee.teaching.truncateHint')"
        show-icon
        type="info"
      />
      <Alert
        v-if="!access.canReleaseTeaching"
        class="mt-3"
        :message="$t('page.staffing.employee.teaching.noReleasePermission')"
        show-icon
        type="warning"
      />
    </template>

    <Alert
      v-if="actionError"
      class="mt-3"
      :message="actionError"
      show-icon
      type="error"
    />
  </Modal>
</template>
