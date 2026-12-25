<script lang="ts" setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';
import {
  preferences,
  updatePreferences,
  usePreferences,
} from '@vben/preferences';
import { useAccessStore } from '@vben/stores';

import { Tooltip } from 'antdv-next';

import { $t } from '#/locales';
import { useAuthStore } from '#/store';
import { useCampusStore } from '#/store/campus';

const props = defineProps<{
  description?: string;
  displayName: string;
}>();

const emit = defineEmits<{
  logout: [];
}>();

const router = useRouter();
const accessStore = useAccessStore();
const authStore = useAuthStore();
const campus = useCampusStore();
const { isDark } = usePreferences();

const collapsed = computed(() => preferences.sidebar.collapsed);

const monogram = computed(() => {
  const clean = props.displayName.trim();
  if (!clean) return 'U';
  return clean.slice(0, 1);
});

const subtitle = computed(() => {
  if (campus.campusName) return campus.campusName;
  return props.description || '';
});

function toggleTheme() {
  updatePreferences({
    theme: {
      mode: isDark.value ? 'light' : 'dark',
    },
  });
}

function toggleCollapse() {
  updatePreferences({
    sidebar: {
      collapsed: !collapsed.value,
    },
  });
}

function openSwitchInstitution() {
  authStore.openInstitutionPicker = true;
}

function gotoProfile() {
  void router.push({ name: 'Profile' });
}
</script>

<template>
  <div
    class="border-t border-[var(--kmp-border-subtle)] p-2.5"
    :class="collapsed ? 'px-1.5' : ''"
    data-testid="kmp-sidebar-footer"
  >
    <!-- Row 1: Theme toggle + Collapse toggle -->
    <div
      class="mb-1.5 flex items-center gap-1.5"
      :class="collapsed ? 'flex-col' : ''"
    >
      <Tooltip
        :title="isDark ? '切换为浅色外观' : '切换为深色外观'"
        :placement="collapsed ? 'right' : 'top'"
      >
        <button
          type="button"
          class="theme-toggle kmp-focus-ring inline-flex h-[30px] items-center justify-center gap-1.5 rounded-md border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] text-[12px] font-medium text-[var(--kmp-text-secondary)] transition-colors hover:border-[var(--kmp-border-strong)] hover:bg-[var(--kmp-bg-hover)] hover:text-[var(--kmp-text-primary)]"
          :class="collapsed ? 'w-[30px] px-0' : 'flex-1 px-[9px]'"
          data-testid="kmp-theme-toggle"
          @click="toggleTheme"
        >
          <IconifyIcon
            :icon="isDark ? 'lucide:sun' : 'lucide:moon'"
            class="size-3.5 shrink-0"
          />
          <span v-if="!collapsed" class="truncate">
            {{ isDark ? '浅色外观' : '深色外观' }}
          </span>
        </button>
      </Tooltip>

      <Tooltip
        :title="collapsed ? '展开侧边栏' : '收起侧边栏'"
        :placement="collapsed ? 'right' : 'top'"
      >
        <button
          type="button"
          class="kmp-focus-ring inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] text-[var(--kmp-text-muted)] transition-colors hover:bg-[var(--kmp-bg-hover)] hover:text-[var(--kmp-text-primary)]"
          :aria-label="collapsed ? '展开侧边栏' : '收起侧边栏'"
          data-testid="kmp-sidebar-collapse"
          @click="toggleCollapse"
        >
          <IconifyIcon
            :icon="
              collapsed ? 'lucide:panel-left-open' : 'lucide:panel-left-close'
            "
            class="size-3.5"
          />
        </button>
      </Tooltip>
    </div>

    <!-- Row 2: Compact user identity card with upward dropdown -->
    <DropdownMenu :modal="false">
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          class="kmp-focus-ring flex w-full min-w-0 items-center gap-[9px] rounded-md p-1.5 text-left transition-colors hover:bg-[var(--kmp-bg-hover)]"
          :class="collapsed ? 'justify-center px-0 py-1' : ''"
          :title="displayName"
          data-testid="kmp-sidebar-user"
        >
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--kmp-primary-soft-strong)] text-xs font-bold text-[var(--kmp-primary-text)]"
          >
            {{ monogram }}
          </span>
          <span v-if="!collapsed" class="min-w-0 flex-1">
            <span
              class="block truncate text-[12.5px] font-semibold leading-[1.25] text-[var(--kmp-text-primary)]"
            >
              {{ displayName }}
            </span>
            <span
              v-if="subtitle"
              class="block truncate text-[11px] text-[var(--kmp-text-muted)]"
            >
              {{ subtitle }}
            </span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" class="w-56">
        <DropdownMenuLabel class="font-normal">
          <div
            class="truncate text-sm font-semibold text-[var(--kmp-text-primary)]"
          >
            {{ displayName }}
          </div>
          <div
            v-if="description"
            class="mt-0.5 truncate text-xs text-[var(--kmp-text-muted)]"
          >
            {{ description }}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          v-if="accessStore.workspaces.length > 1"
          @select="openSwitchInstitution"
        >
          <IconifyIcon icon="lucide:building-2" class="mr-2 size-4" />
          <span>切换机构</span>
        </DropdownMenuItem>
        <DropdownMenuItem @select="gotoProfile">
          <IconifyIcon icon="lucide:user" class="mr-2 size-4" />
          <span>{{ $t('page.auth.profile') }}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem @select="emit('logout')">
          <IconifyIcon icon="lucide:log-out" class="mr-2 size-4" />
          <span>退出登录</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
</template>
