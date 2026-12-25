/**
 * 校区写操作的业务错误解析。
 *
 * T16/T13 的 `90001` 使用统一外壳里的 `data.fieldErrors.<key>`；这里只做结构与文案
 * 归一，不解析后端 `msg`。页面据此把错误挂到动态控件上或转成 notification。
 */
import { ErrorCode, pickApiResponse } from '../../../api/types';

/** 从统一错误外壳提取 `90001 + data.fieldErrors`。 */
export function extractCampusFieldErrors(
  error: unknown,
): Record<string, string> | undefined {
  const body = pickApiResponse(error);
  if (body?.code !== ErrorCode.PARAM_INVALID) return undefined;

  const data = body.data as null | { fieldErrors?: unknown };
  const fieldErrors = data?.fieldErrors;
  if (
    !fieldErrors ||
    typeof fieldErrors !== 'object' ||
    Array.isArray(fieldErrors)
  ) {
    return undefined;
  }

  const normalized: Record<string, string> = {};
  for (const [field, text] of Object.entries(fieldErrors)) {
    if (typeof text === 'string' && text.trim()) {
      normalized[field] = text.trim();
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

/** 提取业务错误码；无法识别统一外壳时返回 `undefined`。 */
export function getCampusErrorCode(error: unknown): number | undefined {
  return pickApiResponse(error)?.code;
}

export function isOrgNodeNotFoundError(error: unknown): boolean {
  return getCampusErrorCode(error) === ErrorCode.ORG_NODE_NOT_FOUND;
}

export function isCampusStageRequiredError(error: unknown): boolean {
  return getCampusErrorCode(error) === ErrorCode.CAMPUS_STAGE_REQUIRED;
}

export function isCampusParamInvalidError(error: unknown): boolean {
  return getCampusErrorCode(error) === ErrorCode.PARAM_INVALID;
}
