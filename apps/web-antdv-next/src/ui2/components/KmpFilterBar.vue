<script setup lang="ts">
import { Input } from 'antdv-next';

defineOptions({ name: 'KmpFilterBar' });

export interface KmpFilterOption {
  count?: number;
  label: string;
  value: string;
}

export interface KmpFilterChip {
  key: string;
  label: string;
  value: string;
}

withDefaults(
  defineProps<{
    chips?: KmpFilterChip[];
    modelValue: string;
    options: KmpFilterOption[];
    searchPlaceholder?: string;
    searchValue?: string;
    showSearch?: boolean;
  }>(),
  {
    chips: () => [],
    searchPlaceholder: '搜索关键词...',
    searchValue: '',
    showSearch: true,
  },
);

const emit = defineEmits<{
  clearChips: [];
  removeChip: [key: string];
  'update:modelValue': [value: string];
  'update:searchValue': [value: string];
}>();

function onSearchInput(event: Event) {
  const target = event.target as HTMLInputElement | null;
  emit('update:searchValue', target?.value ?? '');
}
</script>

<template>
  <div class="kmp-filter-bar" data-testid="kmp-filter-bar">
    <div class="kmp-filter-bar__row">
      <div
        aria-label="状态筛选"
        class="kmp-filter-bar__segmented"
        role="tablist"
      >
        <button
          v-for="option in options"
          :key="option.value"
          :aria-selected="modelValue === option.value"
          class="kmp-filter-bar__seg-btn kmp-focus-ring"
          :class="{ 'is-active': modelValue === option.value }"
          :data-testid="`kmp-filter-seg-${option.value}`"
          role="tab"
          type="button"
          @click="emit('update:modelValue', option.value)"
        >
          <span>{{ option.label }}</span>
          <span
            v-if="option.count !== undefined"
            class="kmp-filter-bar__seg-count kmp-tabular"
          >
            {{ option.count }}
          </span>
        </button>
      </div>

      <div class="kmp-filter-bar__controls">
        <slot name="search">
          <Input
            v-if="showSearch"
            allow-clear
            class="kmp-filter-bar__search"
            :placeholder="searchPlaceholder"
            :value="searchValue"
            @input="onSearchInput"
            @update:value="emit('update:searchValue', $event ?? '')"
          />
        </slot>
        <slot name="extra"></slot>
      </div>
    </div>

    <div
      v-if="chips.length > 0"
      class="kmp-filter-bar__chips"
      data-testid="kmp-filter-chips"
    >
      <span class="kmp-filter-bar__chips-label">已选条件</span>
      <span
        v-for="chip in chips"
        :key="chip.key"
        class="kmp-filter-bar__chip"
        :data-testid="`kmp-filter-chip-${chip.key}`"
      >
        <span class="kmp-filter-bar__chip-name">{{ chip.label }}:</span>
        <span class="kmp-filter-bar__chip-val">{{ chip.value }}</span>
        <button
          :aria-label="`移除${chip.label}`"
          class="kmp-filter-bar__chip-close kmp-focus-ring"
          type="button"
          @click="emit('removeChip', chip.key)"
        >
          ×
        </button>
      </span>
      <button
        class="kmp-filter-bar__clear kmp-focus-ring"
        type="button"
        @click="emit('clearChips')"
      >
        清空筛选
      </button>
    </div>
  </div>
</template>

<style scoped>
.kmp-filter-bar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.kmp-filter-bar__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
}

.kmp-filter-bar__segmented {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 7px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  gap: 2px;
}

.kmp-filter-bar__seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--kmp-text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 120ms ease,
    color 120ms ease;
  white-space: nowrap;
}

.kmp-filter-bar__seg-btn:hover {
  color: var(--kmp-text-primary);
}

.kmp-filter-bar__seg-btn.is-active {
  background: var(--kmp-bg-elevated);
  color: var(--kmp-text-primary);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.kmp-filter-bar__seg-count {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.kmp-filter-bar__seg-btn.is-active .kmp-filter-bar__seg-count {
  color: var(--kmp-primary-text);
}

.kmp-filter-bar__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.kmp-filter-bar__search {
  width: 220px;
}

.kmp-filter-bar__chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.kmp-filter-bar__chips-label {
  color: var(--kmp-text-muted);
  margin-right: 2px;
}

.kmp-filter-bar__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 6px 0 8px;
  border-radius: 9999px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-primary);
}

.kmp-filter-bar__chip-name {
  color: var(--kmp-text-muted);
}

.kmp-filter-bar__chip-val {
  font-weight: 500;
}

.kmp-filter-bar__chip-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: var(--kmp-text-muted);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.kmp-filter-bar__chip-close:hover {
  background: var(--kmp-bg-hover);
  color: var(--kmp-text-primary);
}

.kmp-filter-bar__clear {
  border: none;
  background: transparent;
  color: var(--kmp-primary-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
}

.kmp-filter-bar__clear:hover {
  background: var(--kmp-primary-soft);
}
</style>
