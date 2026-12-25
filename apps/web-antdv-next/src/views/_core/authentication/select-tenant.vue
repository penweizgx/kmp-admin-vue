<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { $t } from '@vben/locales';
import { useAccessStore } from '@vben/stores';

import { Button } from 'antdv-next';

import { resolveTenantStatusKey } from '#/api/platform-utils';
import { DictTag } from '#/components/dict';
import { useAuthStore, useDictStore } from '#/store';

defineOptions({ name: 'SelectTenant' });

const accessStore = useAccessStore();
const authStore = useAuthStore();
const dictStore = useDictStore();
const router = useRouter();

onMounted(() => {
  void dictStore.ensureLoaded();
});

/** 正在进入的租户 id（用于按钮 loading，避免重复点击） */
const enteringTenantId = ref<null | string>(null);

const workspaces = computed(() => accessStore.workspaces);

/** 登录前想去的页面（守卫跳登录页时会带上 redirect） */
const redirect = computed(() => {
  const value = router.currentRoute.value.query?.redirect;
  if (typeof value !== 'string' || !value) {
    return undefined;
  }
  return decodeURIComponent(value);
});

async function handleSelect(tenantId: string) {
  enteringTenantId.value = tenantId;
  try {
    await authStore.selectTenant(tenantId, redirect.value);
  } finally {
    enteringTenantId.value = null;
  }
}

async function handleLogout() {
  await authStore.logout(false);
}
</script>

<template>
  <div class="kmp-tenant-picker w-full">
    <div class="mb-6">
      <h2 class="kmp-tenant-picker__title">
        {{ $t('authentication.selectTenant') }}
      </h2>
      <p class="kmp-tenant-picker__subtitle">
        {{ $t('authentication.selectTenantSubtitle') }}
      </p>
    </div>

    <!-- 一个租户都进不了：账号有效但还没被关联成员工，提示联系管理员而不是报错 -->
    <div v-if="workspaces.length === 0" class="kmp-tenant-picker__empty">
      <p class="mb-1 font-medium text-[var(--kmp-text-primary)]">
        {{ $t('authentication.noWorkspace') }}
      </p>
      <p class="mb-4 text-sm text-[var(--kmp-text-muted)]">
        {{ $t('authentication.noWorkspaceDesc') }}
      </p>
      <Button @click="handleLogout">
        {{ $t('common.login') }}
      </Button>
    </div>

    <div v-else class="flex flex-col gap-2.5">
      <button
        v-for="item in workspaces"
        :key="item.tenantId"
        :disabled="enteringTenantId !== null"
        class="kmp-tenant-picker__card kmp-focus-ring"
        type="button"
        @click="handleSelect(item.tenantId)"
      >
        <span class="min-w-0 flex-1">
          <span class="flex flex-wrap items-center gap-2">
            <span class="kmp-tenant-picker__name">
              {{ item.tenantName || item.tenantId }}
            </span>
            <!-- 平台管理员的清单里会出现非 ACTIVE 的租户（入驻中 / 已停用）：
                 不标出来，用户就不知道自己点进的是个什么状态的租户 -->
            <DictTag
              v-if="item.tenantStatus && item.tenantStatus !== 'ACTIVE'"
              dict-code="tenant_status"
              :fallback="$t(resolveTenantStatusKey(item.tenantStatus))"
              :value="item.tenantStatus"
            />
          </span>
          <span class="kmp-tenant-picker__meta kmp-tabular">
            <!-- 平台管理员在该租户可能没有员工身份（employeeName 为 null）：
                 这时显示"平台管理员"而不是留空，用户才知道自己以什么身份进去 -->
            {{
              item.platformAdmin
                ? $t('page.platform.platformAdminLabel')
                : item.employeeName
            }}
            <template v-if="item.unitName">· {{ item.unitName }}</template>
            · {{ item.tenantId }}
          </span>
        </span>
        <span aria-hidden="true" class="kmp-tenant-picker__indicator">
          {{ enteringTenantId === item.tenantId ? '…' : '→' }}
        </span>
      </button>
    </div>

    <div v-if="workspaces.length > 0" class="mt-6 text-center">
      <Button
        type="link"
        :disabled="enteringTenantId !== null"
        @click="handleLogout"
      >
        {{ $t('authentication.relogin') }}
      </Button>
    </div>
  </div>
</template>

<style scoped>
.kmp-tenant-picker__title {
  margin: 0 0 6px;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--kmp-text-primary);
}

.kmp-tenant-picker__subtitle {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--kmp-text-muted);
}

.kmp-tenant-picker__empty {
  padding: 24px;
  border: 1px dashed var(--kmp-border-strong);
  border-radius: 10px;
  background: var(--kmp-bg-subtle);
  text-align: center;
}

.kmp-tenant-picker__card {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 10px;
  background: var(--kmp-bg-elevated);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease,
    box-shadow 140ms ease;
}

.kmp-tenant-picker__card:hover:not(:disabled) {
  border-color: var(--kmp-primary);
  background: var(--kmp-bg-active-row);
}

.kmp-tenant-picker__card:focus-visible {
  border-color: var(--kmp-primary);
  outline: 2px solid var(--kmp-primary);
  outline-offset: 2px;
}

.kmp-tenant-picker__card:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.kmp-tenant-picker__name {
  display: block;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--kmp-text-primary);
  word-break: break-word;
}

.kmp-tenant-picker__meta {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--kmp-text-muted);
  word-break: break-word;
}

.kmp-tenant-picker__indicator {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--kmp-text-muted);
  transition: color 140ms ease;
}

.kmp-tenant-picker__card:hover:not(:disabled) .kmp-tenant-picker__indicator {
  color: var(--kmp-primary);
}
</style>
