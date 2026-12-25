<script lang="ts" setup>
import { computed, watch } from 'vue';

import { preferences, usePreferences } from '@vben/preferences';

import { App, ConfigProvider, StyleProvider, theme } from 'antdv-next';

import { antdLocale } from '#/locales';
import { createKmpAntdTheme } from '#/ui2/antd-theme';

defineOptions({ name: 'App' });

const { isDark } = usePreferences();

const tokenTheme = computed(() => {
  const kmpTheme = createKmpAntdTheme(isDark.value);
  const algorithm = Array.isArray(kmpTheme.algorithm)
    ? [...kmpTheme.algorithm]
    : kmpTheme.algorithm
      ? [kmpTheme.algorithm]
      : [isDark.value ? theme.darkAlgorithm : theme.defaultAlgorithm];

  // antd 紧凑模式算法
  if (preferences.app.compact) {
    algorithm.push(theme.compactAlgorithm);
  }

  return {
    ...kmpTheme,
    algorithm,
  };
});

watch(
  [tokenTheme, antdLocale],
  ([themeConfig, locale]) => {
    ConfigProvider.config({ theme: themeConfig, locale });
  },
  { immediate: true },
);
</script>

<template>
  <!-- layer: antd 组件样式注入 @layer antd，让 Tailwind 工具类可以覆盖组件样式 -->
  <StyleProvider layer>
    <ConfigProvider :locale="antdLocale" :theme="tokenTheme">
      <App>
        <RouterView />
      </App>
    </ConfigProvider>
  </StyleProvider>
</template>
