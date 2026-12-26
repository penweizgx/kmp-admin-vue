import type { SupportedLanguagesType } from '@vben/locales';

import type { AuthApi } from '#/api/core/auth';

export type TenantConfig = AuthApi.TenantConfig;

/**
 * 规整后端返回的租户公开配置：
 * 缺少有效租户编号或名称时返回 `null`，由页面按默认态渲染。
 */
export function normalizeTenantConfig(
  raw: null | TenantConfig | undefined,
): null | TenantConfig {
  const tenantId = raw?.tenantId?.toString().trim();
  const tenantName = raw?.tenantName?.trim();
  if (!tenantId || !tenantName) {
    return null;
  }

  return {
    branding:
      raw?.branding && typeof raw.branding === 'object' ? raw.branding : null,
    defaultLocale: raw?.defaultLocale?.trim() || null,
    logoUrl: raw?.logoUrl?.trim() || null,
    tenantId,
    tenantName,
    welcomeSubtitle: raw?.welcomeSubtitle?.trim() || null,
    welcomeTitle: raw?.welcomeTitle?.trim() || null,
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
  return null;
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
