<script setup lang="ts">
import type {
  LeaveConflict,
  LeaveWriteReceipt,
} from '#/api/attendance-leave-types';

import { computed, reactive, ref, watch } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Alert, Form, FormItem, Input, message } from 'antdv-next';

import {
  approveLeaveApplicationApi,
  rejectLeaveApplicationApi,
} from '#/api/attendance';
import { parseLeaveConflict } from '#/api/attendance-leave-types';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

import LeaveConflictBlock from './LeaveConflictBlock.vue';

defineOptions({ name: 'LeaveDecideModal' });

const emit = defineEmits<{ saved: [receipt: LeaveWriteReceipt] }>();

interface DecideTarget {
  action: 'approve' | 'reject';
  applicationId: string;
  campusId: string;
  expectedVersion: string;
  names?: Readonly<Record<string, string>>;
  /** 已格式化的学生 + 期间，弹窗里只做核对展示。 */
  summary: string;
}

const target = ref<DecideTarget>();
const state = reactive<{ reason: string }>({ reason: '' });
const submitting = ref(false);
const actionError = ref<unknown>();

const conflict = computed<LeaveConflict | undefined>(() =>
  parseLeaveConflict(actionError.value, {
    campusId: target.value?.campusId,
  }),
);
const errorMessage = computed(() => {
  const response = pickApiResponse(actionError.value);
  return response
    ? resolveErrorMessage(
        response.code,
        response.msg,
        $t('attendance.leave.submitFailed'),
      )
    : undefined;
});
const isReject = computed(() => target.value?.action === 'reject');
const canConfirm = computed(
  () =>
    Boolean(target.value) &&
    !submitting.value &&
    (!isReject.value || Boolean(state.reason.trim())),
);
const [Modal, modalApi] = useVbenModal({
  onConfirm: () => void submit(),
  onOpenChange: (open) => {
    if (!open) {
      target.value = undefined;
      state.reason = '';
      actionError.value = undefined;
      submitting.value = false;
    }
  },
});

async function submit() {
  const current = target.value;
  if (!current || !canConfirm.value) return;
  submitting.value = true;
  actionError.value = undefined;
  const body = {
    campusId: current.campusId,
    commandId: crypto.randomUUID(),
    expectedVersion: current.expectedVersion,
  };
  try {
    const receipt =
      current.action === 'approve'
        ? await approveLeaveApplicationApi(current.applicationId, body)
        : await rejectLeaveApplicationApi(current.applicationId, {
            ...body,
            reason: state.reason.trim(),
          });
    message.success(
      $t(
        current.action === 'approve'
          ? 'attendance.leave.approve.success'
          : 'attendance.leave.reject.success',
      ),
    );
    void modalApi.close();
    emit('saved', receipt);
  } catch (error) {
    actionError.value = error;
    // 冲突（60004/60003/60002）逐日展示；其它错误用 toast，不占用弹窗空间。
    if (!parseLeaveConflict(error)) {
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
  () => target.value?.campusId,
  () => {
    if (!target.value) void modalApi.close();
  },
  { flush: 'sync' },
);

defineExpose({
  open(next: DecideTarget) {
    target.value = { ...next };
    state.reason = '';
    actionError.value = undefined;
    modalApi.open();
  },
});
</script>

<template>
  <Modal
    :confirm-disabled="!canConfirm"
    :confirm-loading="submitting"
    :confirm-text="
      $t(
        isReject
          ? 'attendance.leave.reject.confirm'
          : 'attendance.leave.approve.confirm',
      )
    "
    :title="
      $t(
        isReject
          ? 'attendance.leave.reject.title'
          : 'attendance.leave.approve.title',
      )
    "
    class="w-[34rem]"
  >
    <div v-if="target" class="space-y-4">
      <p class="font-medium">{{ target.summary }}</p>
      <template v-if="!isReject">
        <p class="text-sm">{{ $t('attendance.leave.approve.body') }}</p>
        <Alert
          :title="$t('attendance.leave.approve.warning')"
          show-icon
          type="warning"
        />
      </template>
      <Form v-else layout="vertical">
        <FormItem
          :extra="$t('attendance.leave.reject.reasonHint')"
          :label="$t('attendance.leave.reject.reason')"
          required
        >
          <Input
            v-model:value="state.reason"
            :disabled="submitting"
            :maxlength="500"
          />
        </FormItem>
      </Form>
      <Alert
        v-if="actionError && !conflict"
        :title="errorMessage"
        show-icon
        type="error"
      />
      <LeaveConflictBlock
        v-if="conflict"
        :campus-id="target.campusId"
        :conflict="conflict"
        :names="target.names"
      />
    </div>
  </Modal>
</template>
