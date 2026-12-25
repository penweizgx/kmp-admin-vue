import type { AuthApi } from '#/api/core/auth';

export type DemoAccount = AuthApi.DemoAccount;
export type DemoConfig = AuthApi.DemoConfig;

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
    badge: raw.badge?.trim() || null,
    enabled: true,
    notice: raw.notice?.trim() || null,
    tenantName: raw.tenantName?.trim() || null,
    title: raw.title?.trim() || null,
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
