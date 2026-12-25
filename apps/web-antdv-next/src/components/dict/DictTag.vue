<script lang="ts" setup>
import { computed } from 'vue';

import { Tag } from 'antdv-next';

import { useOptionalDictStore } from '#/store/dict';

defineOptions({ name: 'DictTag' });

const props = withDefaults(
  defineProps<{
    color?: string;
    dictCode: string;
    emptyText?: string;
    fallback?: string;
    value?: null | string;
  }>(),
  {
    color: undefined,
    emptyText: '—',
    fallback: undefined,
    value: null,
  },
);

const dictStore = useOptionalDictStore();

const item = computed(() => dictStore?.getItem(props.dictCode, props.value));
const label = computed(() =>
  props.value
    ? (dictStore?.getLabel(props.dictCode, props.value, props.fallback) ??
      props.fallback ??
      props.value)
    : props.emptyText,
);
const resolvedColor = computed(() => props.color ?? item.value?.tagColor ?? undefined);
</script>

<template>
  <span v-if="!value" class="text-muted-foreground">{{ emptyText }}</span>
  <Tag v-else :color="resolvedColor">{{ label }}</Tag>
</template>
