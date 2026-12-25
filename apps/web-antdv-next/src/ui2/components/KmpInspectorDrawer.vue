<script setup lang="ts">
import type { KmpStatusTone } from './KmpStatusPill.vue';

import { Drawer } from 'antdv-next';

import KmpStatusPill from './KmpStatusPill.vue';

defineOptions({ name: 'KmpInspectorDrawer' });

withDefaults(
  defineProps<{
    open: boolean;
    statusLabel?: string;
    statusTone?: KmpStatusTone;
    subtitle?: string;
    title: string;
    width?: number;
  }>(),
  {
    statusLabel: undefined,
    statusTone: 'neutral',
    subtitle: undefined,
    width: 520,
  },
);

const emit = defineEmits<{
  close: [];
  'update:open': [open: boolean];
}>();

function handleClose() {
  emit('update:open', false);
  emit('close');
}
</script>

<template>
  <Drawer
    :closable="true"
    :destroy-on-hidden="false"
    :keyboard="true"
    :open="open"
    placement="right"
    :root-class-name="'kmp-inspector-drawer-root'"
    :size="width"
    @close="handleClose"
  >
    <template #title>
      <div
        class="kmp-inspector-drawer__header"
        data-testid="kmp-inspector-drawer"
      >
        <div class="kmp-inspector-drawer__title-row">
          <span class="kmp-inspector-drawer__title">{{ title }}</span>
          <slot name="status">
            <KmpStatusPill
              v-if="statusLabel"
              :label="statusLabel"
              :tone="statusTone"
            />
          </slot>
        </div>
        <div v-if="subtitle" class="kmp-inspector-drawer__subtitle kmp-tabular">
          {{ subtitle }}
        </div>
      </div>
    </template>

    <template v-if="$slots['header-actions']" #extra>
      <div class="kmp-inspector-drawer__actions">
        <slot name="header-actions"></slot>
      </div>
    </template>

    <div class="kmp-inspector-drawer__body">
      <slot></slot>
    </div>

    <template v-if="$slots.footer" #footer>
      <div class="kmp-inspector-drawer__footer">
        <slot name="footer"></slot>
      </div>
    </template>
  </Drawer>
</template>

<style scoped>
.kmp-inspector-drawer__header {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.kmp-inspector-drawer__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.kmp-inspector-drawer__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--kmp-text-primary);
  line-height: 1.3;
}

.kmp-inspector-drawer__subtitle {
  font-size: 12px;
  font-weight: 400;
  color: var(--kmp-text-muted);
}

.kmp-inspector-drawer__actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.kmp-inspector-drawer__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.kmp-inspector-drawer__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
</style>
