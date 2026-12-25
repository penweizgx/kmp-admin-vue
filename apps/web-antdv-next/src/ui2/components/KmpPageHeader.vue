<script setup lang="ts">
defineOptions({ name: 'KmpPageHeader' });

withDefaults(
  defineProps<{
    badge?: string;
    subtitle?: string;
    title: string;
  }>(),
  {
    badge: undefined,
    subtitle: undefined,
  },
);
</script>

<template>
  <header class="kmp-page-header" data-testid="kmp-page-header">
    <div class="kmp-page-header__main">
      <div class="kmp-page-header__title-row">
        <h1 class="kmp-page-header__title">{{ title }}</h1>
        <span
          v-if="badge"
          class="kmp-page-header__badge"
          data-testid="kmp-page-header-badge"
        >
          {{ badge }}
        </span>
      </div>
      <p v-if="subtitle" class="kmp-page-header__subtitle">
        {{ subtitle }}
      </p>
    </div>

    <div
      v-if="$slots.actions"
      class="kmp-page-header__actions"
      data-testid="kmp-page-header-actions"
    >
      <slot name="actions"></slot>
    </div>
  </header>
</template>

<style scoped>
.kmp-page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 16px;
  padding-bottom: 16px;
}

.kmp-page-header__main {
  min-width: 0;
  flex: 1 1 auto;
}

.kmp-page-header__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.kmp-page-header__title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--kmp-text-primary);
}

.kmp-page-header__badge {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 9999px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-secondary);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.kmp-page-header__subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--kmp-text-muted);
}

.kmp-page-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
</style>
