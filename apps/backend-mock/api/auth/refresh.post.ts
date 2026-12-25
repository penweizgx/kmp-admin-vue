import { defineEventHandler, readBody } from 'h3';
import { consumeRefreshToken, issueTokens } from '~/utils/kmp-auth';
import { findKmpAccountById } from '~/utils/mock-data';
import { apiError, apiSuccess } from '~/utils/response';

/**
 * 刷新令牌（公开）
 *
 * 契约：`POST /api/auth/refresh`，请求体 `{ refreshToken }`——**不是 Cookie**。
 * 响应与登录**同一个形状**（`TokenResponse`），并**顺带刷新工作空间清单**
 * （员工关系可能在这 15 分钟里变了）。
 *
 * 状态码口径：
 *  - 200 成功，且**轮换**：旧 refreshToken 立即失效，前端必须把新返回的存回去；
 *  - **400 + `10007`** 刷新令牌非法/过期/已吊销——前端应跳登录，续令牌没有意义
 *    （它是业务码而不是 401：401 只表示"这次请求没有可用凭据"）。
 */
export default defineEventHandler(async (event) => {
  const body = await readBody(event).catch(() => null);
  const refreshToken = `${body?.refreshToken ?? ''}`;

  if (!refreshToken) {
    return apiError(event, 400, 10_007, '刷新令牌非法、已过期或已吊销');
  }

  // 消费（= 校验 + 立即吊销旧令牌）
  const accountId = consumeRefreshToken(refreshToken);
  if (!accountId) {
    return apiError(event, 400, 10_007, '刷新令牌非法、已过期或已吊销');
  }

  const account = findKmpAccountById(accountId);
  if (!account || account.disabled) {
    return apiError(event, 400, 10_007, '刷新令牌非法、已过期或已吊销');
  }

  return apiSuccess({
    ...issueTokens(account.accountId),
    accountId: account.accountId,
    workspaces: account.workspaces,
  });
});
