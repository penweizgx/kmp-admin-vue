/**
 * 该文件可自行根据业务逻辑进行调整
 *
 * 对接的是 kmp3 后端（统一返回体 `{code,data,msg}`，租户走 `X-Tenant-Id` 请求头）。
 * 三条口径决定了这里的实现，改动前请先读 `kmp3/docs/API.md` §一、§四、§五：
 *  1. 租户**不在令牌里**，每个租户级请求都要带 `X-Tenant-Id`（平台级端点除外，见 `./tenant`）；
 *  2. **`401` 只有一种含义**——没有可用凭据，这时才去续令牌；
 *     口令错（`10003`）、刷新令牌失效（`10007`）都是 `400` 业务码，续令牌没有意义；
 *  3. `400 + code 10005`（进不了该租户）应**重选租户**，而**不是**重新登录——令牌仍然有效。
 */
import type { RequestClientConfig, RequestClientOptions } from '@vben/request';

import type { TenantScopeConfig } from './tenant';

import { useAppConfig } from '@vben/hooks';
import { preferences } from '@vben/preferences';
import {
  authenticateResponseInterceptor,
  defaultResponseInterceptor,
  errorMessageResponseInterceptor,
  RequestClient,
} from '@vben/request';
import { useAccessStore } from '@vben/stores';

import { message } from 'antdv-next';

import { useAuthStore } from '#/store';
import { needsCampus, useCampusStore } from '#/store/campus';

import { refreshTokenApi } from './core';
import {
  resolveEffectiveTenantId,
  shouldAttachTenantHeader,
} from './tenant';
import {
  ErrorCode,
  isRefreshableAuthError,
  pickApiResponse,
  resolveErrorMessage,
} from './types';

const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);

/** 页面就地展示请求错误时可以关闭通用提示，会话处理仍由拦截器负责。 */
export interface InlineRequestErrorConfig extends RequestClientConfig {
  showErrorMessage?: false;
}

function createRequestClient(baseURL: string, options?: RequestClientOptions) {
  const client = new RequestClient({
    ...options,
    baseURL,
  });

  /**
   * 重新认证逻辑：清掉本地会话并回登录页
   */
  async function doReAuthenticate() {
    console.warn('Access token or refresh token is invalid or expired. ');
    const accessStore = useAccessStore();
    const authStore = useAuthStore();
    accessStore.setAccessToken(null);
    accessStore.setRefreshToken(null);
    if (
      preferences.app.loginExpiredMode === 'modal' &&
      accessStore.isAccessChecked
    ) {
      accessStore.setLoginExpired(true);
    } else {
      await authStore.logout();
    }
  }

  /**
   * 刷新token逻辑
   *
   * 后端是**轮换式**刷新：旧刷新令牌立即失效，必须把新令牌存回去，
   * 并且顺带刷新工作空间清单（员工关系可能已变）。
   */
  async function doRefreshToken() {
    const accessStore = useAccessStore();
    const refreshToken = accessStore.refreshToken;
    if (!refreshToken) {
      throw new Error('缺少 refreshToken，无法续期');
    }
    const result = await refreshTokenApi(refreshToken);
    accessStore.setAccessToken(result.accessToken);
    accessStore.setRefreshToken(result.refreshToken);
    // setWorkspaces 内部会在"当前租户已不在清单里"时自动清空当前租户
    accessStore.setWorkspaces(result.workspaces ?? []);
    return result.accessToken;
  }

  function formatToken(token: null | string) {
    return token ? `Bearer ${token}` : null;
  }

  // 请求头处理
  client.addRequestInterceptor({
    fulfilled: async (config) => {
      const accessStore = useAccessStore();

      config.headers.Authorization = formatToken(accessStore.accessToken);
      config.headers['Accept-Language'] = preferences.app.locale;

      // 租户头：一次请求只带一个租户，平台级端点除外；
      // 个别请求（如平台层 /identity/me）可用 `skipTenantHeader` 显式跳过。
      // 它是业务私有字段，`@vben/request` 的 config 类型不认识，只能断言读取。
      const { skipTenantHeader } = config as TenantScopeConfig;
      const effectiveTenantId = resolveEffectiveTenantId(
        accessStore.currentTenantId,
      );
      if (
        shouldAttachTenantHeader({
          currentTenantId: effectiveTenantId,
          skipTenantHeader,
          url: config.url,
        })
      ) {
        config.headers['X-Tenant-Id'] = effectiveTenantId;
        if (needsCampus(config.url)) {
          const id = useCampusStore().campusId;
          if (
            !id ||
            (config.headers['X-Campus-Id'] &&
              config.headers['X-Campus-Id'] !== id)
          ) {
            throw new Error('当前校区已变化，请重新打开业务页面');
          }
          config.headers['X-Campus-Id'] = id;
        }
      }
      return config;
    },
  });

  // 处理返回的响应数据格式（后端外壳：code / data / msg，成功码恒为 0）
  client.addResponseInterceptor(
    defaultResponseInterceptor({
      codeField: 'code',
      dataField: 'data',
      successCode: 0,
    }),
  );

  // token过期的处理
  client.addResponseInterceptor(
    authenticateResponseInterceptor({
      client,
      doReAuthenticate,
      doRefreshToken,
      enableRefreshToken: preferences.app.enableRefreshToken,
      formatToken,
      /**
       * 只有"凭据不可用"（`401`）才值得续期
       *
       * 登录口令错误虽然也可能被答成 401（取决于后端版本），但去续令牌是错的——
       * 续了只会二次失败，还会把用户从登录页踢走。
       */
      shouldRefresh: (error) =>
        isRefreshableAuthError(pickApiResponse(error)?.code),
    }),
  );

  // 通用的错误处理,如果没有进入上面的错误处理逻辑，就会进入这里
  client.addResponseInterceptor(
    errorMessageResponseInterceptor((msg: string, error) => {
      const body = pickApiResponse(error);
      const code = body?.code;

      // 刷新令牌非法/过期/已吊销（`400 + 10007`）：续令牌没有意义，只能回登录页
      if (code === ErrorCode.INVALID_REFRESH_TOKEN) {
        message.error(resolveErrorMessage(code, body?.msg));
        void doReAuthenticate();
        return;
      }

      // 进不了该租户（`400 + 10005`）：账号在本租户没有有效员工关系（被移出组织 / 离职）。
      // 正确动作是**清空租户并让用户重选**，而不是重新登录——令牌仍然有效。
      if (code === ErrorCode.TENANT_ACCESS_DENIED) {
        const accessStore = useAccessStore();
        accessStore.clearTenantContext();
        message.error(resolveErrorMessage(code, body?.msg));
        void useAuthStore().handleTenantInvalid();
        return;
      }

      const request = error?.config as InlineRequestErrorConfig | undefined;
      if (request?.showErrorMessage === false) return;

      // 取不到统一外壳：网络不通、网关返回、或后端版本较旧（错误体是 Spring 默认形状）。
      // 这时**不要**把 axios 的英文 message（"Network Error"）抛给用户。
      if (!body) {
        const status = error?.response?.status;
        message.error(
          status ? `请求失败（HTTP ${status}）` : '网络异常，请检查网络后重试',
        );
        return;
      }

      message.error(resolveErrorMessage(code, body.msg, msg));
    }),
  );

  return client;
}

export const requestClient = createRequestClient(apiURL, {
  responseReturn: 'data',
});

export const baseRequestClient = new RequestClient({ baseURL: apiURL });
