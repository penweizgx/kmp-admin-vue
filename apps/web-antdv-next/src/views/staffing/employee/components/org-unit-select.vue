<script lang="ts" setup>
import type { OrganizationNodeOption } from '../utils/org-options';

import { computed, onMounted, ref, watch } from 'vue';

import { Alert, Button, Select } from 'antdv-next';

import { listOrgNodesApi } from '#/api/org-node';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

import { toUnitOptions } from '../utils/org-options';

/** 加载组织单位供表单或筛选复用，使用后端名称和路径展示选项。 */
defineOptions({ name: 'EmployeeOrgUnitSelect' });

const props = withDefaults(
  defineProps<{
    /** 筛选场景为 true（选中「全部」时回传 `null`）；表单场景必须 false。 */
    allowAll?: boolean;
    disabled?: boolean;
    placeholder?: string;
    /** 顶部单位（`nodeType === 'HQ'`）是否可选。默认可选。 */
    modelValue?: null | string;
  }>(),
  {
    allowAll: false,
    disabled: false,
    modelValue: null,
    placeholder: undefined,
  },
);

const emit = defineEmits<{
  /** 回传选中节点（清空 / 选「全部」时回传 `null`）。 */
  (event: 'resolved', node: null | OrganizationNodeOption): void;
  (event: 'update:modelValue', value: null | string): void;
}>();

/** 「全部」的内部取值；对外一律折算成 `null`。 */
const ALL_VALUE = '__ALL__';

const access = useEmployeeAccess();
const units = ref<OrganizationNodeOption[]>([]);
const loading = ref(false);
const loadFailed = ref(false);
const loaded = ref(false);

async function loadUnits() {
  if (!access.canReadOrgNode.value) return;
  loading.value = true;
  loadFailed.value = false;
  try {
    units.value = toUnitOptions(await listOrgNodesApi());
    loaded.value = true;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(loadUnits);

// 拿到权限清单是异步的（`/api/identity/me`）：权限从无到有时补一次请求，
// 从有到无时把清单清空——**不显示上一份收敛前的过期清单**。
watch(
  () => access.canReadOrgNode.value,
  (allowed) => {
    if (allowed) {
      void loadUnits();
    } else {
      units.value = [];
      loaded.value = false;
    }
  },
);

const options = computed(() => {
  const mapped = units.value.map((item) => ({
    // 单位类型（总部 / 校区）在列表里也要看得见：它决定"这个人挂在哪一层"
    label: `${item.label}（${item.nodeTypeName}）`,
    value: item.nodeId,
  }));
  if (!props.allowAll) return mapped;
  return [
    { label: $t('page.staffing.employee.filter.allUnits'), value: ALL_VALUE },
    ...mapped,
  ];
});

const selectValue = computed<string | undefined>(() => {
  if (props.modelValue) return props.modelValue;
  return props.allowAll ? ALL_VALUE : undefined;
});

function onChange(value: unknown) {
  const raw = value === ALL_VALUE || value === undefined ? null : String(value);
  emit('update:modelValue', raw);
  emit('resolved', units.value.find((node) => node.nodeId === raw) ?? null);
}

/** 本地模糊匹配：展示文案（含全路径）与 nodeId。 */
function filterOption(
  input: string,
  option?: { label?: string; value?: string },
): boolean {
  const keyword = input.trim().toLowerCase();
  if (!keyword) return true;
  return `${option?.label ?? ''} ${option?.value ?? ''}`
    .toLowerCase()
    .includes(keyword);
}
</script>

<template>
  <div class="w-full">
    <!-- 筛选用：一行内联；表单用：标签由父级 Form.Item 提供 -->
    <div class="flex w-full items-center gap-2">
      <Select
        :allow-clear="allowAll"
        :disabled="disabled || !access.canReadOrgNode"
        :filter-option="filterOption"
        :loading="loading"
        :options="options"
        :placeholder="
          placeholder ?? $t('page.staffing.employee.org.unitPlaceholder')
        "
        :value="selectValue"
        class="flex-1"
        option-filter-prop="label"
        show-search
        @change="onChange"
      />
      <Button
        :loading="loading"
        :title="$t('page.staffing.employee.org.reloadUnits')"
        @click="loadUnits"
      >
        {{ $t('page.staffing.employee.org.reload') }}
      </Button>
    </div>

    <!-- 缺读权限是"没有权限"，不是"加载失败"：两者文案与颜色都必须分开 -->
    <Alert
      v-if="!access.canReadOrgNode"
      class="mt-2"
      :message="$t('page.staffing.employee.org.noOrgReadPermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="loadFailed"
      class="mt-2"
      :message="$t('page.staffing.employee.org.unitsLoadFailed')"
      show-icon
      type="error"
    />
    <Alert
      v-else-if="loaded && units.length === 0"
      class="mt-2"
      :message="$t('page.staffing.employee.org.unitsEmpty')"
      show-icon
      type="warning"
    />
  </div>
</template>
