<script lang="ts" setup>
import type { EmployeeView } from '#/api/employee';

import { computed, ref, watch } from 'vue';

import { Alert, message, Modal } from 'antdv-next';

import { transferEmployeeApi } from '#/api/employee';
import { describeEmployeeError } from '#/api/employee-utils';
import { formatUnitName } from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

import OrgUnitSelect from './org-unit-select.vue';

/** 调整员工所属单位；提交成功后由父页面刷新当前视图。 */
const props = defineProps<{
  employee: EmployeeView | null;
  open: boolean;
}>();

const emit = defineEmits<{
  /** 成功（回执 `recordedEvents` 一并回传：0 = 与现状一致，也要如实提示）。 */
  saved: [recordedEvents: number];
  'update:open': [boolean];
}>();

const access = useEmployeeAccess();
const unitId = ref<null | string>(null);
const submitting = ref(false);
const actionError = ref<null | string>(null);

const currentUnitId = computed(() => props.employee?.unitId ?? null);
const unchanged = computed(
  () => unitId.value !== null && unitId.value === currentUnitId.value,
);

/** 重新打开时重置表单并回填当前单位（用户改不改由他自己定）。 */
watch(
  () => [props.open, props.employee?.employeeId] as const,
  ([open]) => {
    if (!open) return;
    unitId.value = currentUnitId.value;
    actionError.value = null;
  },
  { immediate: true },
);

function close() {
  emit('update:open', false);
}

async function submit() {
  const employee = props.employee;
  if (!employee || !unitId.value) return;
  submitting.value = true;
  actionError.value = null;
  try {
    const receipt = await transferEmployeeApi(employee.employeeId, {
      unitId: unitId.value,
    });
    message.success(
      receipt.recordedEvents > 0
        ? $t('page.staffing.employee.transfer.success')
        : $t('page.staffing.employee.transfer.noChange'),
    );
    emit('saved', receipt.recordedEvents);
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
    :ok-button-props="{ disabled: !unitId || unchanged }"
    :ok-text="$t('page.staffing.employee.transfer.submit')"
    :open="open"
    :title="$t('page.staffing.employee.transfer.title')"
    @cancel="close"
    @ok="submit"
  >
    <p v-if="employee" class="font-medium">
      {{ employee.name }}（{{ employee.employeeId }}）
    </p>
    <p v-if="employee" class="text-muted-foreground mb-3 text-sm">
      {{ $t('page.staffing.employee.transfer.currentUnit') }}
      {{ formatUnitName(employee) }}
    </p>

    <Alert
      class="mb-3"
      :description="$t('page.staffing.employee.transfer.hintDetail')"
      :message="$t('page.staffing.employee.transfer.hint')"
      show-icon
      type="warning"
    />

    <OrgUnitSelect v-model="unitId" />

    <div v-if="unchanged" class="text-muted-foreground mt-2 text-xs">
      {{ $t('page.staffing.employee.transfer.unchanged') }}
    </div>

    <Alert
      v-if="!access.canTransferEmployee"
      class="mt-3"
      :message="$t('page.staffing.employee.transfer.noPermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-if="actionError"
      class="mt-3"
      :message="actionError"
      show-icon
      type="error"
    />
  </Modal>
</template>
