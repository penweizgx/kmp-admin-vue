<script lang="ts" setup>
import { computed, onBeforeUnmount, ref } from 'vue';

import { Button, message } from 'antdv-next';

import { $t } from '#/locales';

defineOptions({ name: 'ClazzIdText' });

const props = defineProps<{
  /** 展示时优先使用的短文本；复制时仍然使用 value */
  text?: null | string;
  /** 后端返回的 ID 或聚合版本，必须保持 string 透传 */
  value?: null | string;
}>();

const copied = ref(false);
let copiedTimer: null | number = null;

const displayText = computed(() => props.text ?? props.value ?? '');
const hasValue = computed(() => Boolean(props.value));

async function copyText(value: string) {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.append(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

async function copyValue() {
  if (!props.value) return;

  try {
    await copyText(props.value);
    copied.value = true;
    message.success($t('page.clazz.component.idText.copied'));
    if (copiedTimer) window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copied.value = false;
      copiedTimer = null;
    }, 1500);
  } catch {
    message.error($t('page.clazz.component.idText.copyFailed'));
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) window.clearTimeout(copiedTimer);
});
</script>

<template>
  <span class="inline-flex items-center gap-1">
    <code class="font-mono text-[0.9em] break-all">{{ displayText }}</code>
    <Button
      v-if="hasValue"
      :aria-label="$t('page.clazz.component.idText.copy')"
      size="small"
      type="text"
      @click="copyValue"
    >
      {{
        copied
          ? $t('page.clazz.component.idText.copied')
          : $t('page.clazz.component.idText.copy')
      }}
    </Button>
  </span>
</template>
