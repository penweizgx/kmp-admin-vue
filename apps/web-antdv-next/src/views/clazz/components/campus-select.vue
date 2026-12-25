<script lang="ts" setup>
import type { CampusOption } from '../composables/useCampusContext';

import type { CampusView } from '#/api/clazz';

import { computed, onMounted, ref, watch } from 'vue';

import { Alert, Button, Select, Spin } from 'antdv-next';

import { listCampusesApi } from '#/api/clazz';
import { useCampusAccess } from '#/features/campus/useCampusAccess';
import { $t } from '#/locales';

import { useCampusContext } from '../composables/useCampusContext';

defineOptions({ name: 'ClazzCampusSelect' });

const props = withDefaults(
  defineProps<{
    /** 筛选场景需要「全部」选项；表单场景必须为 false。 */
    allowAll?: boolean;
    /**
     * 学期表单专用：提供「租户级学期（全校区通用）」显式选项（选中即 `campusId = null`）。
     *
     * 校区可空的场景**只有**租户级学期这一种，它是显式选项而不是"不选"；
     * 建班场景必须为 false（班级的 `campusId` 必填）。
     */
    allowTenantLevel?: boolean;
    disabled?: boolean;
    /** 表单场景必填（`allowAll = false`）；筛选场景可为空。 */
    placeholder?: string;
    modelValue?: null | string;
    /** 同一 scope 内共享"当前校区"；不传则使用默认 scope。 */
    scope?: string;
  }>(),
  {
    allowAll: false,
    allowTenantLevel: false,
    disabled: false,
    modelValue: undefined,
    placeholder: undefined,
    scope: 'default',
  },
);

const emit = defineEmits<{
  /** 选中项 `stage` 缺失时抛出，父页面据此禁用提交并提示。 */
  (event: 'invalid', reason: string): void;
  /**
   * 回传当前选中的校区，**由父页面据此决定年级域**；
   * 清空 / 选「全部」时回传 `null`（父页面须同步清空年级域与已选年级）。
   */
  (event: 'resolved', campus: CampusOption | null): void;
  (event: 'update:modelValue', value: null | string): void;
}>();

/** 「全部」的内部取值；对外一律折算成 `null`。 */
const ALL_VALUE = '__ALL__';

const context = useCampusContext(props.scope);
/**
 * 本组件直连 T5（`GET /api/org/campuses`），因此受 `org:node:read` 门控。
 *
 * 判定取自**校区模块的单一出口**（`CAMPUS_ACCESS_CODES.readCampus` 的唯一登记处），
 * 这里只问语义、不出现权限码字面量。缺码时**不发 T5**：发了只会拿到一次 403 红 toast，
 * 而本组件此前会把失败渲染成「校区列表加载失败」，把权限不足误导成网络错误。
 */
const access = useCampusAccess();
const campuses = ref<CampusView[]>([]);
const loading = ref(false);
const loadFailed = ref(false);
const loaded = ref(false);

/** 选中项缺 `stage` 时为 true：该项不可用于建班/建学期。 */
const selectedMissingStage = ref(false);

function toOption(campus: CampusView) {
  const label = campus.fullPath || campus.name;
  const missingStage = !campus.stage;
  return {
    // 缺 stage 的校区不可用于建班/建学期：置灰并在文案里说明原因
    disabled: missingStage,
    label: missingStage
      ? `${label}（${$t('page.clazz.component.campusSelect.missingStage')}）`
      : `${label}（${campus.stage}）`,
    value: campus.campusId,
  };
}

const campusOptions = computed(() => campuses.value.map(toOption));

const options = computed(() => {
  if (props.allowTenantLevel) {
    return [
      {
        label: $t('page.clazz.component.campusSelect.tenantLevel'),
        value: ALL_VALUE,
      },
      ...campusOptions.value,
    ];
  }
  if (!props.allowAll) return campusOptions.value;
  return [
    { label: $t('page.clazz.common.all'), value: ALL_VALUE },
    ...campusOptions.value,
  ];
});

const selectValue = computed<string | undefined>(() => {
  if (props.modelValue) return props.modelValue;
  return props.allowAll || props.allowTenantLevel ? ALL_VALUE : undefined;
});

/** 本地模糊匹配：匹配展示文案（含校区全路径）与 campusId。 */
function filterCampusOption(
  input: string,
  option?: { label?: string; value?: string },
): boolean {
  const keyword = input.trim().toLowerCase();
  if (!keyword) return true;
  const label = String(option?.label ?? '').toLowerCase();
  const id = String(option?.value ?? '').toLowerCase();
  return label.includes(keyword) || id.includes(keyword);
}

function toCampusOption(campus: CampusView): CampusOption {
  return {
    campusId: campus.campusId,
    fullPath: campus.fullPath,
    name: campus.name,
    stage: campus.stage,
  };
}

function selectCampus(value: string | undefined) {
  if (!value || value === ALL_VALUE) {
    // 清空 / 全部：父页面必须同步清空年级域
    selectedMissingStage.value = false;
    context.clearCampus();
    emit('resolved', null);
    emit('update:modelValue', null);
    return;
  }

  const campus = campuses.value.find((item) => item.campusId === value);
  if (!campus) {
    // 值由外部注入但不在当前列表中（如详情页回显）：原样透传，不报错
    selectedMissingStage.value = false;
    emit('update:modelValue', value);
    return;
  }

  const option = toCampusOption(campus);
  context.rememberCampus(option);

  if (!campus.stage) {
    selectedMissingStage.value = true;
    const reason = $t('page.clazz.component.campusSelect.missingStageHint');
    emit('invalid', reason);
    emit('resolved', null);
    emit('update:modelValue', value);
    return;
  }

  selectedMissingStage.value = false;
  emit('resolved', option);
  emit('update:modelValue', value);
}

async function loadCampuses() {
  // 缺 org:node:read 就一个请求都不发：后端 @PreAuthorize 会回 403，
  // 页面却会把红 toast + 本组件的「加载失败」一起显示，指向错误的原因
  if (!access.canReadCampus.value) {
    campuses.value = [];
    loaded.value = false;
    loadFailed.value = false;
    loading.value = false;
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  try {
    campuses.value = await listCampusesApi();
    loaded.value = true;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

// 外部把值改回时同步 context（详情页只读回显示）
watch(
  () => props.modelValue,
  (value) => {
    if (!value) {
      context.clearCampus();
      selectedMissingStage.value = false;
      return;
    }
    const campus = campuses.value.find((item) => item.campusId === value);
    if (campus) {
      context.rememberCampus(toCampusOption(campus));
      selectedMissingStage.value = !campus.stage;
    }
  },
);

onMounted(() => {
  void loadCampuses();
});

defineExpose({ reload: loadCampuses });
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center gap-2">
      <Spin :spinning="loading" class="min-w-0 flex-1">
        <Select
          :allow-clear="!disabled && allowAll"
          :disabled="
            disabled ||
            !access.canReadCampus ||
            loading ||
            campuses.length === 0
          "
          :options="options"
          :placeholder="
            placeholder || $t('page.clazz.component.campusSelect.placeholder')
          "
          :value="selectValue"
          class="w-full"
          show-search
          :filter-option="filterCampusOption"
          @change="selectCampus"
        />
      </Spin>
      <Button
        :disabled="!access.canReadCampus"
        :loading="loading"
        size="small"
        @click="loadCampuses"
      >
        {{ $t('page.clazz.common.refresh') }}
      </Button>
    </div>

    <!-- 缺读权限是"没有权限"，不是"加载失败"：两者文案与颜色都必须分开 -->
    <Alert
      v-if="!access.canReadCampus"
      :message="$t('page.clazz.component.campusSelect.noPermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="loadFailed"
      :message="$t('page.clazz.component.campusSelect.loadFailed')"
      show-icon
      type="error"
    />
    <Alert
      v-else-if="loaded && campuses.length === 0"
      :message="$t('page.clazz.component.campusSelect.empty')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="selectedMissingStage"
      :message="$t('page.clazz.component.campusSelect.missingStageHint')"
      show-icon
      type="warning"
    />
  </div>
</template>
