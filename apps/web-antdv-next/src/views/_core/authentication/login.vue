<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';

import type { DemoAccount } from './demo-accounts';
import type { TenantConfig } from './tenant-config';

import { computed, onMounted, ref } from 'vue';

import { AuthenticationLogin, z } from '@vben/common-ui';
import { $t, loadLocaleMessages } from '@vben/locales';
import { preferences, updatePreferences } from '@vben/preferences';
import { useAccessStore } from '@vben/stores';

import { getTenantConfigApi } from '#/api/core/auth';
import { resolveDomainTenantId } from '#/api/tenant';
import { useAuthStore } from '#/store';

import {
  buildDemoLoginCredentials,
  getDemoLanguageEntries,
} from './demo-accounts';
import {
  getTenantBadgeInitial,
  normalizeTenantConfig,
  resolveLoginPageLocale,
} from './tenant-config';

defineOptions({ name: 'Login' });

const authStore = useAuthStore();
const accessStore = useAccessStore();
const loginRef = ref<InstanceType<typeof AuthenticationLogin>>();
const tenantConfig = ref<null | TenantConfig>(null);
const activeDemoPhone = ref<null | string>(null);

const demoConfig = computed(() => tenantConfig.value?.demo ?? null);

// 仅在当前租户为演示类型且非“登录过期重新认证弹窗”场景下展示演示标识与快捷账号
const showDemoBanner = computed(
  () => Boolean(demoConfig.value?.enabled) && !accessStore.loginExpired,
);
const showDemoAccounts = computed(
  () => showDemoBanner.value && (demoConfig.value?.accounts.length ?? 0) > 0,
);
const showTenantBrand = computed(
  () => Boolean(tenantConfig.value?.tenantName) && !accessStore.loginExpired,
);
const showCustomTitle = computed(
  () => showTenantBrand.value || showDemoBanner.value,
);
const tenantBadgeInitial = computed(() =>
  getTenantBadgeInitial(tenantConfig.value?.tenantName ?? ''),
);
const demoLanguageEntries = computed(() =>
  getDemoLanguageEntries(
    tenantConfig.value?.tenantId ?? resolveDomainTenantId(),
  ),
);

async function applyLoginLocale(rawLocale?: null | string) {
  const targetLocale = resolveLoginPageLocale(rawLocale);
  if (preferences.app.locale !== targetLocale) {
    updatePreferences({
      app: {
        locale: targetLocale,
      },
    });
    await loadLocaleMessages(targetLocale);
  }
}

async function loadTenantConfig() {
  if (accessStore.loginExpired) {
    return;
  }
  const domainTenantId = resolveDomainTenantId();
  try {
    const raw = await getTenantConfigApi(domainTenantId);
    const normalized = normalizeTenantConfig(raw);
    tenantConfig.value = normalized;
    await applyLoginLocale(normalized?.defaultLocale);
  } catch {
    tenantConfig.value = null;
    await applyLoginLocale(null);
  }
}

async function handleDemoLogin(account: DemoAccount) {
  if (authStore.loginLoading) {
    return;
  }
  const credentials = buildDemoLoginCredentials(account);
  activeDemoPhone.value = account.phone;
  try {
    await loginRef.value?.getFormApi()?.setValues(credentials, false);
    await authStore.authLogin(credentials);
  } finally {
    activeDemoPhone.value = null;
  }
}

onMounted(() => {
  void loadTenantConfig();
});

/**
 * 登录表单
 *
 * 字段与校验口径**对齐后端契约**（`POST /api/auth/login`）：
 * 请求体是 `{ phone, password }`——**没有租户**（租户由后续请求的 `X-Tenant-Id` 头指定）。
 *
 * 这里刻意**没有滑块验证码**：后端不校验任何验证码，前端自设的滑块只是"看起来像防护"，
 * 会给用户与评审一种"登录有验证码保护"的错觉。真正的登录防护应在后端（限流/风控）。
 */
const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      component: 'VbenInput',
      componentProps: {
        placeholder: $t('authentication.mobileTip'),
      },
      fieldName: 'phone',
      label: $t('authentication.mobile'),
      rules: z
        .string()
        .min(1, { message: $t('authentication.mobileTip') })
        .regex(/^1[3-9]\d{9}$/, {
          message: $t('authentication.mobileErrortip'),
        }),
    },
    {
      component: 'VbenInputPassword',
      componentProps: {
        placeholder: $t('authentication.passwordTip'),
      },
      fieldName: 'password',
      label: $t('authentication.password'),
      // 后端口令策略：6~16 字符、不含空白
      rules: z
        .string()
        .min(6, { message: $t('authentication.passwordLengthTip') })
        .max(16, { message: $t('authentication.passwordLengthTip') })
        .regex(/^\S+$/, { message: $t('authentication.passwordSpaceTip') }),
    },
  ];
});
</script>

<template>
  <AuthenticationLogin
    ref="loginRef"
    :form-schema="formSchema"
    :loading="authStore.loginLoading"
    :show-code-login="false"
    :show-forget-password="false"
    :show-qrcode-login="false"
    :show-register="false"
    :show-third-party-login="false"
    remember-me-field="phone"
    @submit="authStore.authLogin"
  >
    <template v-if="showCustomTitle" #title>
      <div class="mb-5">
        <div
          v-if="showTenantBrand"
          class="mb-3 inline-flex max-w-full items-center gap-2.5 rounded-full border border-border/80 bg-card/80 py-1.5 pr-3.5 pl-1.5 shadow-xs"
        >
          <img
            v-if="tenantConfig?.logoUrl"
            :alt="tenantConfig.tenantName ?? ''"
            :src="tenantConfig.logoUrl"
            class="size-7 shrink-0 rounded-full object-cover"
          />
          <span
            v-else
            aria-hidden="true"
            class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-semibold text-primary"
          >
            {{ tenantBadgeInitial }}
          </span>
          <span class="truncate text-sm font-semibold text-foreground">
            {{ tenantConfig?.tenantName }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <h2
            class="text-3xl leading-9 font-bold tracking-tight text-foreground lg:text-4xl"
          >
            {{
              tenantConfig?.welcomeTitle ||
              `${$t('authentication.welcomeBack')} 👋🏻`
            }}
          </h2>
          <span
            v-if="showDemoBanner"
            class="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"
          >
            {{ $t('authentication.demoBadge') }}
          </span>
        </div>

        <p class="mt-2 text-sm text-muted-foreground">
          {{
            tenantConfig?.welcomeSubtitle || $t('authentication.loginSubtitle')
          }}
        </p>

        <div
          v-if="showDemoBanner"
          class="mt-4 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200"
          role="alert"
        >
          <div class="font-semibold">
            {{ $t('authentication.demoBannerTitle') }}
          </div>
          <p class="mt-1 opacity-90">
            {{ $t('authentication.demoBannerNotice') }}
          </p>
          <div
            class="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-amber-500/20 pt-2"
          >
            <span class="text-[11px] font-medium opacity-80">
              {{ $t('authentication.demoOtherLanguages') }}:
            </span>
            <template v-for="site in demoLanguageEntries" :key="site.tenantId">
              <span
                v-if="site.current"
                aria-current="page"
                class="inline-flex items-center gap-1 rounded-full bg-amber-600/15 px-2 py-0.5 text-[11px] font-semibold text-amber-950 dark:bg-amber-400/20 dark:text-amber-100"
              >
                <span>{{ site.label }}</span>
                <span class="text-[10px] opacity-75">
                  ({{ $t('authentication.demoCurrentBadge') }})
                </span>
              </span>
              <a
                v-else
                :href="site.href"
                class="inline-flex items-center rounded-full border border-amber-600/30 bg-background/70 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 transition-colors hover:border-amber-600/60 hover:bg-background dark:border-amber-400/30 dark:text-amber-200 dark:hover:bg-background/90"
              >
                {{ site.label }}
              </a>
            </template>
          </div>
        </div>
      </div>
    </template>

    <template v-if="showDemoAccounts" #third-party-login>
      <div class="mt-6">
        <div class="relative flex items-center justify-center">
          <span class="w-full border-t border-border"></span>
          <span
            class="shrink-0 bg-background px-3 text-xs font-medium text-muted-foreground dark:bg-background-deep"
          >
            {{ $t('authentication.demoLoginTitle') }}
          </span>
          <span class="w-full border-t border-border"></span>
        </div>

        <p class="mt-1.5 mb-3 text-center text-xs text-muted-foreground">
          {{
            tenantConfig?.tenantName
              ? $t('authentication.demoLoginHintWithTenant', {
                  tenantName: tenantConfig.tenantName,
                })
              : $t('authentication.demoLoginHint')
          }}
        </p>

        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="account in demoConfig?.accounts"
            :key="account.code"
            :aria-busy="activeDemoPhone === account.phone"
            :disabled="authStore.loginLoading"
            :title="account.description || undefined"
            class="group flex flex-col gap-1 rounded-lg border border-border bg-card/60 px-3 py-2 text-left transition-all hover:border-primary/60 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            :class="{
              'border-primary bg-primary/5': activeDemoPhone === account.phone,
            }"
            type="button"
            @click="handleDemoLogin(account)"
          >
            <div class="flex items-center justify-between gap-1.5">
              <span
                class="truncate text-[13px] font-medium text-foreground group-hover:text-primary"
              >
                {{ account.roleName }}
              </span>
              <span
                v-if="activeDemoPhone === account.phone"
                class="size-3.5 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent"
              ></span>
              <span
                v-else-if="account.employeeName"
                class="shrink-0 truncate text-[11px] text-muted-foreground"
              >
                {{ account.employeeName }}
              </span>
            </div>
            <div class="flex items-center justify-between gap-1.5">
              <span class="font-mono text-[11px] text-muted-foreground">
                {{ account.phone }}
              </span>
              <span
                v-if="account.scope"
                class="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground"
              >
                {{ account.scope }}
              </span>
            </div>
          </button>
        </div>
      </div>
    </template>
  </AuthenticationLogin>
</template>
