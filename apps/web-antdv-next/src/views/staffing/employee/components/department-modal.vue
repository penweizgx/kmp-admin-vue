<script lang="ts" setup>
import type { EmployeeView } from '#/api/employee';

import { computed, ref, watch } from 'vue';

import { Alert, message, Modal } from 'antdv-next';

import { assignEmployeeOrgApi } from '#/api/employee';
import { describeEmployeeError } from '#/api/employee-utils';
import {
  formatDepartments,
  formatUnitName,
} from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

import { normalizeDepartmentIds } from '../utils/org-options';
import DepartmentSelect from './department-select.vue';

/** 保存员工所属部门；候选范围限定为该员工的所属单位。 */
const props = defineProps<{
  employee: EmployeeView | null;
  open: boolean;
}>();

const emit = defineEmits<{
  saved: [recordedEvents: number];
  'update:open': [boolean];
}>();

const access = useEmployeeAccess();
const departmentIds = ref<string[]>([]);
const submitting = ref(false);
const actionError = ref<null | string>(null);

const currentIds = computed(() =>
  normalizeDepartmentIds(
    props.employee?.departments.map((item) => item.nodeId),
  ),
);

/** 提交前后都是同一集合 ⇒ 无事可做（整体替换语义下"提交相同集合"是幂等的空操作）。 */
const unchanged = computed(() => {
  const next = [...departmentIds.value].toSorted();
  const current = [...currentIds.value].toSorted();
  return (
    next.length === current.length && next.every((id, i) => id === current[i])
  );
});

const clearingAll = computed(
  () => currentIds.value.length > 0 && departmentIds.value.length === 0,
);

watch(
  () => [props.open, props.employee?.employeeId] as const,
  ([open]) => {
    if (!open) return;
    departmentIds.value = [...currentIds.value];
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
    const receipt = await assignEmployeeOrgApi(employee.employeeId, {
      departmentIds: normalizeDepartmentIds(departmentIds.value),
    });
    message.success(
      receipt.recordedEvents > 0
        ? $t('page.staffing.employee.departments.success')
        : $t('page.staffing.employee.departments.noChange'),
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
    :ok-button-props="{ disabled: unchanged }"
    :ok-text="$t('page.staffing.employee.departments.submit')"
    :open="open"
    :title="$t('page.staffing.employee.departments.title')"
    @cancel="close"
    @ok="submit"
  >
    <p v-if="employee" class="font-medium">
      {{ employee.name }}（{{ employee.employeeId }}）
    </p>
    <p v-if="employee" class="text-muted-foreground mb-3 text-sm">
      {{ $t('page.staffing.employee.departments.unit') }}
      {{ formatUnitName(employee) }}
    </p>

    <Alert
      class="mb-3"
      :description="$t('page.staffing.employee.departments.hintDetail')"
      :message="$t('page.staffing.employee.departments.hint')"
      show-icon
      type="info"
    />

    <DepartmentSelect
      v-model="departmentIds"
      :unit-id="employee?.unitId ?? null"
    />

    <p class="text-muted-foreground mt-3 text-xs">
      {{ $t('page.staffing.employee.departments.current') }}
      {{ formatDepartments(employee?.departments) }}
    </p>

    <Alert
      v-if="clearingAll"
      class="mt-3"
      :message="$t('page.staffing.employee.departments.clearAllWarning')"
      show-icon
      type="warning"
    />
    <Alert
      v-if="!access.canAssignOrg"
      class="mt-3"
      :message="$t('page.staffing.employee.departments.noPermission')"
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
