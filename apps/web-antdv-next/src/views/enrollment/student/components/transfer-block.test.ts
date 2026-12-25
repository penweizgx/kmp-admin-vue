import { describe, expect, it } from 'vitest';

import { parseTransferBlock, transferBlockLinkQuery } from './transfer-block';

const context = { clazzId: '300', studentId: '100' };

const response = (data: unknown, code = 60_001) => ({ code, data });

describe('解析 60001 阻塞载荷', () => {
  it('采信与学生/源班一致的日期与月份', () => {
    const block = parseTransferBlock(
      response({
        campusId: '200',
        clazzId: '300',
        currentVersion: '3',
        dates: [
          { date: '2026-11-03', reasonCode: 'ATTENDANCE_INCOMPLETE' },
          { date: '2026-11-01', reasonCode: 'ATTENDANCE_INCOMPLETE' },
        ],
        months: ['2026-11'],
        reasonCode: 'ATTENDANCE_INCOMPLETE',
        studentId: '100',
      }),
      context,
    );
    expect(block).toEqual({
      campusId: '200',
      clazzId: '300',
      dates: ['2026-11-01', '2026-11-03'],
      months: ['2026-11'],
      studentId: '100',
    });
  });

  it('学生或源班对不上时整份载荷不采信', () => {
    const base = {
      campusId: '200',
      dates: [{ date: '2026-11-01' }],
      months: [],
    };
    expect(
      parseTransferBlock(
        response({ ...base, clazzId: '300', studentId: '999' }),
        context,
      ),
    ).toBeUndefined();
    expect(
      parseTransferBlock(
        response({ ...base, clazzId: '301', studentId: '100' }),
        context,
      ),
    ).toBeUndefined();
    expect(
      parseTransferBlock(
        response({ ...base, clazzId: '300', studentId: 100 }),
        context,
      ),
    ).toBeUndefined();
  });

  it('非 60001、缺失或无效字段一律回落到普通错误', () => {
    expect(parseTransferBlock(response({}, 90_009), context)).toBeUndefined();
    expect(parseTransferBlock(undefined, context)).toBeUndefined();
    expect(
      parseTransferBlock(
        response({
          campusId: '200',
          clazzId: '300',
          dates: null,
          studentId: '100',
        }),
        context,
      ),
    ).toBeUndefined();
    expect(
      parseTransferBlock(
        response({
          campusId: '200',
          clazzId: '300',
          dates: [{ date: '2026-13-01' }, { date: 'x' }, null],
          months: ['2026-00'],
          studentId: '100',
        }),
        context,
      ),
    ).toBeUndefined();
  });

  it('解析出的自然日与月份都去重排序并截断', () => {
    const dates = Array.from({ length: 70 }, (_, index) => ({
      date: `2026-11-${String((index % 28) + 1).padStart(2, '0')}`,
    }));
    const block = parseTransferBlock(
      response({
        campusId: '200',
        clazzId: '300',
        dates: [...dates, { date: '2026-11-01' }],
        months: ['2026-11', '2026-10', '2026-11'],
        studentId: '100',
      }),
      context,
    );
    expect(block?.dates.length).toBe(28);
    expect(block?.dates[0]).toBe('2026-11-01');
    expect(block?.months).toEqual(['2026-10', '2026-11']);
  });

  it('定位查询只带已校验的 ID 与日期', () => {
    const block = {
      campusId: '200',
      clazzId: '300',
      dates: ['2026-11-02'],
      months: [],
      studentId: '100',
    };
    expect(transferBlockLinkQuery(block, '2026-11-02')).toEqual({
      campusId: '200',
      clazzId: '300',
      date: '2026-11-02',
      studentId: '100',
    });
    // 非法日期回落到首个阻塞日，不把未校验字符串带进路由。
    expect(transferBlockLinkQuery(block, 'not-a-date').date).toBe('2026-11-02');
  });
});
