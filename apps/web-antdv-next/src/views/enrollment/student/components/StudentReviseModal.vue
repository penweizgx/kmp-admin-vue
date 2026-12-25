<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { StudentView } from '#/api/enrollment';

import { computed, reactive, ref } from 'vue';

import {
  Alert,
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  Modal,
} from 'antdv-next';
import dayjs from 'dayjs';

import { reviseStudentApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { DictSelect } from '#/components/dict';
import { normalizeGenderCode } from '#/composables/use-dict';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import {
  buildRevisePayload,
  reviseFormFrom,
  STUDENT_NAME_MAX_LENGTH,
  todayIso,
  validateStudentProfile,
} from '../page-logic';
const props = defineProps<{ studentId: string; student: null | StudentView }>();
const emit = defineEmits<{ saved: [] }>();
const studentId = computed(() => props.studentId);
const student = computed(() => props.student);
const access = useEnrollmentAccess();
const today = todayIso();
const reviseOpen = ref(false);
const revising = ref(false);
const reviseForm = reactive<{
  birthDate: Dayjs | null;
  gender: string;
  name: string;
  reason: string;
}>({ birthDate: null, gender: '', name: '', reason: '' });

function openRevise(): void {
  const row = student.value;
  if (!row) return;
  const initial = reviseFormFrom(row);
  reviseForm.name = initial.name ?? '';
  reviseForm.gender = normalizeGenderCode(initial.gender) ?? '';
  reviseForm.birthDate = initial.birthDate ? dayjs(initial.birthDate) : null;
  reviseForm.reason = '';
  reviseOpen.value = true;
}

const revisePreview = computed(() =>
  student.value
    ? buildRevisePayload(
        {
          birthDate: student.value.birthDate,
          gender: student.value.gender,
          name: student.value.name,
        },
        {
          birthDate: reviseForm.birthDate?.format('YYYY-MM-DD'),
          gender: reviseForm.gender,
          name: reviseForm.name,
        },
        reviseForm.reason,
      )
    : null,
);

async function submitRevise(): Promise<void> {
  if (!access.canManageStudent.value) return;
  const payload = revisePreview.value;
  if (!payload) {
    message.warning($t('page.enrollment.revise.issues.noChange'));
    return;
  }
  const issues = validateStudentProfile(
    {
      birthDate: payload.birthDate,
      gender: payload.gender,
      name: payload.name ?? student.value?.name ?? '',
    },
    today,
  );
  if (issues.length > 0) {
    message.warning($t(`page.enrollment.register.issues.${issues[0]}`));
    return;
  }
  revising.value = true;
  try {
    await reviseStudentApi(studentId.value, {
      ...payload,
      commandId: crypto.randomUUID(),
    });
    reviseOpen.value = false;
    message.success($t('page.enrollment.revise.success'));
    emit('saved');
  } catch (error) {
    const response = pickApiResponse(error);
    message.error(
      resolveErrorMessage(
        response?.code,
        response?.msg,
        $t('page.enrollment.revise.failed'),
      ),
    );
  } finally {
    revising.value = false;
  }
}

defineExpose({ open: openRevise });
</script>

<template>
  <!-- 档案更正 56 -->
  <Modal
    v-model:open="reviseOpen"
    :confirm-loading="revising"
    :ok-button-props="{ disabled: !revisePreview }"
    :ok-text="$t('page.enrollment.revise.submit')"
    :title="$t('page.enrollment.revise.title')"
    @ok="submitRevise"
  >
    <Form layout="vertical">
      <Alert
        class="mb-3"
        show-icon
        type="info"
        :message="$t('page.enrollment.revise.hint')"
      />
      <FormItem :label="$t('page.enrollment.revise.name')">
        <Input
          v-model:value="reviseForm.name"
          :maxlength="STUDENT_NAME_MAX_LENGTH"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.revise.gender')">
        <DictSelect
          v-model="reviseForm.gender"
          :allow-clear="true"
          class="w-full"
          dict-code="gender"
          :placeholder="$t('page.enrollment.revise.clearHint')"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.revise.birthDate')">
        <DatePicker v-model:value="reviseForm.birthDate" class="w-full" />
      </FormItem>
      <FormItem :label="$t('page.enrollment.revise.reason')" required>
        <Input v-model:value="reviseForm.reason" />
      </FormItem>
      <Alert
        v-if="!revisePreview"
        show-icon
        type="warning"
        :message="$t('page.enrollment.revise.issues.noChange')"
      />
      <div v-else class="text-xs text-muted-foreground">
        {{ $t('page.enrollment.revise.preview') }}
      </div>
    </Form>
  </Modal>
</template>
