<script lang="ts" setup>
import type { OrganizationNodeOption } from '../utils/org-options';

import { computed, ref, watch } from 'vue';

import { Alert, Button, Select, Space, Spin } from 'antdv-next';

import { listOrgNodesApi } from '#/api/org-node';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

import {
  shouldClearDepartmentsOnUnitChange,
  toDepartmentOptions,
} from '../utils/org-options';

/** 加载指定单位的部门候选；变更单位后清空旧选择。 */
defineOptions({ name: 'EmployeeDepartmentSelect' });

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    /** 已选部门 id（整体替换语义下的全量）。 */
    modelValue?: string[];
    /** 所属单位 id；为空时**不发请求**（没有单位就无从谈"该单位下的部门"）。 */
    unitId?: null | string;
  }>(),
  {
    disabled: false,
    modelValue: () => [],
    unitId: null,
  },
);

const emit = defineEmits<{
  /** 部门清单变化（含"换单位后被动清空"）都要回传，避免父级留着过期选择。 */
  (event: 'update:modelValue', value: string[]): void;
}>();

const access = useEmployeeAccess();
const nodes = ref<OrganizationNodeOption[]>([]);
const loading = ref(false);
const loadFailed = ref(false);
const loaded = ref(false);

async function loadDepartments(unitId: null | string | undefined) {
  if (!access.canReadOrgNode.value || !unitId) return;
  loading.value = true;
  loadFailed.value = false;
  try {
    nodes.value = toDepartmentOptions(
      await listOrgNodesApi({ parentId: unitId }),
    );
    loaded.value = true;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

/**
 * 上一次**生效**的单位 id（非响应式，随组件实例存活）。
 *
 * 它存在的唯一理由是区分"单位真的换了"与"组件刚挂载"：只有前者才该清空已选。
 */
let lastUnitId: null | string | undefined;

watch(
  () => [props.unitId, access.canReadOrgNode.value] as const,
  ([unitId, allowed]) => {
    if (!allowed || !unitId) {
      nodes.value = [];
      loaded.value = false;
      return;
    }
    // 换单位 ⇒ 原有部门挂载一定不属于新单位：先清空选择再取新清单。
    //
    // ⚠️ **只能清"换单位"，绝不能清"首次挂载"**：部门挂载弹窗会在打开时把"当前挂载"
    // 回填进 `v-model`，而本组件是随弹窗**首次渲染**才挂载的 —— `immediate: true` 的回调
    // 正好在那一刻执行。曾经写的是 `if (props.modelValue.length > 0) emit(...)`，于是刚回填的
    // 挂载**当场被清掉**：界面显示"已清空全部选择"、保存按钮点亮，用户**什么都不点**
    // 就能静默摘掉全部部门（真机自测抓到，见 PLAN §6.6 D6）。判据抽成了纯函数并有用例。
    if (
      shouldClearDepartmentsOnUnitChange(
        lastUnitId,
        unitId,
        props.modelValue.length,
      )
    ) {
      emit('update:modelValue', []);
    }
    lastUnitId = unitId;
    void loadDepartments(unitId);
  },
  { immediate: true },
);

const options = computed(() =>
  // `toDepartmentOptions` 已按 `nodeType === 'DEPARTMENT'` 过滤（纯逻辑在 utils 里，有用例）
  nodes.value.map((node) => ({ label: node.label, value: node.nodeId })),
);

const selected = computed(() => props.modelValue ?? []);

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
    <Space class="w-full">
      <Select
        :disabled="disabled || !access.canReadOrgNode || !unitId"
        :filter-option="filterOption"
        :loading="loading"
        :options="options"
        :placeholder="
          unitId
            ? $t('page.staffing.employee.org.departmentPlaceholder')
            : $t('page.staffing.employee.org.pickUnitFirst')
        "
        :value="selected"
        class="min-w-[320px]"
        mode="multiple"
        option-filter-prop="label"
        show-search
        @change="
          (value: unknown) =>
            emit('update:modelValue', (value as string[]) ?? [])
        "
      />
      <Button
        :disabled="!unitId || !access.canReadOrgNode"
        :loading="loading"
        :title="$t('page.staffing.employee.org.reloadDepartments')"
        @click="loadDepartments(unitId)"
      >
        {{ $t('page.staffing.employee.org.reload') }}
      </Button>
    </Space>

    <Spin v-if="loading" class="mt-2 block" size="small" />

    <Alert
      v-if="!access.canReadOrgNode"
      class="mt-2"
      :message="$t('page.staffing.employee.org.noOrgReadPermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="!unitId"
      class="mt-2"
      :message="$t('page.staffing.employee.org.pickUnitFirstHint')"
      show-icon
      type="info"
    />
    <Alert
      v-else-if="loadFailed"
      class="mt-2"
      :message="$t('page.staffing.employee.org.departmentsLoadFailed')"
      show-icon
      type="error"
    />
    <Alert
      v-else-if="loaded && nodes.length === 0"
      class="mt-2"
      :message="$t('page.staffing.employee.org.departmentsEmpty')"
      :description="$t('page.staffing.employee.org.departmentsEmptyDesc')"
      show-icon
      type="warning"
    />
    <div
      v-else-if="selected.length === 0"
      class="text-muted-foreground mt-2 text-xs"
    >
      {{ $t('page.staffing.employee.org.departmentsNoneSelected') }}
    </div>
  </div>
</template>
