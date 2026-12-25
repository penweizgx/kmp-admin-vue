<script setup lang="ts">
defineOptions({ name: 'KmpStatusPill' });

export type KmpStatusTone =
  | 'danger'
  | 'info'
  | 'neutral'
  | 'success'
  | 'warning';

withDefaults(
  defineProps<{
    label: string;
    tone?: KmpStatusTone;
  }>(),
  {
    tone: 'neutral',
  },
);
</script>

<template>
  <span
    class="kmp-status-pill"
    :class="`kmp-status-pill--${tone}`"
    :data-tone="tone"
    data-testid="kmp-status-pill"
  >
    <span aria-hidden="true" class="kmp-status-pill__dot"></span>
    <span class="kmp-status-pill__label">{{ label }}</span>
  </span>
</template>

<style scoped>
.kmp-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 8px;
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}

.kmp-status-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  flex-shrink: 0;
}

.kmp-status-pill--success {
  background: var(--kmp-status-success-bg);
  color: var(--kmp-status-success-fg);
}
.kmp-status-pill--success .kmp-status-pill__dot {
  background: var(--kmp-status-success-dot);
}

.kmp-status-pill--info {
  background: var(--kmp-status-info-bg);
  color: var(--kmp-status-info-fg);
}
.kmp-status-pill--info .kmp-status-pill__dot {
  background: var(--kmp-status-info-dot);
}

.kmp-status-pill--warning {
  background: var(--kmp-status-warning-bg);
  color: var(--kmp-status-warning-fg);
}
.kmp-status-pill--warning .kmp-status-pill__dot {
  background: var(--kmp-status-warning-dot);
}

.kmp-status-pill--danger {
  background: var(--kmp-status-danger-bg);
  color: var(--kmp-status-danger-fg);
}
.kmp-status-pill--danger .kmp-status-pill__dot {
  background: var(--kmp-status-danger-dot);
}

.kmp-status-pill--neutral {
  background: var(--kmp-status-neutral-bg);
  color: var(--kmp-status-neutral-fg);
}
.kmp-status-pill--neutral .kmp-status-pill__dot {
  background: var(--kmp-status-neutral-dot);
}
</style>
