import type { SupportedLanguagesType } from '@vben/locales';

import type { AuthApi } from '#/api/core/auth';

import { normalizeDemoConfig } from './demo-accounts';

export type TenantConfig = AuthApi.TenantConfig;

/**
 * 规整后端返回的租户公开配置：
 * - 既没有有效租户信息（`tenantId` + `tenantName`）也没有启用的演示配置时返回 `null`；
 * - 仅命中默认演示配置（未带域名租户）时，允许 `tenantId` / `tenantName` 为 `null` 而保留 `demo`。
 */
export function normalizeTenantConfig(
  raw: null | TenantConfig | undefined,
): null | TenantConfig {
  if (!raw) {
    return null;
  }
  const tenantId = raw.tenantId?.toString().trim() || null;
  const tenantName = raw.tenantName?.trim() || null;
  const hasTenantIdentity = Boolean(tenantId && tenantName);
  const demo = normalizeDemoConfig(raw.demo);

  if (!hasTenantIdentity && !demo) {
    return null;
  }

  return {
    branding:
      raw.branding && typeof raw.branding === 'object' ? raw.branding : null,
    defaultLocale: raw.defaultLocale?.trim() || null,
    demo,
    logoUrl: raw.logoUrl?.trim() || null,
    tenantId: hasTenantIdentity ? tenantId : null,
    tenantName: hasTenantIdentity ? tenantName : null,
    welcomeSubtitle: raw.welcomeSubtitle?.trim() || null,
    welcomeTitle: raw.welcomeTitle?.trim() || null,
  };
}

/**
 * 将租户配置的 BCP-47 默认语言映射到前端当前已加载的语言包。
 * 未支持的语言返回 `null`（静默保持当前语言，避免切出空文案）。
 */
export function resolveSupportedTenantLocale(
  rawLocale?: null | string,
): null | SupportedLanguagesType {
  if (!rawLocale) {
    return null;
  }
  const normalized = rawLocale.trim().toLowerCase().replaceAll('_', '-');
  if (normalized === 'zh' || normalized.startsWith('zh-')) {
    return 'zh-CN';
  }
  if (normalized === 'en' || normalized.startsWith('en-')) {
    return 'en-US';
  }
  if (normalized === 'ko' || normalized.startsWith('ko-')) {
    return 'ko-KR';
  }
  return null;
}

/**
 * 计算登录页最终应展示的语言：
 * - 若 `tenant-config` 提供了受支持的 `defaultLocale`，按对应语言展示；
 * - 否则默认使用简体中文（`zh-CN`）。
 */
export function resolveLoginPageLocale(
  rawLocale?: null | string,
): SupportedLanguagesType {
  return resolveSupportedTenantLocale(rawLocale) ?? 'zh-CN';
}

/**
 * 提取租户名称首字作为默认品牌徽标字符（未配置 logoUrl 时展示）。
 */
export function getTenantBadgeInitial(tenantName: string): string {
  const trimmed = tenantName.trim();
  if (!trimmed) {
    return 'K';
  }
  return [...trimmed][0]?.toUpperCase() ?? 'K';
}
