<script lang="ts" setup>
import type { ClazzView } from '#/api/clazz';

import { computed, onMounted, ref, watch } from 'vue';

import { Alert, Button, Select, Space } from 'antdv-next';

import { listClazzesApi } from '#/api/clazz';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';

/** 加载当前租户的班级候选；缺读取权限时不发请求。 */
defineOptions({ name: 'EmployeeClazzSelect' });

const props = withDefaults(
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

const currentCampus = useCampusStore();
const access = useEmployeeAccess();
const clazzes = ref<ClazzView[]>([]);
const loading = ref(false);
const loadFailed = ref(false);
const loaded = ref(false);

async function loadClazzes() {
  if (!access.canReadClazz.value) return;
  loading.value = true;
  loadFailed.value = false;
  try {
    const page = await listClazzesApi({
      campusId: currentCampus.campusId,
      page: 1,
      size: props.size,
    });
    clazzes.value = page.items;
    loaded.value = true;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(loadClazzes);

watch(
  () => access.canReadClazz.value,
  (allowed) => {
    if (allowed) {
      void loadClazzes();
    } else {
      clazzes.value = [];
      loaded.value = false;
    }
  },
);

/** 展示名：服务端派生名（形如「小班·太阳班」）+ 校区名，前端不合成任何年级信息。 */
function labelOf(clazz: ClazzView): string {
  const name = clazz.displayName || clazz.name;
  const campus = clazz.campusName ? `${clazz.campusName} / ` : '';
  const closed = clazz.status === 'CLOSED';
  return closed
    ? `${campus}${name}（${$t('page.staffing.employee.teaching.clazzClosed')}）`
    : `${campus}${name}`;
}

const options = computed(() =>
  clazzes.value.map((clazz) => ({
    disabled: clazz.status === 'CLOSED',
    label: labelOf(clazz),
    value: clazz.clazzId,
  })),
);

const closedCount = computed(
  () => clazzes.value.filter((clazz) => clazz.status === 'CLOSED').length,
);

function onChange(value: unknown) {
  const raw = value === undefined ? null : String(value);
  emit('update:modelValue', raw);
  emit(
    'resolved',
    clazzes.value.find((clazz) => clazz.clazzId === raw) ?? null,
  );
}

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
        :disabled="disabled || !access.canReadClazz"
        :filter-option="filterOption"
        :loading="loading"
        :options="options"
        :placeholder="
          placeholder ?? $t('page.staffing.employee.teaching.clazzPlaceholder')
        "
        :value="modelValue ?? undefined"
        class="min-w-[320px]"
        option-filter-prop="label"
        show-search
        @change="onChange"
      />
      <Button
        :disabled="!access.canReadClazz"
        :loading="loading"
        :title="$t('page.staffing.employee.teaching.reloadClazzes')"
        @click="loadClazzes"
      >
        {{ $t('page.staffing.employee.org.reload') }}
      </Button>
    </Space>

    <Alert
      v-if="!access.canReadClazz"
      class="mt-2"
      :message="$t('page.staffing.employee.teaching.noClazzReadPermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="loadFailed"
      class="mt-2"
      :message="$t('page.staffing.employee.teaching.clazzesLoadFailed')"
      show-icon
      type="error"
    />
    <Alert
      v-else-if="loaded && clazzes.length === 0"
      class="mt-2"
      :message="$t('page.staffing.employee.teaching.clazzesEmpty')"
      show-icon
      type="warning"
    />
    <div v-else-if="closedCount > 0" class="text-muted-foreground mt-2 text-xs">
      {{ $t('page.staffing.employee.teaching.clazzClosedHint') }}
    </div>
  </div>
</template>
