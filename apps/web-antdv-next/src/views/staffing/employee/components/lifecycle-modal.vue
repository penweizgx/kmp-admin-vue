<script lang="ts" setup>
import type { EmployeeView } from '#/api/employee';

import { computed, ref, watch } from 'vue';

import { Alert, Form, FormItem, Input, message, Modal } from 'antdv-next';

import { deleteEmployeeApi, resignEmployeeApi } from '#/api/employee';
import { describeEmployeeError } from '#/api/employee-utils';
import { openTeachingCount } from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

/** 注销或彻底删除员工前展示不可逆后果；可用性由服务端状态与权限决定。 */
const props = defineProps<{
  employee: EmployeeView | null;
  mode: 'delete' | 'resign';
  open: boolean;
}>();

const emit = defineEmits<{
  /** 删除成功：详情页必须离开（该员工的详情从此不存在）。 */
  deleted: [];
  saved: [recordedEvents: number];
  'update:open': [boolean];
}>();

const access = useEmployeeAccess();
const reason = ref('');
const submitting = ref(false);
const actionError = ref<null | string>(null);

const openTeaching = computed(() =>
  openTeachingCount(props.employee?.teachings),
);
const linked = computed(() => Boolean(props.employee?.accountId));

/** 彻底删除是否被"1 小时窗口 / 未注销"拦下（**只读后端下发值**）。 */
const purgeBlocked = computed(
  () => props.mode === 'delete' && !props.employee?.canPurgeDirectly,
);

const canSubmit = computed(
  () => !purgeBlocked.value && Boolean(props.employee),
);

watch(
  () => [props.open, props.mode, props.employee?.employeeId] as const,
  ([open]) => {
    if (!open) return;
    reason.value = '';
    actionError.value = null;
  },
  { immediate: true },
);

function close() {
  emit('update:open', false);
}

async function submit() {
  const employee = props.employee;
  if (!employee) return;
  submitting.value = true;
  actionError.value = null;
  try {
    const payload = reason.value.trim()
      ? { reason: reason.value.trim() }
      : undefined;
    const receipt =
      props.mode === 'resign'
        ? await resignEmployeeApi(employee.employeeId, payload)
        : await deleteEmployeeApi(employee.employeeId, payload);
    message.success(
      $t(
        props.mode === 'resign'
          ? 'page.staffing.employee.lifecycle.resignSuccess'
          : 'page.staffing.employee.lifecycle.deleteSuccess',
      ),
    );
    if (props.mode === 'delete') {
      emit('deleted');
    } else {
      emit('saved', receipt.recordedEvents);
    }
    close();
  } catch (error) {
    actionError.value = describeEmployeeError(error).message;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Modal
    :cancel-text="$t('page.staffing.employee.common.cancel')"
    :confirm-loading="submitting"
    :ok-button-props="{ danger: mode === 'delete', disabled: !canSubmit }"
    :ok-text="
      $t(
        mode === 'resign'
          ? 'page.staffing.employee.lifecycle.resignSubmit'
          : 'page.staffing.employee.lifecycle.deleteSubmit',
      )
    "
    :open="open"
    :title="
      $t(
        mode === 'resign'
          ? 'page.staffing.employee.lifecycle.resignTitle'
          : 'page.staffing.employee.lifecycle.deleteTitle',
      )
    "
    @cancel="close"
    @ok="submit"
  >
    <p v-if="employee" class="font-medium">
      {{ employee.name }}（{{ employee.employeeId }}）
    </p>

    <!-- 注销：终止态，级联影响必须逐条列出 -->
    <template v-if="mode === 'resign'">
      <Alert
        class="my-3"
        :message="$t('page.staffing.employee.lifecycle.resignWarning')"
        show-icon
        type="error"
      />
      <ul class="text-muted-foreground mb-3 list-disc pl-5 text-sm">
        <li>{{ $t('page.staffing.employee.lifecycle.resignEffectLogin') }}</li>
        <li>
          {{
            $t('page.staffing.employee.lifecycle.resignEffectTeaching', {
              count: openTeaching,
            })
          }}
        </li>
        <li v-if="linked">
          {{ $t('page.staffing.employee.lifecycle.resignEffectAccount') }}
        </li>
        <li>
          {{ $t('page.staffing.employee.lifecycle.resignEffectIrreversible') }}
        </li>
      </ul>
      <Alert
        v-if="!access.canResignEmployee"
        class="mb-3"
        :message="$t('page.staffing.employee.lifecycle.noResignPermission')"
        show-icon
        type="warning"
      />
    </template>

    <!-- 彻底删除：可用性只看 canPurgeDirectly -->
    <template v-else>
      <Alert
        v-if="purgeBlocked"
        class="my-3"
        :description="$t('page.staffing.employee.lifecycle.purgeBlockedDetail')"
        :message="$t('page.staffing.employee.lifecycle.purgeBlocked')"
        show-icon
        type="warning"
      />
      <Alert
        v-else
        class="my-3"
        :description="$t('page.staffing.employee.lifecycle.deleteHintDetail')"
        :message="$t('page.staffing.employee.lifecycle.deleteHint')"
        show-icon
        type="error"
      />
      <Alert
        v-if="!access.canDeleteEmployee"
        class="mb-3"
        :message="$t('page.staffing.employee.lifecycle.noDeletePermission')"
        show-icon
        type="warning"
      />
    </template>

    <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
      <FormItem :label="$t('page.staffing.employee.lifecycle.reason')">
        <Input.TextArea
          v-model:value="reason"
          :placeholder="
            $t('page.staffing.employee.lifecycle.reasonPlaceholder')
          "
          :rows="2"
        />
      </FormItem>
    </Form>

    <Alert
      v-if="actionError"
      class="mt-3"
      :message="actionError"
      show-icon
      type="error"
    />
  </Modal>
</template>
