import type { AuthApi } from '#/api/core/auth';

export type DemoAccount = AuthApi.DemoAccount;
export type DemoConfig = AuthApi.DemoConfig;

export interface DemoLanguageEntry {
  current: boolean;
  href: string;
  label: string;
  locale: string;
  tenantId: string;
}

const DEMO_LANGUAGE_SITES: ReadonlyArray<Omit<DemoLanguageEntry, 'current'>> = [
  {
    href: 'https://td1000003.doixiao.com',
    label: '简体中文',
    locale: 'zh-CN',
    tenantId: '1000003',
  },
  {
    href: 'https://td1000001.doixiao.com',
    label: 'English',
    locale: 'en-US',
    tenantId: '1000001',
  },
  {
    href: 'https://td1000002.doixiao.com',
    label: '한국어',
    locale: 'ko-KR',
    tenantId: '1000002',
  },
];

/**
 * 返回多语言演示站点入口清单，并标记当前所在演示租户。
 */
export function getDemoLanguageEntries(
  currentTenantId?: null | string,
): DemoLanguageEntry[] {
  const normalized = currentTenantId?.trim() || null;
  return DEMO_LANGUAGE_SITES.map((item) => ({
    ...item,
    current: normalized !== null && item.tenantId === normalized,
  }));
}

/**
 * 规整后端返回的演示环境配置：
 * - 关闭或空配置返回 `null`；
 * - 过滤掉手机号或口令缺失的无效账号项。
 */
export function normalizeDemoConfig(
  raw: DemoConfig | null | undefined,
): DemoConfig | null {
  if (!raw?.enabled) {
    return null;
  }

  const accounts = (raw.accounts ?? []).filter(
    (item) => Boolean(item.phone?.trim()) && Boolean(item.password),
  );

  return {
    accounts,
    enabled: true,
  };
}

/**
 * 组装演示账号登录参数
 */
export function buildDemoLoginCredentials(
  account: Pick<DemoAccount, 'password' | 'phone'>,
) {
  return {
    password: account.password,
    phone: account.phone.trim(),
  };
}
