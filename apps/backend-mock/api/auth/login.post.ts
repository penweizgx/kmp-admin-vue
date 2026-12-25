import { defineEventHandler, readBody } from 'h3';
import { issueTokens } from '~/utils/kmp-auth';
import { findKmpAccountByPhone } from '~/utils/mock-data';
import { apiError, apiSuccess } from '~/utils/response';

/**
 * 登录（公开）
 *
 * 契约：`POST /api/auth/login`，请求体 `{ phone, password }`——**没有租户**
 * （租户由后续请求的 `X-Tenant-Id` 头指定）。
 *
 * 状态码口径（2026-09-20 收口后：**只有六种情况保留专属状态码，其余业务失败一律 400**）：
 *  - 200 成功，`data.workspaces` 决定能进哪些租户（0 条 / 1 条 / 多条三种分支）；
 *  - **400 + `10003`** 登录失败：账号不存在、口令错、账号被禁用**合并成一个码**
 *    （防手机号枚举；且"认证细节失败"是业务码，不是 401——401 只表示"没有可用凭据"）；
 *  - 400 + `90001` 手机号或口令缺失。
 */
export default defineEventHandler(async (event) => {
  const body = await readBody(event).catch(() => null);
  const phone = `${body?.phone ?? ''}`.trim();
  const password = `${body?.password ?? ''}`;

  if (!phone || !password) {
    return apiError(event, 400, 90_001, '参数校验失败：手机号与口令均为必填');
  }

  const account = findKmpAccountByPhone(phone);

  // 账号不存在、口令错误、账号被禁用共用同一个码：区分它们会把登录端点变成手机号枚举接口
  if (!account || account.password !== password || account.disabled) {
    return apiError(event, 400, 10_003, '手机号或口令不正确，或账号已被禁用');
  }

  return apiSuccess({
    ...issueTokens(account.accountId),
    accountId: account.accountId,
    workspaces: account.workspaces,
  });
});
