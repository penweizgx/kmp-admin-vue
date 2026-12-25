import type { EventHandlerRequest, H3Event } from 'h3';

import { randomUUID } from 'node:crypto';

import { getHeader } from 'h3';
import jwt from 'jsonwebtoken';

/**
 * kmp3 后端契约的 Mock 令牌实现
 *
 * 刻意**对齐后端的真实口径**，否则 Mock 里跑通的流程到真机上会翻车：
 *
 *  - accessToken 有效期 **15 分钟**（后端 `expiresIn: 900`）——这样才能真正验证前端
 *    "401 → 用 refreshToken 续期 → 重放原请求"这条链路，而不是等到用户被踢下线才发现；
 *  - refreshToken 有效期 **14 天**；
 *  - 刷新是**轮换式**：旧 refreshToken 立即失效，前端必须把新的存回去；
 *  - 登出会**吊销** refreshToken（幂等：重复登出不报错）；
 *  - 令牌载荷里**只有** `sub`/`jti`/`tokenType`/`iat`/`exp`——**没有租户、没有权限码**
 *    （租户走 `X-Tenant-Id` 头、权限走 `/api/identity/me`）。
 */
const TOKEN_SECRET = 'kmp3-mock-token-secret';
const ACCESS_TOKEN_TTL_SECONDS = 900;
const REFRESH_TOKEN_TTL_SECONDS = 1_209_600;

export interface KmpTokenPayload {
  exp: number;
  iat: number;
  jti: string;
  /** 账号 id */
  sub: string;
  tokenType: 'access' | 'refresh';
}

/** 已吊销的 refreshToken（jti）：登出与轮换都会写进来 */
const revokedRefreshTokens = new Set<string>();

function sign(accountId: string, tokenType: 'access' | 'refresh') {
  const expiresIn =
    tokenType === 'access'
      ? ACCESS_TOKEN_TTL_SECONDS
      : REFRESH_TOKEN_TTL_SECONDS;
  return jwt.sign({ sub: accountId, tokenType }, TOKEN_SECRET, {
    expiresIn,
    jwtid: randomUUID(),
  });
}

export function issueTokens(accountId: string) {
  return {
    accessToken: sign(accountId, 'access'),
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    refreshExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
    refreshToken: sign(accountId, 'refresh'),
    tokenType: 'Bearer',
  };
}

function verify(
  token: string,
  expectedType: 'access' | 'refresh',
): KmpTokenPayload | null {
  try {
    const payload = jwt.verify(token, TOKEN_SECRET) as KmpTokenPayload;
    if (payload.tokenType !== expectedType) {
      return null;
    }
    if (expectedType === 'refresh' && revokedRefreshTokens.has(payload.jti)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

/** 从 `Authorization: Bearer <token>` 里取出访问令牌 */
export function readBearerToken(event: H3Event<EventHandlerRequest>) {
  const authHeader = getHeader(event, 'Authorization');
  if (!authHeader?.startsWith('Bearer')) {
    return null;
  }
  const parts = authHeader.split(' ');
  if (parts.length !== 2) {
    return null;
  }
  return parts[1] as string;
}

/** 校验访问令牌，返回账号 id（无效/过期返回 null） */
export function verifyAccessToken(event: H3Event<EventHandlerRequest>) {
  const token = readBearerToken(event);
  if (!token) {
    return null;
  }
  return verify(token, 'access')?.sub ?? null;
}

/**
 * 消费刷新令牌（**轮换**）：校验通过后立刻把旧令牌吊销
 *
 * 旧令牌立即失效是后端的真实行为，也是"刷新令牌被重放"能被发现的前提。
 */
export function consumeRefreshToken(token: string) {
  const payload = verify(token, 'refresh');
  if (!payload) {
    return null;
  }
  revokedRefreshTokens.add(payload.jti);
  return payload.sub;
}

/** 吊销刷新令牌（登出用，幂等） */
export function revokeRefreshToken(token: string) {
  const payload = verify(token, 'refresh');
  if (payload) {
    revokedRefreshTokens.add(payload.jti);
  }
}

/** 读取 `X-Tenant-Id` 请求头 */
export function readTenantId(event: H3Event<EventHandlerRequest>) {
  const tenantId = getHeader(event, 'X-Tenant-Id');
  return tenantId?.trim() || null;
}
