<script lang="ts" setup>
import AccessLogQueryView from '#/views/access-log/AccessLogQueryView.vue';

defineOptions({ name: 'TenantAccessLogsPage' });
</script>

<template>
  <AccessLogQueryView mode="tenant" />
</template>
