<script setup lang="ts">
import type { AttendanceChangeTarget } from './useAttendanceChange';

import type { AttendanceWriteAction } from '#/api/attendance';

import { computed, watch } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Button, Form, FormItem, Input, TextArea } from 'antdv-next';

import { changeAttendanceApi } from '#/api/attendance';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

import {
  attendanceChangeStale,
  useAttendanceChange,
} from './useAttendanceChange';

const props = defineProps<{ scopeKey?: string }>();
const emit = defineEmits<{ refresh: []; saved: [] }>();
const change = useAttendanceChange(
  () => props.scopeKey,
  (target, body) => changeAttendanceApi(target.clazzId, target.date, body),
  () => emit('saved'),
);
const [Modal, modalApi] = useVbenModal({
  onConfirm: () => {
    void change.submit();
  },
  onOpenChange: (open) => {
    if (!open) change.close();
  },
});
const stale = computed(() =>
  attendanceChangeStale(pickApiResponse(change.error.value)?.code),
);
const canSubmit = computed(
  () =>
    !stale.value &&
    (change.action.value === 'SIGN_IN' || Boolean(change.reason.value.trim())),
);
const errorMessage = computed(() => {
  const response = pickApiResponse(change.error.value);
  return resolveErrorMessage(
    response?.code,
    response?.msg,
    $t('attendance.page.saveFailed'),
  );
});
watch(change.target, (value) => {
  if (value) modalApi.open();
  else void modalApi.close();
});
defineExpose({
  open: (
    target: AttendanceChangeTarget,
    action: AttendanceWriteAction,
    remark = '',
  ) => change.open(target, action, remark),
});
</script>

<template>
  <Modal
    :title="$t(`attendance.change.action.${change.action.value}`)"
    :confirm-disabled="!canSubmit || change.submitting.value"
    :confirm-loading="change.submitting.value"
    :confirm-text="$t('attendance.change.submit')"
    class="w-[34rem]"
  >
    <div v-if="change.target.value" class="space-y-4">
      <p class="font-medium">
        {{ change.target.value.name }} · {{ change.target.value.date }}
      </p>
      <Alert
        v-if="change.error.value"
        :title="errorMessage"
        show-icon
        type="error"
      >
        <template v-if="stale" #action>
          <Button
            @click="
              change.close();
              emit('refresh');
            "
          >
            {{ $t('attendance.page.refresh') }}
          </Button>
        </template>
      </Alert>
      <Form layout="vertical">
        <FormItem
          v-if="change.action.value !== 'CANCEL'"
          :label="$t('attendance.change.remark')"
        >
          <TextArea
            v-model:value="change.remark.value"
            :maxlength="1000"
            :rows="3"
            show-count
            :disabled="change.submitting.value"
          />
        </FormItem>
        <FormItem
          v-if="change.action.value !== 'SIGN_IN'"
          :label="$t('attendance.change.reason')"
          required
        >
          <Input
            v-model:value="change.reason.value"
            :maxlength="1000"
            :disabled="change.submitting.value"
          />
        </FormItem>
      </Form>
    </div>
  </Modal>
</template>
