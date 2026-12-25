<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { StudentClazzHistoryItem } from '#/api/enrollment';

import { computed, onScopeDispose, reactive, ref } from 'vue';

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

import { leaveSchoolApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { admissionRejected } from '#/features/admissions/model';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import { leaveDateFloor, todayIso } from '../page-logic';
const props = defineProps<{
  studentId: string;
  studentName: string;
  memberships: StudentClazzHistoryItem[];
}>();
const emit = defineEmits<{ saved: [] }>();
const studentId = computed(() => props.studentId);
const openMemberships = computed(() => props.memberships);
const access = useEnrollmentAccess();
const today = ref(todayIso());
let active = true;
onScopeDispose(() => {
  active = false;
});
const summary = computed(() => ({ openCount: openMemberships.value.length }));
const leaveFloor = ref(today.value);
function disabledLeaveDate(current: Dayjs) {
  return current.isBefore(dayjs(leaveFloor.value), 'day');
}
const leaveOpen = ref(false);
const leaving = ref(false);
const leaveForm = reactive<{ leftDate: Dayjs | null; reason: string }>({
  leftDate: null,
  reason: '',
});

function openLeave(): void {
  // 离校会级联关闭**全部**开放关系：只要有一条未来才生效，leftDate 就必须抬到它的生效日
  today.value = todayIso();
  leaveFloor.value = leaveDateFloor({
    fallbackToday: today.value,
    openValidFroms: openMemberships.value.map((item) => item.validFrom),
  });
  leaveForm.leftDate =
    leaveFloor.value > today.value ? null : dayjs(today.value);
  leaveForm.reason = '';
  leaveOpen.value = true;
}

async function submitLeave(): Promise<void> {
  if (leaving.value || !access.canManageStudent.value) return;
  if (!leaveForm.leftDate || disabledLeaveDate(leaveForm.leftDate)) {
    message.warning($t('page.enrollment.membership.needDate'));
    return;
  }
  leaving.value = true;
  try {
    const result = await leaveSchoolApi(studentId.value, {
      commandId: crypto.randomUUID(),
      leftDate: leaveForm.leftDate.format('YYYY-MM-DD'),
      reason: leaveForm.reason.trim(),
    });
    if (!active) return;
    leaveOpen.value = false;
    // 离校会同事务关闭**全部**开放关系：把条数说清楚，别让人以为只关了一个班
    message.success(
      $t('page.enrollment.leave.success', {
        count: String(result.closedMemberships.length),
      }),
    );
    emit('saved');
  } catch (error) {
    if (!active) return;
    const response = pickApiResponse(error);
    if (!admissionRejected(error) || response?.code === 50_004) {
      leaveOpen.value = false;
      message.warning($t('page.enrollment.profile.refreshOutcome'));
      emit('saved');
      return;
    }
    message.error(
      resolveErrorMessage(
        response?.code,
        response?.msg,
        $t('page.enrollment.leave.failed'),
      ),
    );
  } finally {
    leaving.value = false;
  }
}

defineExpose({ open: openLeave });
</script>

<template>
  <!-- 离校 52 -->
  <Modal
    v-model:open="leaveOpen"
    :ok-button-props="{ disabled: !leaveForm.leftDate }"
    :confirm-loading="leaving"
    :closable="!leaving"
    :mask-closable="!leaving"
    :keyboard="!leaving"
    :cancel-button-props="{ disabled: leaving }"
    :ok-text="$t('page.enrollment.leave.submit')"
    :title="$t('page.enrollment.leave.title')"
    @ok="submitLeave"
  >
    <Form layout="vertical" :disabled="leaving">
      <p class="mb-3 break-all">{{ props.studentName }} · {{ studentId }}</p>
      <Alert
        class="mb-3"
        show-icon
        type="warning"
        :message="
          $t('page.enrollment.leave.hint', {
            count: String(summary.openCount),
          })
        "
      />
      <ul class="mb-3 list-disc space-y-1 ps-5">
        <li
          v-for="row in openMemberships"
          :key="row.membershipId"
          class="break-words"
        >
          {{ row.derivedDisplayName }} ·
          {{
            $t(
              row.membershipType === 'PRIMARY'
                ? 'page.enrollment.common.typePrimary'
                : 'page.enrollment.common.typeAuxiliary',
            )
          }}
          · {{ row.validFrom }}
        </li>
      </ul>
      <p class="mb-3">{{ $t('page.enrollment.profile.leaveImpact') }}</p>
      <Alert
        v-if="leaveFloor > today"
        class="mb-3"
        type="warning"
        show-icon
        :message="
          $t('page.enrollment.profile.futureLeave', { date: leaveFloor })
        "
      />
      <FormItem :label="$t('page.enrollment.leave.leftDate')" required>
        <DatePicker
          v-model:value="leaveForm.leftDate"
          :disabled-date="disabledLeaveDate"
          class="w-full"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.leave.reason')">
        <Input v-model:value="leaveForm.reason" />
      </FormItem>
    </Form>
  </Modal>
</template>
