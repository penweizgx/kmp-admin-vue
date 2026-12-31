<script lang="ts" setup>
import type { CampusChoice } from '#/store/campus';

import { computed, provide, watch } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationLoginExpiredModal } from '@vben/common-ui';
import { useWatermark } from '@vben/hooks';
import { BasicLayout, LockScreen } from '@vben/layouts';
import { preferences, usePreferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';

import { Button, Modal } from 'antdv-next';

import { maskPhone } from '#/api/employee-utils';
import { requestClient } from '#/api/request';
import { AiAssistantDrawer } from '#/features/ai-assistant';
import { $t } from '#/locales';
import { useAuthStore, useDictStore } from '#/store';
import { useCampusStore } from '#/store/campus';
import { KmpCommandPalette } from '#/ui2/components';
import LoginForm from '#/views/_core/authentication/login.vue';

import BusinessBreadcrumb from './BusinessBreadcrumb.vue';
import { resolveAccountDisplayName } from './header-identity-utils';
import KmpSidebarFooter from './KmpSidebarFooter.vue';
import KmpSidebarMenu from './KmpSidebarMenu.vue';
import KmpSidebarWorkspace from './KmpSidebarWorkspace.vue';

const router = useRouter();
const userStore = useUserStore();
const authStore = useAuthStore();
const accessStore = useAccessStore();
const dictStore = useDictStore();

watch(
  () => ({
    locale: preferences.app.locale,
    tenantId: accessStore.currentTenantId,
    token: accessStore.accessToken,
  }),
  ({ token }) => {
    if (!token) {
      dictStore.reset();
      return;
    }
    void dictStore.ensureLoaded();
  },
  { immediate: true },
);
const { destroyWatermark, updateWatermark } = useWatermark();
const { isDark } = usePreferences();

const campus = useCampusStore();
const needsSelection = computed(
  () =>
    !!accessStore.currentTenantId &&
    !campus.campusId &&
    /^\/(dashboard|staffing|clazz|enrollment|attendance|billing|org\/calendar|org\/campus\/[^/]+\/config)(\/|$)/.test(
      router.currentRoute.value.path,
    ),
);
function routePreferredCampusId() {
  const current = router.currentRoute.value;
  const raw =
    current.query.campusId ?? current.query.campus ?? current.params.campusId;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value.trim() : '';
}

function loadCampuses() {
  return campus.load(
    String(userStore.userInfo?.userId ?? ''),
    accessStore.currentTenantId ?? '',
    () => requestClient.get<CampusChoice[]>('/identity/campuses'),
    routePreferredCampusId(),
  );
}
provide('refreshCampuses', loadCampuses);
watch(
  [() => accessStore.currentTenantId, () => userStore.userInfo?.userId],
  loadCampuses,
  { immediate: true },
);

async function enterInstitution(id: string) {
  authStore.openInstitutionPicker = false;
  await authStore.switchTenant(id);
}

const avatar = computed(() => {
  return userStore.userInfo?.avatar ?? preferences.app.defaultAvatar;
});

/**
 * 当前工作空间 = 当前租户内的员工身份（`currentTenant.employeeName` 只在带租户头时出现）。
 *
 * 头像下拉要显示"真实信息"：员工姓名 + 登录账号手机号（脱敏），
 * 不能用模板里遗留的假邮箱 / 假标签占位。
 */
const currentWorkspace = computed(() =>
  accessStore.workspaces.find(
    (item) => item.tenantId === accessStore.currentTenantId,
  ),
);

/** 登录账号来自 `/identity/me` 的 `phone`（明文），展示前统一按后端口径脱敏 */
const maskedPhone = computed(() =>
  maskPhone(userStore.userInfo?.username ?? ''),
);

const displayName = computed(() =>
  resolveAccountDisplayName({
    employeeName: currentWorkspace.value?.employeeName,
    maskedPhone: maskedPhone.value,
    platformAdmin: accessStore.platformAdmin,
    platformAdminLabel: $t('page.platform.platformAdminLabel'),
  }),
);

async function handleLogout() {
  await authStore.logout(false);
}

watch(
  () => ({
    enable: preferences.app.watermark,
    content: preferences.app.watermarkContent,
    isDark: isDark.value,
  }),
  async ({ enable, content, isDark: isDarkValue }) => {
    if (enable) {
      const watermarkColor = isDarkValue
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(0, 0, 0, 0.12)';

      await updateWatermark({
        advancedStyle: {
          colorStops: [
            {
              color: watermarkColor,
              offset: 0,
            },
            {
              color: watermarkColor,
              offset: 1,
            },
          ],
          type: 'linear',
        },
        content:
          content ||
          `${userStore.userInfo?.username} - ${userStore.userInfo?.realName}`,
      });
    } else {
      destroyWatermark();
    }
  },
  {
    immediate: true,
  },
);
</script>

<template>
  <BasicLayout
    :key="campus.campusId"
    :avatar
    :text="displayName"
    @clear-preferences-and-logout="handleLogout"
    @logout="handleLogout"
  >
    <template #sidebar-logo>
      <KmpSidebarWorkspace />
    </template>
    <template #sidebar-menu>
      <KmpSidebarMenu />
    </template>
    <template #sidebar-footer>
      <KmpSidebarFooter
        :display-name="displayName"
        :description="
          [
            currentWorkspace?.tenantName,
            currentWorkspace?.unitName,
            maskedPhone,
          ]
            .filter(Boolean)
            .join(' · ')
        "
        @logout="handleLogout"
      />
    </template>
    <template #user-dropdown>
      <span class="hidden"></span>
    </template>
    <template #header-left-21>
      <BusinessBreadcrumb />
    </template>
    <template #header-right-5>
      <div class="flex items-center gap-2">
        <KmpCommandPalette />
        <AiAssistantDrawer />
      </div>
    </template>
    <template v-if="needsSelection" #empty-content>
      <section
        class="mx-auto mt-16 max-w-lg rounded-xl bg-card p-8 text-center"
        aria-live="polite"
      >
        <h1 class="text-xl font-medium">
          {{
            campus.loading
              ? '正在读取校区'
              : campus.failed
                ? '无法读取校区'
                : campus.choices.length
                  ? '请选择业务校区'
                  : '暂无授权校区'
          }}
        </h1>
        <p v-if="!campus.loading" class="my-3 text-muted-foreground">
          {{
            campus.failed
              ? '请检查网络连接后重试。'
              : campus.choices.length
                ? '在顶部选择校区后，即可进入工作台。'
                : '请联系机构管理员确认校区和权限。'
          }}
        </p>
        <Button
          v-if="!campus.loading && !campus.choices.length"
          @click="loadCampuses"
        >
          重新读取
        </Button>
      </section>
    </template>
    <template #extra>
      <Modal
        v-model:open="authStore.openInstitutionPicker"
        title="切换机构"
        :footer="null"
      >
        <button
          v-for="item in accessStore.workspaces"
          :key="item.tenantId"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg p-3 text-left hover:bg-accent"
          :disabled="authStore.switchingTenant"
          @click="enterInstitution(item.tenantId)"
        >
          <span class="flex-1">{{ item.tenantName || item.tenantId
            }}<small class="block text-muted-foreground">{{
              [item.employeeName, item.unitName].filter(Boolean).join(' · ')
            }}</small></span>
          <span
            v-if="item.tenantId === accessStore.currentTenantId"
            class="text-primary"
            >当前</span>
        </button>
      </Modal>
      <AuthenticationLoginExpiredModal
        v-model:open="accessStore.loginExpired"
        :avatar
      >
        <LoginForm />
      </AuthenticationLoginExpiredModal>
    </template>
    <template #lock-screen>
      <LockScreen :avatar @to-login="handleLogout" />
    </template>
  </BasicLayout>
</template>
