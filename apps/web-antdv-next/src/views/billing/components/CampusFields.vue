<script setup lang="ts">
import type { BillingClass, BillingSubject } from '#/api/billing-types';

import { Input, Select } from 'antdv-next';

defineProps<{
  classes?: BillingClass[];
  subjects?: BillingSubject[];
  keywordLabel?: string;
}>();

defineEmits<{ search: [] }>();
const keyword = defineModel<string>('keyword');
const clazzId = defineModel<string>('clazzId');
const subjectId = defineModel<string>('subjectId');

</script>

<template>
  <label v-if="keywordLabel">
    {{ keywordLabel }}
    <Input v-model:value="keyword" allow-clear @press-enter="$emit('search')" />
  </label>
  <label v-if="classes">
    班级
    <Select
      v-model:value="clazzId"
      allow-clear
      placeholder="全部班级"
      :options="classes.map(({ id, name }) => ({ value: id, label: name }))"
    />
  </label>
  <label v-if="subjects">
    项目
    <Select
      v-model:value="subjectId"
      allow-clear
      placeholder="请选择项目"
      :options="subjects.map(({ id, name }) => ({ value: id, label: name }))"
    />
  </label>
</template>
