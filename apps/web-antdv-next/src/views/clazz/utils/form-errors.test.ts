import { describe, expect, it, vi } from 'vitest';

import { ErrorCode } from '#/api/types';

import {
  applyFieldErrors,
  describeClazzError,
  extractFieldErrors,
  extractReinterpretCount,
  extractVersionConflict,
  isIdempotencyConflict,
} from './form-errors';

function fieldErrorBody() {
  return {
    response: {
      data: {
        code: ErrorCode.PARAM_INVALID,
        data: {
          fieldErrors: {
            campusId: ' 校区不存在 ',
            commandId: '',
            fromDate: '日期格式错误',
          },
        },
        msg: '参数校验失败',
      },
    },
  };
}

describe('extractFieldErrors', () => {
  it('只返回非空的字段级错误', () => {
    expect(extractFieldErrors(fieldErrorBody())).toEqual({
      campusId: '校区不存在',
      fromDate: '日期格式错误',
    });
  });

  it('非参数校验错误返回 undefined', () => {
    const error = {
      response: {
        data: {
          code: ErrorCode.ACADEMIC_TERM_NOT_FOUND,
          data: null,
          msg: '学期不存在',
        },
      },
    };
    expect(extractFieldErrors(error)).toBeUndefined();
  });
});

describe('applyFieldErrors', () => {
  it('按别名映射并高亮表单字段', () => {
    const setFields = vi.fn();
    const form = { setFields };
    const applied = applyFieldErrors(form, fieldErrorBody(), {
      campusId: 'campusId',
      fromDate: 'range',
    });

    expect(applied).toBe(true);
    expect(setFields).toHaveBeenCalledWith([
      { errors: ['校区不存在'], name: 'campusId' },
      { errors: ['日期格式错误'], name: 'range' },
    ]);
  });

  it('没有可映射字段时不改表单', () => {
    const setFields = vi.fn();
    const applied = applyFieldErrors({ setFields }, fieldErrorBody(), {
      year: 'year',
    });

    expect(applied).toBe(false);
    expect(setFields).not.toHaveBeenCalled();
  });
});

function apiError(code: number, data: unknown, msg = '错误') {
  return { response: { data: { code, data, msg } } };
}

describe('写操作的并发与幂等错误分支', () => {
  it('90009 提取冲突明细（aggregateId 与 currentVersion 都是 string）', () => {
    expect(
      extractVersionConflict(
        apiError(ErrorCode.OPTIMISTIC_LOCK_CONFLICT, {
          aggregateId: '10000090000200001',
          currentVersion: '3',
        }),
      ),
    ).toEqual({ aggregateId: '10000090000200001', currentVersion: '3' });

    expect(
      extractVersionConflict(
        apiError(ErrorCode.OPTIMISTIC_LOCK_CONFLICT, null),
      ),
    ).toBeUndefined();
    expect(
      extractVersionConflict(apiError(ErrorCode.PARAM_INVALID, null)),
    ).toBeUndefined();
  });

  it('90011 判定幂等冲突，其它码不算', () => {
    expect(
      isIdempotencyConflict(
        apiError(ErrorCode.COMMAND_IDEMPOTENCY_CONFLICT, null),
      ),
    ).toBe(true);
    expect(isIdempotencyConflict(apiError(ErrorCode.PARAM_INVALID, null))).toBe(
      false,
    );
    expect(isIdempotencyConflict(new Error('网络错误'))).toBe(false);
  });

  it('90001 里回显的引用班级数是字符串，需折算成数字', () => {
    // 实测错误载荷：{ referencedByClazzCount: "1" }
    expect(
      extractReinterpretCount(
        apiError(ErrorCode.PARAM_INVALID, { referencedByClazzCount: '12' }),
      ),
    ).toBe(12);
    expect(
      extractReinterpretCount(
        apiError(ErrorCode.PARAM_INVALID, { referencedByClazzCount: 3 }),
      ),
    ).toBe(3);
    expect(
      extractReinterpretCount(
        apiError(ErrorCode.PARAM_INVALID, { fieldErrors: { year: 'x' } }),
      ),
    ).toBeUndefined();
    expect(extractReinterpretCount(apiError(20_004, null))).toBeUndefined();
  });

  it('按业务码分支给出文案，认领不到的错误返回 undefined', () => {
    const messages = {
      idempotencyConflict: '命令处理中',
      paramInvalid: '校验未通过',
      versionConflict: '版本冲突',
    };
    expect(
      describeClazzError(apiError(ErrorCode.PARAM_INVALID, null), messages),
    ).toBe('校验未通过');
    expect(
      describeClazzError(
        apiError(ErrorCode.OPTIMISTIC_LOCK_CONFLICT, null),
        messages,
      ),
    ).toBe('版本冲突');
    expect(
      describeClazzError(
        apiError(ErrorCode.COMMAND_IDEMPOTENCY_CONFLICT, null),
        messages,
      ),
    ).toBe('命令处理中');
    expect(
      describeClazzError(apiError(20_004, null), messages),
    ).toBeUndefined();
    expect(describeClazzError(new Error('x'), messages)).toBeUndefined();
  });
});
