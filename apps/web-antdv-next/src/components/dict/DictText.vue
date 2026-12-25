<script lang="ts" setup>
import { computed } from 'vue';

import { useOptionalDictStore } from '#/store/dict';

defineOptions({ name: 'DictText' });

const props = withDefaults(
  defineProps<{
    dictCode: string;
    emptyText?: string;
    fallback?: string;
    value?: null | string;
  }>(),
  {
    emptyText: '—',
    fallback: undefined,
    value: null,
  },
);

const dictStore = useOptionalDictStore();

const text = computed(() => {
  if (!props.value) return props.emptyText;
  return (
    dictStore?.getLabel(props.dictCode, props.value, props.fallback) ??
    props.fallback ??
    props.value
  );
});
</script>

<template>
  <span>{{ text }}</span>
</template>
