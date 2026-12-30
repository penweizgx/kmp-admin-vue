import { describe, expect, it } from 'vitest';

import {
  ErrorCode,
  isRefreshableAuthError,
  pickApiResponse,
  resolveErrorMessage,
  resolveNetworkErrorMessage,
} from './types';

describe('错误码口径（状态码收口后：协议码的 code 等于 httpStatus）', () => {
  it('六个协议码的 code 就等于 httpStatus', () => {
    expect(ErrorCode.UNAUTHENTICATED).toBe(401);
    expect(ErrorCode.ACCESS_DENIED).toBe(403);
    expect(ErrorCode.ENDPOINT_NOT_FOUND).toBe(404);
    expect(ErrorCode.METHOD_NOT_ALLOWED).toBe(405);
    expect(ErrorCode.MEDIA_TYPE_NOT_SUPPORTED).toBe(415);
    expect(ErrorCode.SYSTEM_ERROR).toBe(500);
  });

  it('认证与授权的"细节"是 5 位业务码，不是协议码', () => {
    expect(ErrorCode.AUTHENTICATION_FAILED).toBe(10_003);
    expect(ErrorCode.TENANT_ACCESS_DENIED).toBe(10_005);
    expect(ErrorCode.INVALID_REFRESH_TOKEN).toBe(10_007);
  });

  it('班级与学期专用码给出中文文案，且 20011 能指导到表单字段', () => {
    expect(ErrorCode.ACADEMIC_TERM_NOT_FOUND).toBe(20_004);
    expect(ErrorCode.CAMPUS_STAGE_REQUIRED).toBe(20_010);
    expect(ErrorCode.CLAZZ_GRADE_LEVEL_OUT_OF_DOMAIN).toBe(20_011);
    expect(ErrorCode.OPTIMISTIC_LOCK_CONFLICT).toBe(90_009);
    expect(ErrorCode.CAPABILITY_NOT_OPEN).toBe(90_010);
    expect(
      resolveErrorMessage(ErrorCode.ACADEMIC_TERM_NOT_FOUND, '学期不存在'),
    ).toBe('学期不存在或已被删除');
    expect(
      resolveErrorMessage(ErrorCode.CLAZZ_GRADE_LEVEL_OUT_OF_DOMAIN, '年级域'),
    ).toContain('重新选择年级');
    expect(
      resolveErrorMessage(ErrorCode.OPTIMISTIC_LOCK_CONFLICT, '数据已被修改'),
    ).toBe('数据已被其他请求修改，请刷新最新版本后再保存');
    expect(
      resolveErrorMessage(ErrorCode.CAPABILITY_NOT_OPEN, '能力未开放'),
    ).toBe('待后端开放：该能力尚未开放，请稍后再试');
  });

  it('90008 保持不映射，避免把具体业务规则误提示成通用文案', () => {
    expect(ErrorCode.INVARIANT_VIOLATED).toBe(90_008);
    expect(resolveErrorMessage(90_008, '日期区间重叠')).toBe('日期区间重叠');
  });

  it('已废弃 / 已退役的码一律不再出现（编号永久留空、不得复用）', () => {
    const codes = Object.values(ErrorCode) as number[];
    expect(codes).not.toContain(10_001);
    expect(codes).not.toContain(10_002);
    // 10004 的语义并入 10003
    expect(codes).not.toContain(10_004);
    // 20_005 / 20_006 随 v3 班级组 / 班级周期聚合被后端删除，**不要加回来**
    expect(codes).not.toContain(20_005);
    expect(codes).not.toContain(20_006);
    // 30_014 后端按死码清理（全仓无抛出点），**不要加回来**
    expect(codes).not.toContain(30_014);
  });
});

describe('resolveErrorMessage（错误码 → 文案）', () => {
  it('优先用错误码映射，而不是后端的 msg', () => {
    expect(
      resolveErrorMessage(
        ErrorCode.AUTHENTICATION_FAILED,
        '手机号或口令不正确',
      ),
    ).toBe('手机号或口令不正确，或账号已被禁用');
    expect(resolveErrorMessage(ErrorCode.UNAUTHENTICATED, '未认证')).toBe(
      '登录状态已过期，请重新登录',
    );
    expect(
      resolveErrorMessage(ErrorCode.TENANT_ACCESS_DENIED, '无法进入该租户'),
    ).toContain('没有有效员工关系');
    expect(resolveErrorMessage(ErrorCode.INVALID_REFRESH_TOKEN, '')).toBe(
      '登录状态已失效，请重新登录',
    );
  });

  it('没有映射的错误码回落到后端 msg', () => {
    expect(resolveErrorMessage(30_001, '员工不存在：100000199999')).toBe(
      '员工不存在：100000199999',
    );
  });

  it('码与 msg 都取不到时用兜底文案', () => {
    expect(resolveErrorMessage(undefined, undefined)).toBe(
      '请求失败，请稍后重试',
    );
    expect(resolveErrorMessage(undefined, '   ')).toBe('请求失败，请稍后重试');
    expect(resolveErrorMessage(undefined, undefined, '自定义兜底')).toBe(
      '自定义兜底',
    );
  });
});

/**
 * "该不该去续令牌"是登录流程里最容易搞错的一处判断：
 * 续错了会把用户在登录页上踢走，续漏了会让用户每 15 分钟掉线一次。
 */
describe('isRefreshableAuthError（只有凭据不可用才续令牌）', () => {
  it('401 续令牌', () => {
    expect(isRefreshableAuthError(ErrorCode.UNAUTHENTICATED)).toBe(true);
  });

  it('口令错误不续令牌（否则会把用户从登录页踢走）', () => {
    expect(isRefreshableAuthError(ErrorCode.AUTHENTICATION_FAILED)).toBe(false);
  });

  it('刷新令牌已失效不续令牌（续了也是二次失败）', () => {
    expect(isRefreshableAuthError(ErrorCode.INVALID_REFRESH_TOKEN)).toBe(false);
  });

  it('权限不足、进不了租户都不续令牌', () => {
    expect(isRefreshableAuthError(ErrorCode.ACCESS_DENIED)).toBe(false);
    expect(isRefreshableAuthError(ErrorCode.TENANT_ACCESS_DENIED)).toBe(false);
  });

  it('取不到 code 时沿用旧行为：尝试续期', () => {
    expect(isRefreshableAuthError(undefined)).toBe(true);
  });
});

describe('pickApiResponse（从错误对象里取统一返回体）', () => {
  it('从 error.response.data 里取出外壳', () => {
    const body = { code: 10_005, data: null, msg: '无法进入该租户' };
    expect(pickApiResponse({ response: { data: body } })).toEqual(body);
  });

  it('取不到时返回 undefined（网络错误、非本后端响应）', () => {
    expect(pickApiResponse(new Error('Network Error'))).toBeUndefined();
    expect(
      pickApiResponse({ response: { data: '<html>502</html>' } }),
    ).toBeUndefined();
    expect(
      pickApiResponse({ response: { data: { message: 'ok' } } }),
    ).toBeUndefined();
  });
});

describe('考勤业务码的默认文案', () => {
  it('60002/60003/60009/60010 都有可读指引，而不是只回后端 msg', () => {
    expect(
      resolveErrorMessage(ErrorCode.ATTENDANCE_DAY_NOT_ELIGIBLE, '不可执行'),
    ).toContain('不允许此操作');
    expect(
      resolveErrorMessage(ErrorCode.ATTENDANCE_MONTH_LOCKED, '锁定'),
    ).toContain('归档');
    expect(
      resolveErrorMessage(ErrorCode.ATTENDANCE_OBJECT_NOT_FOUND, '不存在'),
    ).toContain('刷新');
    expect(
      resolveErrorMessage(ErrorCode.ATTENDANCE_COMMAND_INPUT_CONFLICT, '冲突'),
    ).toContain('重新操作');
  });

  it('未覆盖的业务码仍回落后端 msg', () => {
    expect(resolveErrorMessage(60_099, '自定义提示')).toBe('自定义提示');
  });
});

describe('多语言环境下的错误提示解析', () => {
  it('英文环境下优先返回后端多语言 msg 而不是前端中文映射', () => {
    expect(
      resolveErrorMessage(
        ErrorCode.AUTHENTICATION_FAILED,
        'Invalid phone number or password, or the account is disabled',
        undefined,
        'en-US',
      ),
    ).toBe('Invalid phone number or password, or the account is disabled');
  });

  it('韩文环境下优先返回后端多语言 msg 而不是前端中文映射', () => {
    expect(
      resolveErrorMessage(
        ErrorCode.AUTHENTICATION_FAILED,
        '휴대폰 번호 또는 비밀번호가 올바르지 않거나 계정이 비활성화되었습니다',
        undefined,
        'ko-KR',
      ),
    ).toBe('휴대폰 번호 또는 비밀번호가 올바르지 않거나 계정이 비활성화되었습니다');
  });

  it('非中文环境下缺少 msg 时返回对应语言的兜底文案', () => {
    expect(
      resolveErrorMessage(ErrorCode.SYSTEM_ERROR, '   ', undefined, 'en-US'),
    ).toBe('Request failed, please try again later');
    expect(
      resolveErrorMessage(ErrorCode.SYSTEM_ERROR, '', undefined, 'ko-KR'),
    ).toBe('요청에 실패했습니다. 잠시 후 다시 시도해 주세요');
  });

  it('网络与网关异常按语言返回对应提示', () => {
    expect(resolveNetworkErrorMessage(502, 'zh-CN')).toBe('请求失败（HTTP 502）');
    expect(resolveNetworkErrorMessage(undefined, 'zh-CN')).toBe(
      '网络异常，请检查网络后重试',
    );
    expect(resolveNetworkErrorMessage(502, 'en-US')).toBe(
      'Request failed (HTTP 502)',
    );
    expect(resolveNetworkErrorMessage(undefined, 'en-US')).toBe(
      'Network error, please check your connection and try again',
    );
    expect(resolveNetworkErrorMessage(502, 'ko-KR')).toBe('요청 실패 (HTTP 502)');
    expect(resolveNetworkErrorMessage(undefined, 'ko-KR')).toBe(
      '네트워크 오류가 발생했습니다. 연결을 확인한 후 다시 시도해 주세요',
    );
  });
});
