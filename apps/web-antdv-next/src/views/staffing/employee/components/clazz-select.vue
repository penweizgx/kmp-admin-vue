<script lang="ts" setup>
import type { ClazzView } from '#/api/clazz';

import { ref } from 'vue';

import { Alert, Button, Space } from 'antdv-next';

import { ClazzSelect } from '#/components/clazz';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

/** 加载当前校区的活跃班级候选；缺读取权限时不发请求。 */
defineOptions({ name: 'EmployeeClazzSelect' });

withDefaults(
  defineProps<{
    disabled?: boolean;
    modelValue?: null | string;
    placeholder?: string;
    /** 一次拉取条数上限（T7 的 `size` 上限 200）。 */
    size?: number;
  }>(),
  {
    disabled: false,
    modelValue: null,
    placeholder: undefined,
    size: 200,
  },
);

const emit = defineEmits<{
  /** 回传选中班级（清空时回传 `null`）：父级据 `status` 决定提交是否可用。 */
  (event: 'resolved', clazz: ClazzView | null): void;
  (event: 'update:modelValue', value: null | string): void;
}>();

const access = useEmployeeAccess();
const selectRef = ref<InstanceType<typeof ClazzSelect>>();
const status = ref({
  activeCount: 0,
  failed: false,
  loaded: false,
  loading: false,
});

function handleUpdate(value: string | undefined) {
  emit('update:modelValue', value ?? null);
}

function handleStatusChange(next: {
  activeCount: number;
  failed: boolean;
  loaded: boolean;
  loading: boolean;
}) {
  status.value = next;
}

function reload() {
  selectRef.value?.reload();
}
</script>

<template>
  <div class="w-full">
    <Space class="w-full">
      <ClazzSelect
        ref="selectRef"
        :allow-closed="false"
        :disabled="disabled || !access.canReadClazz.value"
        :model-value="modelValue"
        :placeholder="
          placeholder ?? $t('page.staffing.employee.teaching.clazzPlaceholder')
        "
        :show-campus="true"
        :size="size"
        class="min-w-[320px]"
        @resolved="emit('resolved', $event)"
        @status-change="handleStatusChange"
        @update:model-value="handleUpdate"
      />
      <Button
        :disabled="!access.canReadClazz.value"
        :loading="status.loading"
        :title="$t('page.staffing.employee.teaching.reloadClazzes')"
        @click="reload"
      >
        {{ $t('page.staffing.employee.org.reload') }}
      </Button>
    </Space>

    <Alert
      v-if="!access.canReadClazz.value"
      class="mt-2"
      :message="$t('page.staffing.employee.teaching.noClazzReadPermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="status.failed"
      class="mt-2"
      :message="$t('page.staffing.employee.teaching.clazzesLoadFailed')"
      show-icon
      type="error"
    />
    <Alert
      v-else-if="status.loaded && status.activeCount === 0"
      class="mt-2"
      :message="$t('page.staffing.employee.teaching.clazzesEmpty')"
      show-icon
      type="warning"
    />
  </div>
</template>
