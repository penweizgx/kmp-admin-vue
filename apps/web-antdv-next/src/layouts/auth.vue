<script lang="ts" setup>
import { computed } from 'vue';

import { AuthPageLayout } from '@vben/layouts';
import { preferences } from '@vben/preferences';

import { $t } from '#/locales';

import AuthHeroIllustration from './components/auth-hero-illustration.vue';

const appName = computed(
  () => import.meta.env.VITE_APP_TITLE || preferences.app.name,
);
const logo = computed(() => preferences.logo.source);
const logoDark = computed(() => preferences.logo.sourceDark);
const pageTitle = computed(() => $t('authentication.platformTitle'));
const pageDescription = computed(() =>
  $t('authentication.platformDescription'),
);
</script>

<template>
  <AuthPageLayout
    :app-name="appName"
    :copyright="false"
    :logo="logo"
    :logo-dark="logoDark"
    :page-description="pageDescription"
    :page-title="pageTitle"
    :toolbar-list="['theme']"
  >
    <template #slogan>
      <AuthHeroIllustration />
    </template>
    <!-- 自定义工具栏 -->
    <!-- <template #toolbar></template> -->
  </AuthPageLayout>
</template>
