<script lang="ts" setup>
import type {
  GuardianContactForm,
  GuardianContactView,
} from '#/api/enrollment-utils';

import { computed, reactive, ref, watch } from 'vue';

import {
  Alert,
  AutoComplete,
  Form,
  FormItem,
  Input,
  message,
  Modal,
} from 'antdv-next';

import {
  addGuardianContactApi,
  reviseGuardianContactApi,
} from '#/api/enrollment';
import {
  buildAddGuardianContactRequest,
  buildReviseGuardianContactRequest,
  GUARDIAN_NAME_MAX_LENGTH,
  GUARDIAN_PHONE_LENGTH,
  GUARDIAN_RELATION_MAX_LENGTH,
  GUARDIAN_RELATION_SUGGESTIONS,
  isMobilePhone,
} from '#/api/enrollment-utils';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

/**
 * 家长联系人新增 / 更正弹窗（端点 58 / 59）：以 `contact === null` 分流。
 * 更正时留空且原值非空则下发 `clearName` / `clearRelation`；电话必填且无 `clearPhone`，失败保留后端原文。
 * 详见 docs/frontend/design-notes.md#view-guardian-modal
 */
defineOptions({ name: 'GuardianContactModal' });

const props = defineProps<{
  /** 更正对象；`null` = 新增。 */
  contact: GuardianContactView | null;
  open: boolean;
  /** 当前学生 id（新增时必填；更正时后端从联系人反查，这里只为回执校验）。 */
  studentId: string;
}>();

const emit = defineEmits<{
  saved: [];
  'update:open': [value: boolean];
}>();

const mode = computed(() => (props.contact ? 'edit' : 'add'));

const form = reactive<{ name: string; phone: string; relation: string }>({
  name: '',
  phone: '',
  relation: '',
});

const submitting = ref(false);
const failure = ref<null | string>(null);

const relationOptions = GUARDIAN_RELATION_SUGGESTIONS.map((value) => ({
  value,
}));

/** 打开或换对象时把表单重置成该联系的当前值（含清空上次的失败文案）。 */
watch(
  () => [props.open, props.contact?.contactId ?? ''] as const,
  () => {
    if (!props.open) return;
    form.name = props.contact?.name ?? '';
    form.phone = props.contact?.phone ?? '';
    form.relation = props.contact?.relation ?? '';
    failure.value = null;
  },
  { immediate: true },
);

/**
 * 本地校验，返回 i18n 后缀（`page.enrollment.guardian.issues.*`）或 `null`。
 *
 * 更正模式下还会算"到底改了什么"：三项都没变时直接拦下（后端 `R9` 也回 `90001`，
 * 但"没有任何字段发生变化"是用户能自己看懂并修好的，不必往返一次）。
 */
function localIssue(): null | string {
  const name = form.name.trim();
  const phone = form.phone.trim();
  const relation = form.relation.trim();

  if (!phone) return 'phoneRequired';
  if (!isMobilePhone(phone)) return 'phoneInvalid';
  if (name.length > GUARDIAN_NAME_MAX_LENGTH) return 'nameTooLong';
  if (relation.length > GUARDIAN_RELATION_MAX_LENGTH) return 'relationTooLong';

  if (mode.value === 'edit' && props.contact) {
    const nameChanged =
      (name || null) === null
        ? props.contact.name !== null
        : name !== (props.contact.name ?? '');
    const relationChanged =
      (relation || null) === null
        ? props.contact.relation !== null
        : relation !== (props.contact.relation ?? '');
    const phoneChanged = phone !== props.contact.phone;
    // 三项都没变：既不构成"更正"，后端的 `R9` 也会回 `90001`
    if (!nameChanged && !relationChanged && !phoneChanged) return 'noChange';
  }
  return null;
}

/** 把表单折成命令请求用的形态：空串即"不下发"。 */
function toForm(): GuardianContactForm {
  const name = form.name.trim();
  const phone = form.phone.trim();
  const relation = form.relation.trim();
  const contact = props.contact;
  if (mode.value === 'add' || !contact) {
    return { name, phone, relation };
  }
  return {
    // 留空 = 清空（显式标志），有值才下发
    clearName: name === '' && contact.name !== null,
    clearRelation: relation === '' && contact.relation !== null,
    name: name || undefined,
    // 电话没改就不下发（下发同一个值不算变化，但会让"到底改了什么"更难解释）
    phone: phone === contact.phone ? undefined : phone,
    relation: relation || undefined,
  };
}

function close(): void {
  if (submitting.value) return;
  emit('update:open', false);
}

async function submit(): Promise<void> {
  const issue = localIssue();
  if (issue) {
    message.warning($t(`page.enrollment.guardian.issues.${issue}`));
    return;
  }

  submitting.value = true;
  failure.value = null;
  try {
    const commandId = crypto.randomUUID();
    if (mode.value === 'add' || !props.contact) {
      await addGuardianContactApi(
        props.studentId,
        buildAddGuardianContactRequest(toForm(), commandId),
      );
      message.success($t('page.enrollment.guardian.addSuccess'));
    } else {
      await reviseGuardianContactApi(
        props.contact.contactId,
        buildReviseGuardianContactRequest(toForm(), commandId),
      );
      message.success($t('page.enrollment.guardian.editSuccess'));
    }
    emit('saved');
    emit('update:open', false);
  } catch (error) {
    const response = pickApiResponse(error);
    failure.value = resolveErrorMessage(
      response?.code,
      response?.msg ?? (error as Error)?.message,
      $t('page.enrollment.guardian.failed'),
    );
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Modal
    :cancel-text="$t('page.enrollment.guardian.cancel')"
    :confirm-loading="submitting"
    :ok-text="$t('page.enrollment.guardian.submit')"
    :open="open"
    :title="
      mode === 'add'
        ? $t('page.enrollment.guardian.addTitle')
        : $t('page.enrollment.guardian.editTitle')
    "
    :width="520"
    @cancel="close"
    @ok="submit"
  >
    <Form layout="vertical">
      <FormItem
        :help="$t('page.enrollment.guardian.nameHint')"
        :label="$t('page.enrollment.guardian.name')"
      >
        <Input
          v-model:value="form.name"
          :maxlength="GUARDIAN_NAME_MAX_LENGTH"
          allow-clear
          :placeholder="$t('page.enrollment.guardian.name')"
        />
      </FormItem>

      <FormItem
        :help="
          mode === 'edit'
            ? $t('page.enrollment.guardian.phoneImmutableHint')
            : $t('page.enrollment.guardian.phoneHint')
        "
        :label="$t('page.enrollment.guardian.phone')"
        required
      >
        <Input
          v-model:value="form.phone"
          :maxlength="GUARDIAN_PHONE_LENGTH"
          :placeholder="$t('page.enrollment.guardian.phoneHint')"
        />
      </FormItem>

      <FormItem
        :help="$t('page.enrollment.guardian.relationHint')"
        :label="$t('page.enrollment.guardian.relation')"
      >
        <!-- 关系是自由文本（D15）：`AutoComplete` 只是省打字，**不得**换成 Select -->
        <AutoComplete
          v-model:value="form.relation"
          :options="relationOptions"
          :placeholder="$t('page.enrollment.guardian.relationSearchHint')"
          allow-clear
          style="width: 100%"
        />
      </FormItem>

      <Alert
        v-if="mode === 'edit'"
        class="mb-0"
        :description="`${$t('page.enrollment.guardian.clearNameHint')} / ${$t('page.enrollment.guardian.clearRelationHint')}`"
        show-icon
        type="info"
      />
    </Form>

    <Alert
      v-if="failure"
      class="mt-3"
      :message="failure"
      show-icon
      type="error"
    />
  </Modal>
</template>
