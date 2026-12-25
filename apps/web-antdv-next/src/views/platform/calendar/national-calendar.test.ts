import type { NationalCalendarPublicationPreview } from '../../../api/calendar-types';
import type { NationalDateRange } from './national-calendar';

import { describe, expect, it, vi } from 'vitest';

import {
  canMaintainNationalCalendar,
  chinaCalendarYear,
  describeNationalCalendarError,
  expandNationalDateRanges,
  groupNationalDays,
  isCalendarYear,
  isPublishedDraft,
  mapDraftFieldErrors,
  nationalCalendarMonths,
  publicationResultMustBeChecked,
  publishNationalDraft,
} from './national-calendar';

function failure(code: number, data: unknown) {
  return { response: { data: { code, data, msg: '不用于判断分支的文案' } } };
}

describe('国家年度日历', () => {
  it('以中国时区的跨年零点设置默认年份', () => {
    expect(chinaCalendarYear(new Date('2025-12-31T15:59:59Z'))).toBe(2025);
    expect(chinaCalendarYear(new Date('2025-12-31T16:00:00Z'))).toBe(2026);
  });

  it('只接受契约范围内的整数年份', () => {
    expect(isCalendarYear(1000)).toBe(true);
    expect(isCalendarYear(9999)).toBe(true);
    expect(isCalendarYear(999)).toBe(false);
    expect(isCalendarYear(10_000)).toBe(false);
    expect(isCalendarYear(2026.5)).toBe(false);
    expect(isCalendarYear('2026')).toBe(false);
  });

  it('保留字段路径和说明，忽略意外的非字符串明细', () => {
    expect(
      describeNationalCalendarError(
        failure(90_001, {
          fieldErrors: { 'days[0].date': '日期重复', 'days[0].type': 1 },
        }),
      ),
    ).toEqual({ fields: { 'days[0].date': '日期重复' }, kind: 'fields' });
  });

  it('按错误码和结构化原因识别草稿冲突与年度结束', () => {
    expect(
      describeNationalCalendarError(
        failure(90_009, { reason: 'DRAFT_REVISION_CHANGED' }),
      ),
    ).toEqual({ kind: 'revision' });
    expect(
      describeNationalCalendarError(
        failure(90_008, { reason: 'NATIONAL_YEAR_IN_PAST' }),
      ),
    ).toEqual({ kind: 'closed' });
    expect(
      describeNationalCalendarError(failure(90_009, { reason: 'OTHER' })),
    ).toEqual({ kind: 'request' });
    expect(describeNationalCalendarError(failure(403, null))).toEqual({
      kind: 'forbidden',
    });
  });

  it('由服务端决定年度是否可维护，跨年拒绝后立即禁用操作', () => {
    const calendar = { canMaintain: true };
    expect(canMaintainNationalCalendar(calendar)).toBe(true);
    expect(canMaintainNationalCalendar({ canMaintain: false })).toBe(false);
    expect(canMaintainNationalCalendar(undefined)).toBe(false);
    expect(
      canMaintainNationalCalendar(
        calendar,
        describeNationalCalendarError(
          failure(90_008, { reason: 'NATIONAL_YEAR_IN_PAST' }),
        ),
      ),
    ).toBe(false);
  });

  it('要求已失效的发布预览重新读取年度', () => {
    for (const reason of ['PREVIEW_EXPIRED', 'CONFIRMATION_INPUT_CHANGED']) {
      expect(
        describeNationalCalendarError(failure(90_009, { reason })),
      ).toEqual({
        kind: 'preview',
      });
    }
    expect(
      describeNationalCalendarError(
        failure(90_008, { reason: 'NATIONAL_YEAR_NOT_DRAFT' }),
      ),
    ).toEqual({ kind: 'preview' });
  });
});

const holiday = {
  holidayName: ' 测试假期 ',
  type: 'NATIONAL_HOLIDAY',
} as const;

function range(from: string, to: string): NationalDateRange {
  return { ...holiday, from, to };
}

describe('国家日历日期区间', () => {
  it('包含首尾和闰日，并在排序后保留每个日项的区间位置', () => {
    const result = expandNationalDateRanges(
      [
        range('', '2028-03-05'),
        range('2028-02-28', '2028-03-01'),
        range('2028-01-01', ''),
        range('2028-03-12', '2028-03-12'),
      ],
      2028,
    );
    expect(result.issues).toEqual([]);
    expect(
      result.days.map(({ day, row }) => [day.date, day.holidayName, row]),
    ).toEqual([
      ['2028-01-01', '测试假期', 2],
      ['2028-02-28', '测试假期', 1],
      ['2028-02-29', '测试假期', 1],
      ['2028-03-01', '测试假期', 1],
      ['2028-03-05', '测试假期', 0],
      ['2028-03-12', '测试假期', 3],
    ]);
    expect(
      mapDraftFieldErrors(
        { days: '清单太大', 'days[2].holidayName': '名称有误' },
        result.days,
      ),
    ).toEqual({
      form: ['清单太大'],
      rows: [
        {
          date: '2028-02-29',
          field: 'holidayName',
          message: '名称有误',
          row: 1,
        },
      ],
    });
  });

  it('定位缺失日期、单填无效日期、跨年、倒序和重叠范围', () => {
    const result = expandNationalDateRanges(
      [
        range('', ''),
        range('', '2027-02-29'),
        range('2027-12-31', '2028-01-01'),
        range('2027-04-04', '2027-04-03'),
        range('2027-05-01', '2027-05-03'),
        range('2027-05-03', ''),
      ],
      2027,
    );
    expect(result.issues).toEqual([
      { field: 'from', kind: 'required', row: 0 },
      { field: 'to', kind: 'date', row: 1 },
      { field: 'to', kind: 'year', row: 2 },
      { field: 'to', kind: 'reversed', row: 3 },
      { date: '2027-05-03', field: 'from', kind: 'overlap', row: 4 },
      { date: '2027-05-03', field: 'from', kind: 'overlap', row: 5 },
    ]);
    expect(expandNationalDateRanges([], 2027)).toEqual({
      days: [],
      issues: [],
    });
  });

  it('将名称和类型相同的连续日期合并为区间', () => {
    const days = expandNationalDateRanges(
      [range('2027-12-24', '2027-12-26')],
      2027,
    ).days.map(({ day }) => day);
    const grouped = groupNationalDays(days);
    expect(grouped).toEqual([
      {
        from: '2027-12-24',
        holidayName: '测试假期',
        to: '2027-12-26',
        type: 'NATIONAL_HOLIDAY',
      },
    ]);
  });

  it('在全年日格中通过调控定义覆盖自然周末，并保留闰日', () => {
    const months = nationalCalendarMonths(2028, [
      {
        date: '2028-01-02',
        holidayName: '补班',
        type: 'NATIONAL_MAKEUP_WORKDAY',
      },
    ]);
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ month: 1, offset: 5 });
    expect(months[0]?.cells.slice(0, 3).map((cell) => cell.type)).toEqual([
      'WEEKEND',
      'NATIONAL_MAKEUP_WORKDAY',
      'WEEKDAY',
    ]);
    expect(months[1]?.cells.at(-1)?.date).toBe('2028-02-29');
    expect(nationalCalendarMonths(9999, []).at(-1)?.cells.at(-1)?.date).toBe(
      '9999-12-31',
    );
  });
});

function publicationPreview(
  revision: string,
): NationalCalendarPublicationPreview {
  return {
    calendar: [],
    expiresAt: '',
    previewToken: 'credential',
    revision,
    specialDateCount: 0,
    state: 'DRAFT',
    year: 2028,
  };
}

describe('国家日历直接发布', () => {
  it('一次点击使用同一份草稿预览并确认', async () => {
    const preview = vi.fn().mockResolvedValue(publicationPreview('9'));
    const receipt = {
      publishedAt: '2028-01-01T00:00:00Z',
      revision: '10',
      state: 'PUBLISHED',
      year: 2028,
    };
    const confirm = vi.fn().mockResolvedValue(receipt);
    await expect(
      publishNationalDraft({
        canConfirm: () => true,
        confirm,
        preview,
        revision: '9',
        year: 2028,
      }),
    ).resolves.toEqual({ kind: 'published', receipt });
    expect(preview).toHaveBeenCalledExactlyOnceWith(2028, '9');
    expect(confirm).toHaveBeenCalledExactlyOnceWith(2028, 'credential');
  });

  it('修订、年度或会话变化时不调用确认', async () => {
    const confirm = vi.fn();
    const preview = vi
      .fn()
      .mockResolvedValueOnce(publicationPreview('10'))
      .mockResolvedValueOnce({ ...publicationPreview('9'), year: 2029 })
      .mockResolvedValueOnce(publicationPreview('9'));
    const input = {
      canConfirm: () => true,
      confirm,
      preview,
      revision: '9',
      year: 2028,
    };
    await expect(publishNationalDraft(input)).resolves.toEqual({
      kind: 'stale',
    });
    await expect(publishNationalDraft(input)).resolves.toEqual({
      kind: 'stale',
    });
    await expect(
      publishNationalDraft({ ...input, canConfirm: () => false }),
    ).resolves.toEqual({ kind: 'cancelled' });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('区分确认请求故障和获取预览失败并核对超安全整数的公开修订', async () => {
    const error = failure(500, null);
    const preview = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(publicationPreview('9007199254740993'));
    const confirm = vi.fn().mockRejectedValue(error);
    const input = {
      canConfirm: () => true,
      confirm,
      preview,
      revision: '9007199254740993',
      year: 2028,
    };
    await expect(publishNationalDraft(input)).resolves.toEqual({
      confirming: false,
      error,
      kind: 'failed',
    });
    await expect(publishNationalDraft(input)).resolves.toEqual({
      confirming: true,
      error,
      kind: 'failed',
    });
    expect(publicationResultMustBeChecked(error)).toBe(true);
    expect(publicationResultMustBeChecked(new Error('断网'))).toBe(true);
    expect(
      publicationResultMustBeChecked(
        failure(90_009, { reason: 'PREVIEW_EXPIRED' }),
      ),
    ).toBe(false);
    const laterDraft = {
      canMaintain: true,
      days: [],
      publishedAt: null,
      publishedRevision: '9007199254740994',
      revision: '9007199254740995',
      state: 'DRAFT',
      year: 2028,
    } as const;
    expect(
      isPublishedDraft({ ...laterDraft, days: [] }, '9007199254740993'),
    ).toBe(true);
    expect(
      isPublishedDraft({ ...laterDraft, days: [] }, '9007199254740992'),
    ).toBe(false);
  });
});
