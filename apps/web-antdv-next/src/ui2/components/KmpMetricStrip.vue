<script setup lang="ts">
defineOptions({ name: 'KmpMetricStrip' });

export type KmpMetricTone = 'danger' | 'default' | 'info' | 'success' | 'warning';

export interface KmpMetricItem {
  key: string;
  label: string;
  sub?: string;
  tone?: KmpMetricTone;
  value: number | string;
}

defineProps<{
  items: KmpMetricItem[];
}>();
</script>

<template>
  <section
    aria-label="关键指标概览"
    class="kmp-metric-strip"
    data-testid="kmp-metric-strip"
  >
    <div
      v-for="item in items"
      :key="item.key"
      class="kmp-metric-strip__cell"
      :data-testid="`kmp-metric-item-${item.key}`"
    >
      <div class="kmp-metric-strip__label">{{ item.label }}</div>
      <div
        class="kmp-metric-strip__value kmp-tabular"
        :class="`kmp-metric-strip__value--${item.tone ?? 'default'}`"
      >
        {{ item.value }}
      </div>
      <div v-if="item.sub" class="kmp-metric-strip__sub kmp-tabular">
        {{ item.sub }}
      </div>
    </div>
  </section>
</template>

<style scoped>
.kmp-metric-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
  overflow: hidden;
}

.kmp-metric-strip__cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 13px 16px;
  border-right: 1px solid var(--kmp-border-subtle);
  min-width: 0;
}

.kmp-metric-strip__cell:last-child {
  border-right: none;
}

.kmp-metric-strip__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.kmp-metric-strip__value {
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--kmp-text-primary);
}

.kmp-metric-strip__value--info {
  color: var(--kmp-primary-text);
}

.kmp-metric-strip__value--success {
  color: var(--kmp-status-success-fg);
}

.kmp-metric-strip__value--warning {
  color: var(--kmp-status-warning-fg);
}

.kmp-metric-strip__value--danger {
  color: var(--kmp-status-danger-fg);
}

.kmp-metric-strip__sub {
  font-size: 12px;
  color: var(--kmp-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
