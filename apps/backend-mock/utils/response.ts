import type { EventHandlerRequest, H3Event } from 'h3';

import { setResponseStatus } from 'h3';

/**
 * ============================================================================
 * kmp3 后端契约的返回体（`{ code, data, msg }`）
 * ============================================================================
 *
 * 后端自 2026-09-18 起**所有响应都是同一种外壳**——包括错误与安全层的 401/403：
 * 成功 `code` 恒为 0、载荷在 `data`；失败 `code` 是 5 位业务错误码、`data` 一般为 null。
 * **HTTP 状态码仍是真实的**（401/403/409…，不是一律 200）。
 *
 * 注意与上面 Vben 原版的 `useResponseSuccess`（`{code,data,error,message}`）区分：
 * 那一套服务于 `api/system/*` 等演示端点，前端登录流程只认下面这一套。
 */
export function apiSuccess<T = any>(data: T = null as T) {
  return {
    code: 0,
    data,
    msg: 'ok',
  };
}

/**
 * 业务失败：设置真实 HTTP 状态码并返回统一外壳
 *
 * @param event h3 事件
 * @param status HTTP 状态码（401 去续令牌、403 权限/租户、409 冲突、503 通道未配置…）
 * @param code 5 位业务错误码
 * @param msg 给人读的一句话（中文）
 */
export function apiError(
  event: H3Event<EventHandlerRequest>,
  status: number,
  code: number,
  msg: string,
  data: any = null,
) {
  setResponseStatus(event, status);
  return {
    code,
    data,
    msg,
  };
}

export function useResponseSuccess<T = any>(data: T) {
  return {
    code: 0,
    data,
    error: null,
    message: 'ok',
  };
}

export function usePageResponseSuccess<T = any>(
  page: number | string,
  pageSize: number | string,
  list: T[],
  { message = 'ok' } = {},
) {
  const pageData = pagination(
    Number.parseInt(`${page}`),
    Number.parseInt(`${pageSize}`),
    list,
  );

  return {
    ...useResponseSuccess({
      items: pageData,
      total: list.length,
    }),
    message,
  };
}

export function useResponseError(message: string, error: any = null) {
  return {
    code: -1,
    data: null,
    error,
    message,
  };
}

export function forbiddenResponse(
  event: H3Event<EventHandlerRequest>,
  message = 'Forbidden Exception',
) {
  setResponseStatus(event, 403);
  return useResponseError(message, message);
}

export function unAuthorizedResponse(event: H3Event<EventHandlerRequest>) {
  setResponseStatus(event, 401);
  return useResponseError('Unauthorized Exception', 'Unauthorized Exception');
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function pagination<T = any>(
  pageNo: number,
  pageSize: number,
  array: T[],
): T[] {
  const offset = (pageNo - 1) * Number(pageSize);
  return offset + Number(pageSize) >= array.length
    ? array.slice(offset)
    : array.slice(offset, offset + Number(pageSize));
}
