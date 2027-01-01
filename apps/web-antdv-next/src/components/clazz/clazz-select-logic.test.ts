import type { ClazzView } from '#/api/clazz';

import { describe, expect, it } from 'vitest';

import {
  buildClazzSelectOptions,
  closedYearMonthKey,
  compareClazzIdDesc,
  filterClazzOption,
  formatClazzOptionLabel,
  groupClosedClazzesByMonth,
} from './clazz-select-logic';

function makeClazz(overrides: Partial<ClazzView> = {}): ClazzView {
  return {
    campusId: '100000100002',
    campusName: '城北幼儿园',
    campusStage: 'KINDERGARTEN',
    capacity: 25,
    clazzId: '10000010000200001',
    clazzType: 'PROMOTION',
    closedDate: null,
    currentGradeLevel: 'K3',
    currentGradeName: '中班',
    displayName: '中班·太阳班',
    endTermId: null,
    endTermName: null,
    gradeLevel: null,
    graduationWarning: false,
    graduationWarningText: null,
    name: '太阳班',
    resolvedTermId: '1',
    resolvedTermName: '2026 秋季学期',
    startGradeLevel: 'K2',
    startTermId: '1',
    startTermName: '2025 秋季学期',
    status: 'ACTIVE',
    timeStatus: 'ACTIVE',
    version: '1',
    ...overrides,
  };
}

const labels = {
  activeGroup: '当前活跃班级',
  closedGroupMonth: (year: string, month: string) =>
    `已结班 · ${year}年${month}月`,
  closedGroupUnknown: '已结班 · 更早',
  closedTag: '已结班',
};

describe('clazz select logic', () => {
  it('extracts year-month key from calendar date and ignores invalid values', () => {
    expect(closedYearMonthKey('2026-07-15')).toBe('2026-07');
    expect(closedYearMonthKey(null)).toBeNull();
    expect(closedYearMonthKey('')).toBeNull();
    expect(closedYearMonthKey('2026/07/15')).toBeNull();
  });

  it('compares 17-digit clazz ids in descending order without precision loss', () => {
    expect(compareClazzIdDesc('90071992547409931', '90071992547409930')).toBe(
      -1,
    );
    expect(compareClazzIdDesc('90071992547409930', '90071992547409931')).toBe(
      1,
    );
    expect(compareClazzIdDesc('90071992547409930', '90071992547409930')).toBe(
      0,
    );
  });

  it('groups closed clazzes by year-month descending with null group last and same-day id desc', () => {
    const c1 = makeClazz({
      clazzId: '10000010000200001',
      closedDate: '2025-07-10',
      status: 'CLOSED',
    });
    const c2 = makeClazz({
      clazzId: '10000010000200002',
      closedDate: '2026-07-15',
      status: 'CLOSED',
    });
    const c3 = makeClazz({
      clazzId: '10000010000200003',
      closedDate: '2026-07-15',
      status: 'CLOSED',
    });
    const c4 = makeClazz({
      clazzId: '10000010000200004',
      closedDate: '2026-01-20',
      status: 'CLOSED',
    });
    const c5 = makeClazz({
      clazzId: '10000010000200005',
      closedDate: null,
      status: 'CLOSED',
    });

    const groups = groupClosedClazzesByMonth([c1, c5, c2, c4, c3]);
    expect(groups.map((g) => g.key)).toEqual([
      '2026-07',
      '2026-01',
      '2025-07',
      null,
    ]);
    expect(groups[0]?.items.map((i) => i.clazzId)).toEqual([
      '10000010000200003',
      '10000010000200002',
    ]);
  });

  it('returns flat active options when closed list is hidden and appends fallback clazz', () => {
    const active = makeClazz({
      clazzId: '10',
      displayName: '小班·月亮班',
    });
    const closedFallback = makeClazz({
      clazzId: '99',
      closedDate: '2026-07-01',
      displayName: '大班·毕业班',
      status: 'CLOSED',
    });

    const options = buildClazzSelectOptions({
      activeClazzes: [active],
      closedClazzes: [],
      fallbackClazz: closedFallback,
      labels,
      showCampus: true,
      showClosed: false,
    });

    expect(options).toEqual([
      { label: '城北幼儿园 · 小班·月亮班', value: '10' },
      { label: '城北幼儿园 · 大班·毕业班（已结班 · 2026-07-01）', value: '99' },
    ]);
  });

  it('builds grouped options with active first and closed months descending', () => {
    const active = makeClazz({ clazzId: '10', displayName: '小班·月亮班' });
    const july = makeClazz({
      clazzId: '20',
      closedDate: '2026-07-10',
      displayName: '大班·星星班',
      status: 'CLOSED',
    });
    const unknown = makeClazz({
      clazzId: '30',
      closedDate: null,
      displayName: '旧班',
      status: 'CLOSED',
    });

    const groups = buildClazzSelectOptions({
      activeClazzes: [active],
      closedClazzes: [unknown, july],
      labels,
      showCampus: false,
      showClosed: true,
    });

    expect(groups).toEqual([
      {
        label: '当前活跃班级',
        options: [{ label: '小班·月亮班', value: '10' }],
      },
      {
        label: '已结班 · 2026年07月',
        options: [{ label: '大班·星星班（已结班 · 2026-07-10）', value: '20' }],
      },
      {
        label: '已结班 · 更早',
        options: [{ label: '旧班（已结班）', value: '30' }],
      },
    ]);
  });

  it('respects excludeClazzId and allowedClazzIds filters', () => {
    const a = makeClazz({ clazzId: '1', displayName: '一班' });
    const b = makeClazz({ clazzId: '2', displayName: '二班' });
    const c = makeClazz({ clazzId: '3', displayName: '三班' });

    const options = buildClazzSelectOptions({
      activeClazzes: [a, b, c],
      allowedClazzIds: ['1', '2'],
      closedClazzes: [],
      excludeClazzId: '1',
      labels,
      showCampus: false,
      showClosed: false,
    });

    expect(options).toEqual([{ label: '二班', value: '2' }]);
  });

  it('formats option label and filters leaf options case-insensitively', () => {
    const clazz = makeClazz({
      campusName: '总园',
      closedDate: '2026-06-30',
      displayName: 'Summer A',
      status: 'CLOSED',
    });
    expect(
      formatClazzOptionLabel(clazz, { closedTag: '已结班', showCampus: true }),
    ).toBe('总园 · Summer A（已结班 · 2026-06-30）');

    expect(filterClazzOption('summer', { label: 'Summer A', value: '1' })).toBe(
      true,
    );
    expect(filterClazzOption('summer', { label: 'group', options: [] })).toBe(
      false,
    );
  });
});
