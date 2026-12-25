<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@vben/common-ui';
import { useAccessStore, useTabbarStore } from '@vben/stores';

import { Modal } from 'antdv-next';

import { WORKSPACE_PATH } from '#/router/workspace-paths';
import { useCampusStore } from '#/store/campus';

const router = useRouter();
const tabs = useTabbarStore();
const access = useAccessStore();
const campus = useCampusStore();

const pending = ref('');
function select(id: string) {
  if (id === campus.campusId) return;
  if (campus.campusId && tabs.getTabs.length > 1) pending.value = id;
  else void applySelection(id);
}
function applySelection(id: string) {
  pending.value = '';
  const hadCampus = Boolean(campus.campusId);

  return campus.choose(id, async () => {
    if (!hadCampus) return true;
    if (
      router.currentRoute.value.fullPath !== WORKSPACE_PATH &&
      (await router.replace(WORKSPACE_PATH))
    )
      return false;
    await tabs.closeAllTabs(router);
    return true;
  });
}
</script>

<template>
  <div v-if="access.currentTenantId" class="mr-2 min-w-0">
    <DropdownMenu v-if="campus.choices.length > 1" :modal="false">
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          :title="campus.campusName"
          :disabled="campus.switching"
          :aria-busy="campus.switching"
          data-testid="kmp-campus-switcher"
          class="kmp-focus-ring inline-flex h-8 max-w-56 items-center gap-1.5 rounded-md border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] px-2.5 text-[13px] font-medium text-[var(--kmp-text-primary)] transition-colors hover:bg-[var(--kmp-bg-hover)] disabled:cursor-wait disabled:opacity-60"
        >
          <svg
            aria-hidden="true"
            class="h-3.5 w-3.5 shrink-0 text-[var(--kmp-text-muted)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
            <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
            <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
            <path d="M10 6h4" />
            <path d="M10 10h4" />
            <path d="M10 14h4" />
            <path d="M10 18h4" />
          </svg>
          <span class="max-w-40 truncate">{{
            campus.campusName || '选择校区'
          }}</span>
          <svg
            aria-hidden="true"
            class="h-3.5 w-3.5 shrink-0 text-[var(--kmp-text-muted)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        class="max-h-80 max-w-80 min-w-48 overflow-auto"
      >
        <DropdownMenuLabel class="text-muted-foreground">
          {{ access.getWorkspace(access.currentTenantId)?.tenantName }}
        </DropdownMenuLabel>
        <DropdownMenuItem
          v-for="row in campus.choices"
          :key="row.campusId"
          @select="select(row.campusId)"
        >
          <span class="flex-1 break-all">{{ row.name }}</span>
          <span
            v-if="row.campusId === campus.campusId"
            class="text-primary text-xs"
            >当前</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <span
      v-else
      class="inline-flex h-8 max-w-48 items-center gap-1.5 rounded-md border border-[var(--kmp-border)] bg-[var(--kmp-bg-subtle)] px-2.5 text-[13px] font-medium text-[var(--kmp-text-secondary)]"
      :title="campus.campusName"
    >
      <svg
        aria-hidden="true"
        class="h-3.5 w-3.5 shrink-0 text-[var(--kmp-text-muted)]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
        <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
        <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
      </svg>
      <span class="truncate">{{
        campus.campusName ||
        (campus.loading
          ? '正在读取校区'
          : campus.failed
            ? '校区读取失败'
            : '暂无授权校区')
      }}</span>
    </span>
    <Modal
      :open="!!pending"
      title="切换校区"
      ok-text="切换校区"
      cancel-text="留在当前校区"
      @cancel="pending = ''"
      @ok="applySelection(pending)"
    >
      切换到{{
        campus.choices.find((row) => row.campusId === pending)?.name
      }}将关闭当前业务页签。请先保存未提交的内容。
    </Modal>
  </div>
</template>
