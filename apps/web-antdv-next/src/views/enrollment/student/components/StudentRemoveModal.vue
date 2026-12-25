<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { StudentClazzHistoryItem } from '#/api/enrollment';

import { reactive, ref } from 'vue';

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

import { removeStudentApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import { closeValidToFloor, todayIso } from '../page-logic';
const emit = defineEmits<{ saved: [] }>();
const access = useEnrollmentAccess();
const today = todayIso();
const removeFloor = ref(today);
function disabledRemoveDate(current: Dayjs) {
  return current.isBefore(dayjs(removeFloor.value), 'day');
}
const removeOpen = ref(false);
const removing = ref(false);
const removeSource = ref<null | StudentClazzHistoryItem>(null);
const removeForm = reactive<{ reason: string; validTo: Dayjs | null }>({
  reason: '',
  validTo: null,
});

function openRemove(row: StudentClazzHistoryItem): void {
  removeSource.value = row;
  removeForm.reason = '';
  // 未来才生效的关系：结束日不得早于它自己的生效日，否则 `close` 直接拒
  removeFloor.value = closeValidToFloor({
    fallbackToday: today,
    sourceValidFrom: row.validFrom,
  });
  removeForm.validTo = dayjs(removeFloor.value);
  removeOpen.value = true;
}

async function submitRemove(): Promise<void> {
  if (!access.canManageMembership.value) return;
  const source = removeSource.value;
  if (!source || !removeForm.validTo) {
    message.warning($t('page.enrollment.membership.needDate'));
    return;
  }
  removing.value = true;
  try {
    await removeStudentApi(source.membershipId, {
      commandId: crypto.randomUUID(),
      reason: removeForm.reason.trim(),
      validTo: removeForm.validTo.format('YYYY-MM-DD'),
    });
    removeOpen.value = false;
    message.success($t('page.enrollment.membership.removeSuccess'));
    emit('saved');
  } catch (error) {
    const response = pickApiResponse(error);
    message.error(
      resolveErrorMessage(
        response?.code,
        response?.msg,
        $t('page.enrollment.membership.removeFailed'),
      ),
    );
  } finally {
    removing.value = false;
  }
}

defineExpose({ open: openRemove });
</script>

<template>
  <!-- 移出 51 -->
  <Modal
    v-model:open="removeOpen"
    :confirm-loading="removing"
    :ok-text="$t('page.enrollment.membership.submit')"
    :title="$t('page.enrollment.membership.removeTitle')"
    @ok="submitRemove"
  >
    <Form layout="vertical">
      <FormItem :label="$t('page.enrollment.membership.fromClazz')">
        <Input :value="removeSource?.derivedDisplayName" disabled />
      </FormItem>
      <FormItem :label="$t('page.enrollment.membership.validTo')" required>
        <DatePicker
          v-model:value="removeForm.validTo"
          :disabled-date="disabledRemoveDate"
          class="w-full"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.membership.reason')">
        <Input v-model:value="removeForm.reason" />
      </FormItem>
      <Alert
        show-icon
        type="warning"
        :message="$t('page.enrollment.membership.removeTerminalHint')"
      />
    </Form>
  </Modal>
</template>
