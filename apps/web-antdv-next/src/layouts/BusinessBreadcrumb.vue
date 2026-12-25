<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';

import { preferences, usePreferences } from '@vben/preferences';
import { useAccessStore } from '@vben/stores';

import { $t } from '#/locales';
import { getBusinessMenuTrail } from '#/router/business-menu';

const route = useRoute();
const access = useAccessStore();
const { isHeaderMixedNav, isHeaderNav, isMixedNav } = usePreferences();

const trail = computed(() => {
  const path = route.meta.activePath ?? route.path;
  return getBusinessMenuTrail(access.accessMenus, path);
});
const currentTitle = computed(() =>
  route.path === (route.meta.activePath ?? route.path)
    ? undefined
    : route.meta.title,
);
const show = computed(
  () =>
    preferences.breadcrumb.enable &&
    trail.value.length > 0 &&
    !isHeaderNav.value &&
    !isHeaderMixedNav.value &&
    !isMixedNav.value,
);
const hideItems = computed(
  () =>
    preferences.breadcrumb.hideOnlyOne &&
    trail.value.length === 1 &&
    !currentTitle.value &&
    !preferences.breadcrumb.showHome,
);
</script>

<template>
  <nav
    v-if="show"
    class="kmp-business-breadcrumb mx-2 hidden min-w-0 text-sm md:block"
    :aria-label="$t('page.businessMenu.breadcrumb')"
  >
    <ol v-if="!hideItems" class="m-0 flex list-none items-center gap-2 p-0">
      <li
        v-if="preferences.breadcrumb.showHome"
        class="flex items-center gap-2"
      >
        <RouterLink to="/">{{ $t('page.dashboard.workspace') }}</RouterLink>
        <span aria-hidden="true" class="text-muted-foreground">/</span>
      </li>
      <li
        v-if="trail.length > 1"
        class="flex items-center gap-2 text-muted-foreground"
      >
        {{ $t(trail[0]!.name) }}
        <span aria-hidden="true">/</span>
      </li>
      <li v-if="currentTitle" class="flex items-center gap-2">
        <RouterLink :to="trail.at(-1)!.path">
          {{ $t(trail.at(-1)!.name) }}
        </RouterLink>
        <span aria-hidden="true" class="text-muted-foreground">/</span>
      </li>
      <li aria-current="page" class="truncate">
        {{ $t(currentTitle || trail.at(-1)!.name) }}
      </li>
    </ol>
  </nav>
</template>

<style>
body:has(.kmp-business-breadcrumb) .vben-breadcrumb {
  display: none;
}
</style>
