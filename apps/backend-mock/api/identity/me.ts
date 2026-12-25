import { defineEventHandler } from 'h3';
import { readTenantId, verifyAccessToken } from '~/utils/kmp-auth';
import { findKmpAccountById } from '~/utils/mock-data';
import { apiError, apiSuccess } from '~/utils/response';

/**
 * 当前账号信息 + 工作空间 + 本租户身份与权限码（需令牌）
 *
 * 契约：`GET /api/identity/me`，**两种形态都合法**：
 *  - 不带 `X-Tenant-Id` → 账号级：`currentTenant: null`、`authorities: []`；
 *  - 带 `X-Tenant-Id` → 租户级：追加本租户身份与权限码。
 *
 * 这是**登录之后前端第一个该调的接口**：
 * `workspaces` 决定进哪个租户、`currentTenant` 回答"我在这个租户里是谁"、
 * `authorities` 回答"我能做什么"。
 *
 * 它刻意**不需要权限码**：授权依据是"令牌主体就是你自己"（accountId 只取自令牌）。
 * 若用权限码把守，新账号会陷入死循环——它还没有员工关系、没有角色、没有任何权限码，
 * 却必须能查到"我能进哪些租户"才能选择租户。
 *
 * 状态码分支：
 *  - **401 + `code: 401`** 未认证（六种协议码之一，`code` 等于状态码）；
 *  - **400 + `10005`** 带了租户头但账号在该租户没有有效员工关系（被移出组织 / 离职）——
 *    它是业务码，不是 403：403 只表示"已认证但缺权限码"。
 */
export default defineEventHandler((event) => {
  const accountId = verifyAccessToken(event);
  if (!accountId) {
    return apiError(event, 401, 401, '未认证：缺少或无效的访问令牌');
  }

  const account = findKmpAccountById(accountId);
  if (!account) {
    return apiError(event, 401, 401, '未认证：缺少或无效的访问令牌');
  }

  const tenantId = readTenantId(event);

  let authorities: string[] = [];
  let currentTenant = null;

  if (tenantId) {
    const workspace = account.workspaces.find(
      (item) => item.tenantId === tenantId,
    );
    // 刻意不区分"没有员工关系"与"租户不可用"：两种都不该让前端推断出租户是否存在
    if (!workspace) {
      return apiError(
        event,
        400,
        10_005,
        '无法进入该租户：账号在本租户没有有效员工关系，或租户不可用',
      );
    }
    authorities = account.authoritiesByTenant[tenantId] ?? [];
    currentTenant = {
      employeeId: workspace.employeeId,
      employeeName: workspace.employeeName,
      tenantId: workspace.tenantId,
    };
  }

  return apiSuccess({
    accountId: account.accountId,
    authorities,
    currentTenant,
    disabled: account.disabled,
    email: account.email,
    phone: account.phone,
    phoneVerified: account.phoneVerified,
    registeredAt: account.registeredAt,
    workspaces: account.workspaces,
  });
});
