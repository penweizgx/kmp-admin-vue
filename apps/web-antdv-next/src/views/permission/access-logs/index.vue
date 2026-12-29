<script lang="ts" setup>
import AccessLogWorkbenchView from '#/views/access-log/AccessLogWorkbenchView.vue';

defineOptions({ name: 'TenantAccessLogsPage' });
</script>

<template>
  <AccessLogWorkbenchView mode="tenant" />
</template>
