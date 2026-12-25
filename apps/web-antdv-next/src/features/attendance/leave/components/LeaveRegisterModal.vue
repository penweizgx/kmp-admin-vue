<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { DirectoryStudent } from '../useStudentDirectory';

import type {
  LeaveConflict,
  LeaveTypeView,
  LeaveWriteReceipt,
} from '#/api/attendance-leave-types';

import { computed, reactive, ref, watch } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Alert,
  DateRangePicker,
  Form,
  FormItem,
  message,
  Select,
  TextArea,
} from 'antdv-next';

import { registerEffectiveLeaveApi } from '#/api/attendance';
import {
  parseLeaveConflict,
  validateLeaveRegister,
} from '#/api/attendance-leave-types';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

import { filterStudentCandidates } from '../model';
import LeaveConflictBlock from './LeaveConflictBlock.vue';

defineOptions({ name: 'LeaveRegisterModal' });

const props = withDefaults(
  defineProps<{
    campusId?: string;
    names?: Readonly<Record<string, string>>;
    students?: readonly DirectoryStudent[];
    types?: readonly LeaveTypeView[];
  }>(),
  {
    campusId: undefined,
    names: () => ({}),
    students: () => [],
    types: () => [],
  },
);
const emit = defineEmits<{ saved: [receipt: LeaveWriteReceipt] }>();

const form = reactive<{
  reason: string;
  range: [Dayjs, Dayjs] | undefined;
  studentId: null | string;
  type: null | string;
}>({ reason: '', range: undefined, studentId: null, type: null });
const studentKeyword = ref('');
const submitting = ref(false);
const actionError = ref<unknown>();
const conflict = computed<LeaveConflict | undefined>(() =>
  parseLeaveConflict(actionError.value, {
    campusId: props.campusId,
    studentId: form.studentId ?? undefined,
  }),
);
const [Modal, modalApi] = useVbenModal({
  onConfirm: () => void submit(),
  onOpenChange: (open) => {
    if (!open) reset();
  },
});

const typeOptions = computed(() =>
  props.types
    .filter((item) => item.enabled)
    .map((item) => ({
      label: item.displayName,
      value: item.code,
    })),
);
const studentOptions = computed(() =>
  filterStudentCandidates(props.students, studentKeyword.value).map(
    (student) => ({
      label: `${student.name ?? $t('attendance.leave.studentFallback', { id: student.studentId })} · ${student.clazzName}`,
      value: student.studentId,
    }),
  ),
);
const canSubmit = computed(
  () =>
    Boolean(props.campusId) &&
    !submitting.value &&
    Boolean(form.studentId) &&
    Boolean(form.type) &&
    Boolean(form.range?.[0]) &&
    Boolean(form.reason.trim()),
);
const conflictMessage = computed(() => {
  const response = pickApiResponse(actionError.value);
  return response
    ? resolveErrorMessage(
        response.code,
        response.msg,
        $t('attendance.leave.submitFailed'),
      )
    : undefined;
});

function reset() {
  form.reason = '';
  form.range = undefined;
  form.studentId = null;
  form.type = null;
  studentKeyword.value = '';
  actionError.value = undefined;
  submitting.value = false;
}

async function submit() {
  const campusId = props.campusId;
  if (!campusId || submitting.value) return;
  const from = form.range?.[0]?.format('YYYY-MM-DD') ?? null;
  const to = form.range?.[1]?.format('YYYY-MM-DD') ?? null;
  const issues = validateLeaveRegister({
    fromDate: from,
    reason: form.reason,
    studentId: form.studentId,
    toDate: to,
    type: form.type,
  });
  if (issues.length > 0) {
    message.warning(
      $t(`attendance.leave.register.issue.${issues[0] ?? 'reasonRequired'}`),
    );
    return;
  }
  submitting.value = true;
  actionError.value = undefined;
  try {
    const receipt = await registerEffectiveLeaveApi({
      campusId,
      commandId: crypto.randomUUID(),
      fromDate: from ?? '',
      reason: form.reason.trim(),
      studentId: form.studentId ?? '',
      toDate: to ?? '',
      type: form.type ?? '',
    });
    message.success($t('attendance.leave.register.success'));
    void modalApi.close();
    emit('saved', receipt);
  } catch (error) {
    actionError.value = error;
    if (!parseLeaveConflict(error, { campusId })) {
      const response = pickApiResponse(error);
      message.error(
        resolveErrorMessage(
          response?.code,
          response?.msg,
          $t('attendance.leave.submitFailed'),
        ),
      );
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.campusId,
  () => {
    void modalApi.close();
  },
  { flush: 'sync' },
);

const popupContainer = (trigger: HTMLElement) =>
  trigger.parentElement ?? trigger;

defineExpose({
  open() {
    if (!props.campusId) return;
    reset();
    modalApi.open();
  },
});
</script>

<template>
  <Modal
    :confirm-disabled="!canSubmit"
    :confirm-loading="submitting"
    :confirm-text="$t('attendance.leave.register.submit')"
    :title="$t('attendance.leave.register.title')"
    class="w-[36rem]"
  >
    <Alert
      v-if="students.length === 0"
      :title="$t('attendance.leave.register.noStudents')"
      class="mb-3"
      show-icon
      type="info"
    />
    <Form layout="vertical">
      <FormItem :label="$t('attendance.leave.register.student')" required>
        <Select
          v-model:value="form.studentId"
          :filter-option="false"
          :get-popup-container="popupContainer"
          :not-found-content="$t('attendance.leave.register.studentEmpty')"
          :options="studentOptions"
          show-search
          @search="(value: string) => (studentKeyword = value)"
        />
      </FormItem>
      <FormItem :label="$t('attendance.leave.register.type')" required>
        <Select
          v-model:value="form.type"
          :get-popup-container="popupContainer"
          :options="typeOptions"
        />
      </FormItem>
      <FormItem
        :extra="$t('attendance.leave.register.rangeHint')"
        :label="$t('attendance.leave.register.range')"
        required
      >
        <DateRangePicker
          v-model:value="form.range"
          :get-popup-container="popupContainer"
          format="YYYY-MM-DD"
          style="width: 100%"
        />
      </FormItem>
      <FormItem
        :extra="$t('attendance.leave.register.reasonHint')"
        :label="$t('attendance.leave.register.reason')"
        required
      >
        <TextArea
          v-model:value="form.reason"
          :maxlength="500"
          :rows="3"
          show-count
        />
      </FormItem>
    </Form>
    <Alert
      v-if="actionError && !conflict"
      :title="conflictMessage"
      class="mt-3"
      show-icon
      type="error"
    />
    <LeaveConflictBlock
      v-if="conflict"
      class="mt-3"
      :campus-id="campusId ?? ''"
      :conflict="conflict"
      :names="names"
    />
  </Modal>
</template>
