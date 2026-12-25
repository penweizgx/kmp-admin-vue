<script lang="ts" setup>
import { computed } from 'vue';

import { Select } from 'antdv-next';

import { useOptionalDictStore } from '#/store/dict';

defineOptions({ name: 'DictSelect' });

const props = withDefaults(
  defineProps<{
    allowClear?: boolean;
    dictCode: string;
    disabled?: boolean;
    excludeCodes?: string[];
    mode?: 'multiple' | 'tags';
    modelValue?: null | string | string[];
    placeholder?: string;
    showSearch?: boolean;
  }>(),
  {
    allowClear: true,
    disabled: false,
    excludeCodes: undefined,
    mode: undefined,
    modelValue: undefined,
    placeholder: undefined,
    showSearch: false,
  },
);

const emit = defineEmits<{
  change: [value: null | string | string[] | undefined];
  'update:modelValue': [value: null | string | string[] | undefined];
}>();

const dictStore = useOptionalDictStore();

const options = computed(() =>
  dictStore
    ? dictStore.getOptionsForValue(
        props.dictCode,
        props.modelValue,
        props.excludeCodes,
      )
    : [],
);

function handleUpdate(val: any) {
  emit('update:modelValue', val);
  emit('change', val);
}
</script>

<template>
  <Select
    :allow-clear="allowClear"
    :disabled="disabled"
    :mode="mode"
    :options="options"
    :placeholder="placeholder"
    :show-search="showSearch"
    :value="modelValue ?? undefined"
    option-filter-prop="label"
    @update:value="handleUpdate"
  />
</template>
