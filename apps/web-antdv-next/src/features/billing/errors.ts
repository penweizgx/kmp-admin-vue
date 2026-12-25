import { pickApiResponse } from '#/api/types';

export function billingErrorStatus(error: unknown) {
  if (typeof error !== 'object' || error === null || !('response' in error))
    return;
  const { response } = error;
  if (
    typeof response === 'object' &&
    response !== null &&
    'status' in response &&
    typeof response.status === 'number'
  )
    return response.status;
}

export function billingErrorText(error: unknown) {
  const body = pickApiResponse(error);
  switch (body?.code) {
    case 70_001: {
      return '该记录已不可用，请重新查询。';
    }
    case 70_002: {
      return body.msg || '业务校验失败，请核对输入。';
    }
    case 70_003: {
      return '数据已变化，请重新读取并核对后再确认。';
    }
    case 70_004: {
      return '操作编号已用于另一份登记，请先核对回执。';
    }
    case 70_005: {
      return body.msg || '当前额度、服务期间或待办状态阻止此操作。';
    }
    default: {
      return billingErrorStatus(error) === 403
        ? '当前操作或对象的授权已失效。'
        : '请求失败，请重试。';
    }
  }
}

export function billingConflictIds(error: unknown): string[] {
  const details: unknown = pickApiResponse(error)?.data;
  if (
    !details ||
    typeof details !== 'object' ||
    !('conflictIds' in details) ||
    !Array.isArray(details.conflictIds)
  )
    return [];
  return details.conflictIds.filter(
    (id): id is string => typeof id === 'string',
  );
}
