import { defineEventHandler, readBody } from 'h3';
import { revokeRefreshToken, verifyAccessToken } from '~/utils/kmp-auth';
import { apiError, apiSuccess } from '~/utils/response';

/**
 * 退出登录（需令牌）
 *
 * 契约：`POST /api/auth/logout`，请求体 `{ refreshToken }` → **200 + `data: null`**
 * （改造前是 204 无响应体）。
 *
 * 语义与后端一致：
 *  - **吊销** refreshToken（不是只清 Cookie——前端把令牌存在 store 里）；
 *  - **幂等**：重复登出不报错；
 *  - 未认证（没带有效访问令牌）→ **401 + `code: 401`**
 *    （六种协议码之一，`code` 等于状态码）。
 */
export default defineEventHandler(async (event) => {
  const accountId = verifyAccessToken(event);
  if (!accountId) {
    return apiError(event, 401, 401, '未认证：缺少或无效的访问令牌');
  }

  const body = await readBody(event).catch(() => null);
  const refreshToken = `${body?.refreshToken ?? ''}`;
  if (refreshToken) {
    revokeRefreshToken(refreshToken);
  }

  return apiSuccess(null);
});
