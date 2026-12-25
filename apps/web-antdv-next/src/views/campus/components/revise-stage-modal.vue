<script lang="ts" setup>
import type { FormInstance } from 'antdv-next';

import type { SchoolStage } from '#/api/constants/school-stage';

import { computed, reactive, ref, watch } from 'vue';

import {
  Form,
  FormItem,
  Input,
  message,
  Modal,
  notification,
  Select,
} from 'antdv-next';

import { reviseCampusStageApi } from '#/api/campus';
import { SCHOOL_STAGES } from '#/api/constants/school-stage';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

import {
  extractCampusFieldErrors,
  isCampusParamInvalidError,
  isCampusStageRequiredError,
  isOrgNodeNotFoundError,
} from '../utils/form-errors';

defineOptions({ name: 'CampusReviseStageModal' });

const props = defineProps<{
  campusId: null | string;
  campusName?: string;
  currentStage: null | SchoolStage;
  open: boolean;
}>();

const emit = defineEmits<{
  (event: 'saved'): void;
  (event: 'update:open', value: boolean): void;
}>();

const formRef = ref<FormInstance | null>(null);
const submitting = ref(false);
const form = reactive<{ reason: string; stage: null | SchoolStage }>({
  reason: '',
  stage: null,
});

const stageOptions = computed(() =>
  SCHOOL_STAGES.map((stage) => ({
    label: $t(`page.campus.stage.${stage}`),
    value: stage,
  })),
);

const stageRules = [
  {
    message: $t('page.campus.form.stageRequired'),
    required: true,
  },
];

function resetForm() {
  form.reason = '';
  form.stage = props.currentStage;
  formRef.value?.clearValidate();
}

function close() {
  emit('update:open', false);
}

async function submit() {
  if (!props.campusId) return;
  await formRef.value?.validate();
  if (!form.stage) return;

  submitting.value = true;
  try {
    await reviseCampusStageApi(props.campusId, {
      reason: form.reason.trim() || undefined,
      stage: form.stage,
    });
    message.success($t('page.campus.message.stageRevised'));
    emit('saved');
    close();
  } catch (error) {
    const fieldErrors = extractCampusFieldErrors(error);
    if (fieldErrors?.stage) {
      formRef.value?.setFields([
        {
          errors: [fieldErrors.stage],
          name: 'stage',
        },
      ]);
      return;
    }

    const body = pickApiResponse(error);
    if (
      isOrgNodeNotFoundError(error) ||
      isCampusStageRequiredError(error) ||
      isCampusParamInvalidError(error)
    ) {
      notification.error({
        description: resolveErrorMessage(
          body?.code,
          body?.msg,
          $t('page.campus.message.operationFailed'),
        ),
        title: $t('page.campus.message.stageReviseFailed'),
      });
      return;
    }
    message.error(
      resolveErrorMessage(
        body?.code,
        body?.msg,
        $t('page.campus.message.operationFailed'),
      ),
    );
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) resetForm();
  },
);
</script>

<template>
  <Modal
    :confirm-loading="submitting"
    :ok-text="$t('page.campus.common.confirm')"
    :open="open"
    :title="$t('page.campus.stageModal.title')"
    @cancel="close"
    @ok="submit"
  >
    <p v-if="campusName" class="mb-3 font-medium">{{ campusName }}</p>
    <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
      <FormItem
        :label="$t('page.campus.common.stage')"
        :rules="stageRules"
        name="stage"
      >
        <Select
          v-model:value="form.stage"
          :options="stageOptions"
          :placeholder="$t('page.campus.form.stagePlaceholder')"
        />
      </FormItem>
      <FormItem :label="$t('page.campus.common.reason')" name="reason">
        <Input.TextArea
          v-model:value="form.reason"
          :placeholder="$t('page.campus.form.reasonPlaceholder')"
          :rows="2"
        />
      </FormItem>
    </Form>
  </Modal>
</template>
