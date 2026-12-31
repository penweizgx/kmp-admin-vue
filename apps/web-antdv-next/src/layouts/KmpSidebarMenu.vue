<script lang="ts" setup>
import type { MenuRecordRaw } from '@vben/types';

import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { IconifyIcon } from '@vben/icons';
import { preferences } from '@vben/preferences';
import { useAccessStore } from '@vben/stores';

import { Tooltip } from 'antdv-next';

import { $t } from '#/locales';

interface NavSection {
  items: MenuRecordRaw[];
  key: string;
  label: string;
}

const route = useRoute();
const router = useRouter();
const accessStore = useAccessStore();

const collapsed = computed(() => preferences.sidebar.collapsed);

const sections = computed<NavSection[]>(() => {
  const result: NavSection[] = [];
  const standalone: MenuRecordRaw[] = [];

  for (const menu of accessStore.accessMenus) {
    if (menu.show === false || menu.disabled) continue;
    if (menu.children?.length) {
      const visibleChildren = menu.children.filter(
        (child) => child.show !== false && !child.disabled,
      );
      if (visibleChildren.length > 0) {
        result.push({
          items: visibleChildren,
          key: menu.path,
          label: $t(menu.name),
        });
      }
    } else {
      standalone.push(menu);
    }
  }

  if (standalone.length > 0) {
    result.unshift({
      items: standalone,
      key: '__kmp-daily',
      label: '日常经营',
    });
  }

  return result;
});

const activePath = computed(() => {
  const metaActive = route.meta?.activePath;
  if (typeof metaActive === 'string' && metaActive.length > 0) {
    return metaActive;
  }
  return route.path;
});

function isItemActive(path: string): boolean {
  const current = activePath.value;
  if (current === path) return true;
  if (path !== '/' && current.startsWith(`${path}/`)) return true;
  return false;
}

const LEAF_ICON_MAP: Record<string, string> = {
  '/attendance/daily': 'lucide:calendar-check',
  '/attendance/leave': 'lucide:calendar-off',
  '/attendance/monthly': 'lucide:calendar-range',
  '/billing/charge': 'lucide:wallet',
  '/billing/deposits': 'lucide:piggy-bank',
  '/billing/monthly': 'lucide:calculator',
  '/billing/records': 'lucide:receipt-text',
  '/billing/settings': 'lucide:sliders-horizontal',
  '/billing/students': 'lucide:book-user',
  '/clazz/list': 'lucide:school',
  '/clazz/term': 'lucide:calendar-range',
  '/dashboard/workspace': 'lucide:layout-grid',
  '/enrollment/admissions': 'lucide:clipboard-list',
  '/enrollment/guardian': 'lucide:contact-round',
  '/enrollment/student': 'lucide:user-round',
  '/org/calendar': 'lucide:calendar-days',
  '/org/campus': 'lucide:building-2',
  '/permission/roles': 'lucide:shield-check',
  '/platform/calendar': 'lucide:calendar-cog',
  '/platform/dictionaries': 'lucide:library',
  '/platform/resources': 'lucide:network',
  '/platform/role-templates': 'lucide:shield',
  '/platform/tenants': 'lucide:building',
  '/staffing/employee': 'lucide:users',
  '/system/dictionaries': 'lucide:book-open-text',
};

function resolveItemIcon(item: MenuRecordRaw) {
  if (item.icon) return item.icon;
  return LEAF_ICON_MAP[item.path] ?? 'lucide:circle-dot';
}

function navigate(path: string) {
  if (route.path === path) return;
  void router.push(path);
}
</script>

<template>
  <nav
    aria-label="主导航"
    class="kmp-sidebar-nav px-2.5 pb-3 pt-1.5"
    :class="collapsed ? 'px-1.5' : ''"
    data-testid="kmp-sidebar-menu"
  >
    <div
      v-for="(section, idx) in sections"
      :key="section.key"
      :class="
        idx > 0
          ? collapsed
            ? 'mt-2 border-t border-[var(--kmp-border-subtle)] pt-2'
            : 'mt-3.5'
          : ''
      "
    >
      <div
        v-if="!collapsed"
        class="px-2 pb-[5px] text-[11px] font-semibold tracking-[0.03em] text-[var(--kmp-text-muted)]"
      >
        {{ section.label }}
      </div>
      <ul class="m-0 list-none space-y-0.5 p-0">
        <li v-for="item in section.items" :key="item.path">
          <Tooltip v-if="collapsed" placement="right" :title="$t(item.name)">
            <button
              type="button"
              :aria-current="isItemActive(item.path) ? 'page' : undefined"
              class="kmp-focus-ring mx-auto flex h-[34px] w-9 items-center justify-center rounded-md transition-colors"
              :class="
                isItemActive(item.path)
                  ? 'bg-[var(--kmp-primary-soft)] text-[var(--kmp-primary)]'
                  : 'text-[var(--kmp-text-secondary)] hover:bg-[var(--kmp-bg-hover)] hover:text-[var(--kmp-text-primary)]'
              "
              @click="navigate(item.path)"
            >
              <IconifyIcon
                v-if="typeof resolveItemIcon(item) === 'string'"
                :icon="resolveItemIcon(item) as string"
                class="size-4 shrink-0"
                :class="isItemActive(item.path) ? 'opacity-100' : 'opacity-85'"
              />
              <component
                :is="resolveItemIcon(item)"
                v-else
                class="size-4 shrink-0"
                :class="isItemActive(item.path) ? 'opacity-100' : 'opacity-85'"
              />
            </button>
          </Tooltip>

          <button
            v-else
            type="button"
            :aria-current="isItemActive(item.path) ? 'page' : undefined"
            class="kmp-focus-ring flex h-[34px] w-full items-center gap-[9px] rounded-md px-[9px] text-left text-[13.5px] transition-colors"
            :class="
              isItemActive(item.path)
                ? 'bg-[var(--kmp-primary-soft)] font-semibold text-[var(--kmp-primary-text)]'
                : 'font-medium text-[var(--kmp-text-secondary)] hover:bg-[var(--kmp-bg-hover)] hover:text-[var(--kmp-text-primary)]'
            "
            @click="navigate(item.path)"
          >
            <IconifyIcon
              v-if="typeof resolveItemIcon(item) === 'string'"
              :icon="resolveItemIcon(item) as string"
              class="size-4 shrink-0"
              :class="
                isItemActive(item.path)
                  ? 'text-[var(--kmp-primary)] opacity-100'
                  : 'opacity-85'
              "
            />
            <component
              :is="resolveItemIcon(item)"
              v-else
              class="size-4 shrink-0"
              :class="
                isItemActive(item.path)
                  ? 'text-[var(--kmp-primary)] opacity-100'
                  : 'opacity-85'
              "
            />
            <span class="min-w-0 flex-1 truncate">{{ $t(item.name) }}</span>
          </button>
        </li>
      </ul>
    </div>
  </nav>
</template>
