<script lang="ts" setup>
import AccessLogWorkbenchView from '#/views/access-log/AccessLogWorkbenchView.vue';

defineOptions({ name: 'PlatformAccessLogsPage' });
</script>

<template>
  <AccessLogWorkbenchView mode="platform" />
</template>
