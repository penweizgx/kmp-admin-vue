import { describe, expect, it } from 'vitest';

import {
  conflictReasonKey,
  isDecidable,
  isMaintainable,
  parseLeaveConflict,
  readLeavePageShell,
  validateLeaveRegister,
} from './attendance-leave-types';
import { ErrorCode } from './types';

function failure(code: number, data: unknown) {
  return { response: { data: { code, data, msg: 'x' } } };
}

describe('请假分页归一', () => {
  it('保留字符串 total 并单独给出可展示数值', () => {
    const page = readLeavePageShell(
      {
        items: [{ recordId: '1' }],
        page: 2,
        size: 1,
        total: '3',
        totalPages: 3,
      },
      { page: 1, size: 20 },
    );
    expect(page.total).toBe('3');
    expect(page.totalNumber).toBe(3);
    expect(page.items).toHaveLength(1);
  });

  it('脏载荷回落为空页而不是抛出', () => {
    expect(readLeavePageShell(null)).toMatchObject({
      items: [],
      page: 1,
      total: '0',
      totalNumber: 0,
      totalPages: 0,
    });
    const dirty = readLeavePageShell({ items: 'oops', total: 'abc' });
    expect(dirty.items).toEqual([]);
    expect(dirty.totalNumber).toBe(0);
  });

  it('缺省 totalPages 时按 size 重算', () => {
    expect(
      readLeavePageShell({ items: [], total: '41' }, { size: 20 }).totalPages,
    ).toBe(3);
  });
});

describe('请假冲突解析', () => {
  it('读取 60004 明细并按日期排序去重', () => {
    const conflict = parseLeaveConflict(
      failure(ErrorCode.ATTENDANCE_FACT_CONFLICT, {
        campusId: '10',
        clazzId: '20',
        dates: [
          { date: '2026-12-02', reasonCode: 'ON_LEAVE' },
          { date: '2026-12-01', reasonCode: 'ALREADY_PRESENT' },
        ],
        months: ['2026-12'],
        reasonCode: 'ON_LEAVE',
        studentId: '30',
      }),
      { campusId: '10', studentId: '30' },
    );
    expect(conflict?.dates).toEqual(['2026-12-01', '2026-12-02']);
    expect(conflict?.months).toEqual(['2026-12']);
    expect(conflict?.reasonCode).toBe('ON_LEAVE');
  });

  it('学生或校区不一致时整份丢弃，避免错误定位', () => {
    const payload = {
      campusId: '10',
      dates: [{ date: '2026-12-01', reasonCode: 'ON_LEAVE' }],
      reasonCode: 'ON_LEAVE',
      studentId: '99',
    };
    expect(
      parseLeaveConflict(failure(ErrorCode.ATTENDANCE_FACT_CONFLICT, payload), {
        studentId: '30',
      }),
    ).toBeUndefined();
    expect(
      parseLeaveConflict(failure(ErrorCode.ATTENDANCE_FACT_CONFLICT, payload), {
        campusId: '11',
      }),
    ).toBeUndefined();
  });

  it('无关错误码与空壳明细不算冲突', () => {
    expect(
      parseLeaveConflict(failure(ErrorCode.PARAM_INVALID, { campusId: '10' })),
    ).toBeUndefined();
    expect(
      parseLeaveConflict(
        failure(ErrorCode.ATTENDANCE_FACT_CONFLICT, { campusId: '10' }),
      ),
    ).toBeUndefined();
  });

  it('未知原因码回落到通用文案键', () => {
    expect(conflictReasonKey('ON_LEAVE')).toBe('onLeave');
    expect(conflictReasonKey('SOMETHING_NEW')).toBe('unknown');
  });
});

describe('请假状态与本地校验', () => {
  it('只有待受理可受理、只有生效中可维护', () => {
    expect(isDecidable('PENDING_REVIEW')).toBe(true);
    expect(isDecidable('APPROVED')).toBe(false);
    expect(isMaintainable('ACTIVE')).toBe(true);
    expect(isMaintainable('ENDED')).toBe(false);
  });

  it('登记校验按字段给出问题键', () => {
    expect(
      validateLeaveRegister({
        fromDate: '2026-12-02',
        reason: ' ',
        studentId: '1',
        toDate: '2026-12-01',
        type: 'SICK_LEAVE',
      }),
    ).toEqual(['reasonRequired', 'dateRange']);
    expect(validateLeaveRegister({})).toEqual([
      'studentRequired',
      'typeRequired',
      'fromDate',
      'toDate',
      'reasonRequired',
    ]);
  });
});
