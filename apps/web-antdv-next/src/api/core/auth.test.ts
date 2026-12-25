/**
 * 账号信息客户端的**租户口径**用例。
 *
 * `/api/identity/me` 的 `authorities` 不是一个全局权限清单，而是**本次请求上下文**的：
 * 带 `X-Tenant-Id` ⇒ 租户层码；不带 ⇒ 平台层码（平台管理员才有）。平台管理页要判定
 * `platform:tenant:list` 等平台层码，必须走 `getPlatformAccountInfoApi`（显式跳过租户头），
 * 不能复用登录/切租户时那份租户口径的响应。这里钉住两个客户端各自发出的请求形状，
 * 防止日后有人"顺手"把 skip 开关去掉。
 *
 * ⚠️ 用例标题不得以大写字母开头（`vitest/prefer-lowercase-title`）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestClient = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

const baseRequestClient = vi.hoisted(() => ({
  post: vi.fn(),
}));

vi.mock('#/api/request', () => ({ baseRequestClient, requestClient }));

import { getAccountInfoApi, getPlatformAccountInfoApi } from './auth';

describe('账号信息客户端（租户口径）', () => {
  beforeEach(() => {
    requestClient.get.mockReset();
    requestClient.post.mockReset();
    baseRequestClient.post.mockReset();
  });

  it('普通账号信息不跳过租户头：拦截器按当前租户统一附加', async () => {
    requestClient.get.mockResolvedValue({});

    await getAccountInfoApi();

    expect(requestClient.get).toHaveBeenCalledWith('/identity/me');
  });

  it('平台层账号信息显式跳过租户头：否则拿不到 platform:* 权限码', async () => {
    requestClient.get.mockResolvedValue({});

    await getPlatformAccountInfoApi();

    expect(requestClient.get).toHaveBeenCalledWith('/identity/me', {
      skipTenantHeader: true,
    });
  });
});
