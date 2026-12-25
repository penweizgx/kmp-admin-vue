<script setup lang="ts">
import { Alert, Button } from 'antdv-next';

defineProps<{ failed: boolean; message?: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <Alert
    v-if="failed"
    show-icon
    type="error"
    :message="message ?? '读取失败，已保留查询条件。'"
  >
    <template #action>
      <Button size="small" @click="$emit('retry')">重试</Button>
    </template>
  </Alert>
</template>
