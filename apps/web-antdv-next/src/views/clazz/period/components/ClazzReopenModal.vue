<script setup lang="ts">
import type { ClazzView } from '#/api/clazz';

import { reactive, ref } from 'vue';

import { Alert, Form, FormItem, Input, message, Modal } from 'antdv-next';

import { reopenClazzApi } from '#/api/clazz';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';

import { describeClazzError } from '../../utils/form-errors';

interface ClazzReopenFormState {
  reason: string;
}

const emit = defineEmits<{ saved: [] }>();
const access = useClazzAccess();
const paramInvalidMessage = $t('page.clazz.list.form.paramInvalid');
const versionConflictMessage = $t('page.clazz.term.form.versionConflict');

const reopenTarget = ref<ClazzView | null>(null);
const reopening = ref(false);
const reopenForm = reactive<ClazzReopenFormState>({ reason: '' });

function openReopen(record: ClazzView): void {
  if (!access.canCloseClazz.value) return;
  reopenTarget.value = record;
  reopenForm.reason = '';
}

async function submitReopen(): Promise<void> {
  if (!access.canCloseClazz.value) return;
  const target = reopenTarget.value;
  if (!target) return;

  const reason = reopenForm.reason.trim();
  if (!reason) {
    message.warning($t('page.clazz.listDetail.form.reasonRequired'));
    return;
  }

  reopening.value = true;
  try {
    await reopenClazzApi(target.clazzId, {
      commandId: crypto.randomUUID(),
      reason,
    });
    message.success($t('page.clazz.list.message.reopenSuccess'));
    reopenTarget.value = null;
    emit('saved');
  } catch (error) {
    const described = describeClazzError(error, {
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
    reopening.value = false;
  }
}

/** 年级设置列：升级制回显起始年级（锚点），非升级制回显静态年级；都不本地派生。 */

defineExpose({ open: openReopen });
</script>

<template>
  <Modal
    :confirm-loading="reopening"
    :ok-text="$t('page.clazz.common.confirm')"
    :open="reopenTarget !== null"
    :title="$t('page.clazz.listDetail.reopenTitle')"
    @cancel="reopenTarget = null"
    @ok="submitReopen"
  >
    <p v-if="reopenTarget" class="font-medium">
      {{ reopenTarget.displayName }}
    </p>
    <Alert
      class="mb-3"
      show-icon
      type="info"
      :message="$t('page.clazz.common.reopenHint')"
    />
    <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
      <FormItem :label="$t('page.clazz.common.reason')">
        <Input.TextArea v-model:value="reopenForm.reason" :rows="2" />
      </FormItem>
    </Form>
  </Modal>
</template>
