<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { ClazzView } from '#/api/clazz';

import { reactive, ref, watch } from 'vue';

import {
  Alert,
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Select,
} from 'antdv-next';
import dayjs from 'dayjs';

import { closeClazzApi } from '#/api/clazz';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';

import { useAcademicTermOptions } from '../../composables/useAcademicTermOptions';
import { describeClazzError } from '../../utils/form-errors';

interface ClazzCloseFormState {
  closeDate: Dayjs | null;
  endTermId: null | string;
  reason: string;
}

const emit = defineEmits<{ saved: [] }>();
const access = useClazzAccess();
const {
  load: loadTerms,
  clear: clearTerms,
  options: closeTermOptions,
} = useAcademicTermOptions();
const paramInvalidMessage = $t('page.clazz.list.form.paramInvalid');
const versionConflictMessage = $t('page.clazz.term.form.versionConflict');

const closeTarget = ref<ClazzView | null>(null);
const closing = ref(false);
const closeForm = reactive<ClazzCloseFormState>({
  closeDate: null,
  endTermId: null,
  reason: '',
});
function calendarDate(value: Dayjs | null | undefined): string | undefined {
  return value ? value.format('YYYY-MM-DD') : undefined;
}

function openClose(record: ClazzView): void {
  // 结班 / 重开同为 org:clazz:close：按钮已按权限 + 状态禁用，这里再兜底
  if (!access.canCloseClazz.value) return;
  closeTarget.value = record;
  // 默认业务今天；该日期只进事件，不代表班级结束时间
  closeForm.closeDate = dayjs();
  closeForm.endTermId = record.endTermId;
  closeForm.reason = '';
  clearTerms();
  void loadTerms(record.campusId);
}

async function submitClose(): Promise<void> {
  if (!access.canCloseClazz.value) return;
  const target = closeTarget.value;
  if (!target) return;

  const closeDate = calendarDate(closeForm.closeDate);
  if (!closeDate) {
    message.warning($t('page.clazz.listDetail.form.closeDateRequired'));
    return;
  }
  const reason = closeForm.reason.trim();
  if (!reason) {
    message.warning($t('page.clazz.listDetail.form.reasonRequired'));
    return;
  }

  closing.value = true;
  try {
    await closeClazzApi(target.clazzId, {
      closeDate,
      commandId: crypto.randomUUID(),
      endTermId: closeForm.endTermId ?? undefined,
      expectedVersion: target.version,
      reason,
    });
    message.success($t('page.clazz.list.message.closeSuccess'));
    closeTarget.value = null;
    emit('saved');
  } catch (error) {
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
    closing.value = false;
  }
}

watch(
  closeTarget,
  (target) => {
    if (!target) clearTerms();
  },
  { flush: 'sync' },
);
defineExpose({ open: openClose });
</script>

<template>
  <Modal
    :confirm-loading="closing"
    :ok-text="$t('page.clazz.common.confirm')"
    :open="closeTarget !== null"
    :title="$t('page.clazz.listDetail.closeTitle')"
    @cancel="closeTarget = null"
    @ok="submitClose"
  >
    <p v-if="closeTarget" class="font-medium">
      {{ closeTarget.displayName }}
    </p>
    <!-- 长期班结班：班级关系不会自动结束，必须显式提示 -->
    <Alert
      v-if="!(closeForm.endTermId ?? closeTarget?.endTermId)"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.clazz.common.longTermCloseWarning')"
    />
    <Form :label-col="{ span: 8 }" :wrapper-col="{ span: 16 }">
      <FormItem :label="$t('page.clazz.common.endTerm')">
        <Select
          v-model:value="closeForm.endTermId"
          :allow-clear="true"
          :options="closeTermOptions"
          :placeholder="$t('page.clazz.common.longTerm')"
        />
      </FormItem>
      <FormItem :label="$t('page.clazz.listDetail.closeDate')">
        <DatePicker
          v-model:value="closeForm.closeDate"
          format="YYYY-MM-DD"
          class="w-full"
        />
        <div class="text-muted-foreground text-xs">
          {{ $t('page.clazz.common.closeDateHint') }}
        </div>
      </FormItem>
      <FormItem :label="$t('page.clazz.common.reason')">
        <Input.TextArea v-model:value="closeForm.reason" :rows="2" />
      </FormItem>
    </Form>
  </Modal>
</template>
