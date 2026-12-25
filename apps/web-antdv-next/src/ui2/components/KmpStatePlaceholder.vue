<script setup lang="ts">
import { computed } from 'vue';

import { Button } from 'antdv-next';

defineOptions({ name: 'KmpStatePlaceholder' });

export type KmpPlaceholderMode =
  | 'empty'
  | 'error'
  | 'loading'
  | 'nomatch'
  | 'readonly';

const props = withDefaults(
  defineProps<{
    actionText?: string;
    description?: string;
    mode: KmpPlaceholderMode;
    title?: string;
  }>(),
  {
    actionText: undefined,
    description: undefined,
    title: undefined,
  },
);

const emit = defineEmits<{
  action: [];
}>();

const defaultMeta = computed(() => {
  switch (props.mode) {
    case 'empty': {
      return {
        description: '当前校区暂无可展示的业务记录，可发起首笔操作。',
        glyph: '○',
        title: '暂无数据',
      };
    }
    case 'error': {
      return {
        description: '请求服务超时或暂时不可用，请重试或稍后再试。',
        glyph: '!',
        title: '加载失败',
      };
    }
    case 'loading': {
      return {
        description: '正在同步当前校区账单数据...',
        glyph: '…',
        title: '加载中',
      };
    }
    case 'nomatch': {
      return {
        description: '未找到符合当前筛选条件的记录，可尝试重置筛选。',
        glyph: '∅',
        title: '无匹配结果',
      };
    }
    case 'readonly': {
      return {
        description: '当前账号仅拥有查看权限，写操作入口已按权限策略收起。',
        glyph: '🔒',
        title: '只读模式',
      };
    }
  }
});

const resolvedTitle = computed(() => props.title ?? defaultMeta.value.title);
const resolvedDescription = computed(
  () => props.description ?? defaultMeta.value.description,
);
</script>

<template>
  <div
    class="kmp-state-placeholder"
    :class="`kmp-state-placeholder--${mode}`"
    :data-mode="mode"
    data-testid="kmp-state-placeholder"
  >
    <template v-if="mode === 'loading'">
      <div
        aria-busy="true"
        aria-label="加载骨架屏"
        class="kmp-state-placeholder__skeleton"
      >
        <div
          v-for="row in 5"
          :key="row"
          class="kmp-state-placeholder__skeleton-row"
        >
          <span class="kmp-sk-block kmp-sk-w-18"></span>
          <span class="kmp-sk-block kmp-sk-w-22"></span>
          <span class="kmp-sk-block kmp-sk-w-16"></span>
          <span class="kmp-sk-block kmp-sk-w-14"></span>
          <span class="kmp-sk-block kmp-sk-w-12"></span>
        </div>
      </div>
    </template>

    <template v-else-if="mode === 'readonly'">
      <div class="kmp-state-placeholder__readonly-bar">
        <span aria-hidden="true" class="kmp-state-placeholder__readonly-dot">
        </span>
        <div class="kmp-state-placeholder__readonly-text">
          <span class="kmp-state-placeholder__readonly-title">
            {{ resolvedTitle }}
          </span>
          <span class="kmp-state-placeholder__readonly-desc">
            {{ resolvedDescription }}
          </span>
        </div>
        <Button
          v-if="actionText"
          data-testid="kmp-state-placeholder-action"
          size="small"
          @click="emit('action')"
        >
          {{ actionText }}
        </Button>
      </div>
    </template>

    <template v-else>
      <div class="kmp-state-placeholder__card">
        <div
          aria-hidden="true"
          class="kmp-state-placeholder__glyph"
          :class="`is-${mode}`"
        >
          {{ defaultMeta.glyph }}
        </div>
        <h3 class="kmp-state-placeholder__title">{{ resolvedTitle }}</h3>
        <p class="kmp-state-placeholder__desc">{{ resolvedDescription }}</p>
        <Button
          v-if="actionText"
          data-testid="kmp-state-placeholder-action"
          :type="mode === 'error' ? 'primary' : 'default'"
          @click="emit('action')"
        >
          {{ actionText }}
        </Button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.kmp-state-placeholder {
  width: 100%;
}

.kmp-state-placeholder__skeleton {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
  overflow: hidden;
}

.kmp-state-placeholder__skeleton-row {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 48px;
  padding: 0 16px;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.kmp-state-placeholder__skeleton-row:last-child {
  border-bottom: none;
}

.kmp-sk-block {
  height: 12px;
  border-radius: 4px;
  background: linear-gradient(
    90deg,
    var(--kmp-shimmer-a) 25%,
    var(--kmp-shimmer-b) 50%,
    var(--kmp-shimmer-a) 75%
  );
  background-size: 200% 100%;
}

.kmp-sk-w-18 {
  width: 18%;
}
.kmp-sk-w-22 {
  width: 24%;
}
.kmp-sk-w-16 {
  width: 16%;
}
.kmp-sk-w-14 {
  width: 14%;
}
.kmp-sk-w-12 {
  width: 12%;
  margin-left: auto;
}

.kmp-state-placeholder__readonly-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
}

.kmp-state-placeholder__readonly-dot {
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background: var(--kmp-status-warning-dot);
  flex-shrink: 0;
}

.kmp-state-placeholder__readonly-text {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
}

.kmp-state-placeholder__readonly-title {
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.kmp-state-placeholder__readonly-desc {
  color: var(--kmp-text-secondary);
}

.kmp-state-placeholder__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 40px 24px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
}

.kmp-state-placeholder__glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 9999px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  color: var(--kmp-text-muted);
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 12px;
}

.kmp-state-placeholder__glyph.is-error {
  background: var(--kmp-status-danger-bg);
  border-color: transparent;
  color: var(--kmp-status-danger-fg);
}

.kmp-state-placeholder__title {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.kmp-state-placeholder__desc {
  margin: 0 0 16px;
  max-width: 360px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--kmp-text-muted);
}
</style>
