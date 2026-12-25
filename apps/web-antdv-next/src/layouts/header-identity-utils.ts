import type { TenantWorkspace } from '@vben/stores';

export function resolveInstitutionNodeName(
  workspace?: null | Partial<TenantWorkspace>,
): string {
  return workspace?.tenantName?.trim() || workspace?.tenantId || '';
}

export function workspaceIdentity(
  item: TenantWorkspace,
  platformAdminLabel: string,
) {
  const employeeName = item.employeeName?.trim();
  return {
    name: employeeName || (item.platformAdmin ? platformAdminLabel : ''),
    unitName: employeeName ? item.unitName?.trim() || '' : '',
  };
}

/**
 * 头像下拉里的显示名：员工姓名 > 平台管理员标签 > 脱敏手机号。
 *
 * `currentTenant.employeeName` 只在**带租户头**的 `/identity/me` 里出现，且平台管理员没有
 * 员工身份（为 null）——这时显示"平台管理员"，不能把手机号（`realName` 的回落值）当姓名。
 */
export function resolveAccountDisplayName(options: {
  employeeName?: null | string;
  maskedPhone?: null | string;
  platformAdmin: boolean;
  platformAdminLabel: string;
}): string {
  const employeeName = (options.employeeName ?? '').trim();
  if (employeeName) {
    return employeeName;
  }
  if (options.platformAdmin) {
    return options.platformAdminLabel;
  }
  return (options.maskedPhone ?? '').trim();
}
