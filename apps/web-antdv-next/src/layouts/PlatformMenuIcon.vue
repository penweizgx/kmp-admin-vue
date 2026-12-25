<script setup lang="ts">
import { IconifyIcon } from '@vben/icons';
</script>

<template>
  <span data-kmp-platform-menu aria-hidden="true">
    <IconifyIcon icon="lucide:building" />
  </span>
</template>

<style>
.vben-menu.is-vertical
  > .vben-sub-menu:not(:first-child):has(
    > .vben-sub-menu-content [data-kmp-platform-menu],
    > [data-state] > .vben-sub-menu-content [data-kmp-platform-menu]
  ) {
  padding-top: 0.5rem;
  margin-top: 0.5rem;
  border-top: 1px solid hsl(var(--border));
}
</style>
