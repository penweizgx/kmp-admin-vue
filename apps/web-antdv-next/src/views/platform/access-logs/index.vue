<script lang="ts" setup>
import AccessLogQueryView from '#/views/access-log/AccessLogQueryView.vue';

defineOptions({ name: 'PlatformAccessLogsPage' });
</script>

<template>
  <AccessLogQueryView mode="platform" />
</template>
