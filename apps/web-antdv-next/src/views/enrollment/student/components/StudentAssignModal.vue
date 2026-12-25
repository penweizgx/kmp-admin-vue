<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { MembershipType, StudentClazzHistoryItem } from '#/api/enrollment';

import { computed, onScopeDispose, reactive, ref } from 'vue';

import {
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Select,
} from 'antdv-next';
import dayjs from 'dayjs';

import { assignStudentApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { admissionRejected } from '#/features/admissions/model';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import {
  defaultMembershipType,
  GRADE_OVERRIDE_MAX_LENGTH,
  todayIso,
} from '../page-logic';
import ClazzSearchSelect from './ClazzSearchSelect.vue';
const props = defineProps<{
  studentId: string;
  studentName: string;
  memberships: StudentClazzHistoryItem[];
}>();
const emit = defineEmits<{ saved: [] }>();
const studentId = computed(() => props.studentId);
const openMemberships = computed(() => props.memberships);
const access = useEnrollmentAccess();
const today = todayIso();
let active = true;
onScopeDispose(() => {
  active = false;
});
const assignOpen = ref(false);
const assigning = ref(false);
const assignForm = reactive<{
  clazzId: null | string;
  gradeOverride: string;
  membershipType: MembershipType;
  validFrom: Dayjs | null;
}>({
  clazzId: null,
  gradeOverride: '',
  membershipType: 'PRIMARY',
  validFrom: null,
});

function openAssign(): void {
  assignForm.clazzId = null;
  assignForm.gradeOverride = '';
  // 已有开放主班 ⇒ 默认辅助班（同学生同一时段只能有一个主班，否则后端 `50003`）
  assignForm.membershipType = defaultMembershipType(openMemberships.value);
  assignForm.validFrom = dayjs(today);
  assignOpen.value = true;
}

async function submitAssign(): Promise<void> {
  if (assigning.value || !access.canManageMembership.value) return;
  if (!assignForm.clazzId || !assignForm.validFrom) {
    message.warning($t('page.enrollment.membership.needClazzAndDate'));
    return;
  }
  assigning.value = true;
  try {
    await assignStudentApi({
      clazzId: assignForm.clazzId,
      commandId: crypto.randomUUID(),
      gradeOverride: assignForm.gradeOverride,
      membershipType: assignForm.membershipType,
      studentId: studentId.value,
      validFrom: assignForm.validFrom.format('YYYY-MM-DD'),
    });
    if (!active) return;
    assignOpen.value = false;
    message.success($t('page.enrollment.membership.assignSuccess'));
    emit('saved');
  } catch (error) {
    if (!active) return;
    const response = pickApiResponse(error);
    if (!admissionRejected(error) || response?.code === 50_004) {
      assignOpen.value = false;
      message.warning($t('page.enrollment.profile.refreshOutcome'));
      emit('saved');
      return;
    }
    message.error(
      resolveErrorMessage(
        response?.code,
        response?.msg,
        $t('page.enrollment.membership.assignFailed'),
      ),
    );
  } finally {
    assigning.value = false;
  }
}

defineExpose({ open: openAssign });
</script>

<template>
  <!-- 入班 49 -->
  <Modal
    v-model:open="assignOpen"
    :confirm-loading="assigning"
    :closable="!assigning"
    :mask-closable="!assigning"
    :keyboard="!assigning"
    :cancel-button-props="{ disabled: assigning }"
    :ok-text="$t('page.enrollment.membership.submit')"
    :title="$t('page.enrollment.membership.assignTitle')"
    @ok="submitAssign"
  >
    <Form layout="vertical" :disabled="assigning">
      <p class="mb-3 break-all">{{ props.studentName }} · {{ studentId }}</p>
      <FormItem :label="$t('page.enrollment.membership.clazz')" required>
        <ClazzSearchSelect v-if="assignOpen" v-model="assignForm.clazzId" />
      </FormItem>
      <FormItem :label="$t('page.enrollment.membership.type')" required>
        <Select
          v-model:value="assignForm.membershipType"
          :options="[
            {
              label: $t('page.enrollment.common.typePrimary'),
              value: 'PRIMARY',
            },
            {
              label: $t('page.enrollment.common.typeAuxiliary'),
              value: 'AUXILIARY',
            },
          ]"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.membership.validFrom')" required>
        <DatePicker v-model:value="assignForm.validFrom" class="w-full" />
      </FormItem>
      <FormItem :label="$t('page.enrollment.membership.gradeOverride')">
        <Input
          v-model:value="assignForm.gradeOverride"
          :maxlength="GRADE_OVERRIDE_MAX_LENGTH"
          :placeholder="$t('page.enrollment.membership.gradeOverrideHint')"
        />
      </FormItem>
    </Form>
  </Modal>
</template>
