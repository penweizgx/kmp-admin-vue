<script lang="ts" setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@vben/common-ui';
import { preferences } from '@vben/preferences';
import { useAccessStore, useTabbarStore } from '@vben/stores';

import { Modal } from 'antdv-next';

import { WORKSPACE_PATH } from '#/router/workspace-paths';
import { useCampusStore } from '#/store/campus';

const router = useRouter();
const tabs = useTabbarStore();
const access = useAccessStore();
const campus = useCampusStore();

const collapsed = computed(() => preferences.sidebar.collapsed);
const currentWorkspace = computed(() =>
  access.workspaces.find((item) => item.tenantId === access.currentTenantId),
);
const tenantLabel = computed(
  () =>
    currentWorkspace.value?.tenantName ||
    (access.platformAdmin ? '平台管理' : preferences.app.name || 'KMP'),
);
const campusLabel = computed(
  () =>
    campus.campusName ||
    (campus.choices.length > 0 ? '选择业务校区' : tenantLabel.value),
);

const pending = ref('');

function selectCampus(id: string) {
  if (id === campus.campusId) return;
  if (campus.campusId && tabs.getTabs.length > 1) {
    pending.value = id;
  } else {
    void applySelection(id);
  }
}

function applySelection(id: string) {
  pending.value = '';
  return campus.choose(id, async () => {
    if (
      router.currentRoute.value.fullPath !== WORKSPACE_PATH &&
      (await router.replace(WORKSPACE_PATH))
    ) {
      return false;
    }
    await tabs.closeAllTabs(router);
    return true;
  });
}

function goHome() {
  void router.push(WORKSPACE_PATH);
}
</script>

<template>
  <div
    class="flex h-full w-full items-center border-b border-[var(--kmp-border-subtle)] px-2.5"
    :class="collapsed ? 'justify-center px-0' : ''"
    data-testid="kmp-sidebar-workspace"
  >
    <DropdownMenu
      v-if="access.currentTenantId && campus.choices.length > 1"
      :modal="false"
    >
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          :title="`${tenantLabel} · ${campusLabel}`"
          :disabled="campus.switching"
          :aria-busy="campus.switching"
          data-testid="kmp-campus-switcher"
          class="kmp-focus-ring flex w-full min-w-0 items-center gap-[9px] rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--kmp-bg-hover)] disabled:cursor-wait disabled:opacity-60"
          :class="collapsed ? 'w-auto justify-center px-1.5' : ''"
        >
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--kmp-primary)] text-[13px] font-bold tracking-[-0.02em] text-white"
          >
            K
          </span>
          <span v-if="!collapsed" class="min-w-0 flex-1">
            <span
              class="block truncate text-[11px] leading-[1.2] text-[var(--kmp-text-muted)]"
            >
              {{ tenantLabel }}
            </span>
            <span
              class="block truncate text-[13px] font-semibold leading-[1.3] text-[var(--kmp-text-primary)]"
            >
              {{ campusLabel }}
            </span>
          </span>
          <svg
            v-if="!collapsed"
            aria-hidden="true"
            class="h-3.5 w-3.5 shrink-0 text-[var(--kmp-text-muted)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m7 15 5 5 5-5" />
            <path d="m7 9 5-5 5 5" />
          </svg>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" class="max-h-80 w-56 overflow-auto">
        <DropdownMenuLabel class="text-xs text-[var(--kmp-text-muted)]">
          {{ tenantLabel }} · 切换业务校区
        </DropdownMenuLabel>
        <DropdownMenuItem
          v-for="row in campus.choices"
          :key="row.campusId"
          @select="selectCampus(row.campusId)"
        >
          <span class="flex-1 truncate">{{ row.name }}</span>
          <span
            v-if="row.campusId === campus.campusId"
            class="text-xs font-medium text-[var(--kmp-primary)]"
          >
            当前
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <button
      v-else
      type="button"
      :title="`${tenantLabel}${campus.campusName ? ` · ${campus.campusName}` : ''}`"
      class="kmp-focus-ring flex w-full min-w-0 items-center gap-[9px] rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--kmp-bg-hover)]"
      :class="collapsed ? 'w-auto justify-center px-1.5' : ''"
      @click="goHome"
    >
      <span
        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--kmp-primary)] text-[13px] font-bold tracking-[-0.02em] text-white"
      >
        K
      </span>
      <span v-if="!collapsed" class="min-w-0 flex-1">
        <span
          class="block truncate text-[11px] leading-[1.2] text-[var(--kmp-text-muted)]"
        >
          {{ tenantLabel }}
        </span>
        <span
          class="block truncate text-[13px] font-semibold leading-[1.3] text-[var(--kmp-text-primary)]"
        >
          {{ campus.campusName || preferences.app.name || 'KMP' }}
        </span>
      </span>
    </button>

    <Modal
      :open="!!pending"
      title="切换业务校区"
      ok-text="确认切换"
      cancel-text="取消"
      @cancel="pending = ''"
      @ok="applySelection(pending)"
    >
      <p>切换后将回到工作台，未保存的页面编辑不会保留。</p>
    </Modal>
  </div>
</template>
