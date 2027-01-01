import { describe, expect, it } from 'vitest';

import {
  ACADEMIC_TERM_SORT_FIELDS,
  buildClazzCreateRequest,
  buildClazzReviseRequest,
  buildPageResult,
  buildQuery,
  buildTermCreateRequest,
  buildTermReviseRequest,
  CLAZZ_SORT_FIELDS,
  collectYearCandidates,
  enumLabel,
  formatInstant,
  formatInstantDate,
  groupTermsByYear,
  isCalendarDate,
  normalizeCalendarDate,
  normalizePageQuery,
  normalizeSort,
  preserveId,
  preserveVersion,
  promotionClazzComplete,
  promotionYearRangeValid,
  termReviseNeedsConfirm,
} from './clazz-utils';
import {
  findGradeLevel,
  findGradeWordsInName,
  gradeLevelOptions,
  parseSchoolStage,
  stageAllowsPromotion,
  stageHasGradeDomain,
} from './constants/school-stage';

describe('学段与年级域常量', () => {
  it('学段解析宽容大小写与空白，未知值不猜', () => {
    expect(parseSchoolStage('kindergarten')).toBe('KINDERGARTEN');
    expect(parseSchoolStage(' PRIMARY ')).toBe('PRIMARY');
    expect(parseSchoolStage('COLLEGE')).toBeNull();
    expect(parseSchoolStage(null)).toBeNull();
    expect(parseSchoolStage(undefined)).toBeNull();
  });

  it('年级域按学段本地渲染，TRAINING 没有年级域', () => {
    expect(gradeLevelOptions('KINDERGARTEN')).toEqual([
      { label: '托班', value: 'K1' },
      { label: '小班', value: 'K2' },
      { label: '中班', value: 'K3' },
      { label: '大班', value: 'K4' },
    ]);
    expect(gradeLevelOptions('SENIOR')).toEqual([
      { label: '高一', value: 'S4' },
      { label: '高二', value: 'S5' },
      { label: '高三', value: 'S6' },
    ]);
    expect(gradeLevelOptions('TRAINING')).toEqual([]);
    expect(gradeLevelOptions(null)).toEqual([]);
  });

  it('高中序号与中学六年制对齐（4~6），不跨学段取年级', () => {
    expect(findGradeLevel('SENIOR', 'S4')?.ordinal).toBe(4);
    expect(findGradeLevel('PRIMARY', 'P1')?.ordinal).toBe(1);
    // 年级存在但不属于该学段
    expect(findGradeLevel('PRIMARY', 'K2')).toBeNull();
    expect(findGradeLevel('KINDERGARTEN', 'p1')).toBeNull();
    expect(findGradeLevel('KINDERGARTEN', ' k2 ')?.displayName).toBe('小班');
  });

  it('培训机构校区不得建升级制班级', () => {
    expect(stageHasGradeDomain('TRAINING')).toBe(false);
    expect(stageAllowsPromotion('TRAINING')).toBe(false);
    expect(stageAllowsPromotion('JUNIOR')).toBe(true);
    expect(stageAllowsPromotion(null)).toBe(false);
  });

  it('升级制班级名不得含本校区年级词', () => {
    expect(findGradeWordsInName('KINDERGARTEN', '中班·太阳班')).toEqual([
      '中班',
    ]);
    expect(findGradeWordsInName('KINDERGARTEN', '太阳班')).toEqual([]);
    expect(findGradeWordsInName('TRAINING', '中班')).toEqual([]);
  });
});

describe('学期与班级契约的值透传与兜底', () => {
  it('id 与 version 原样透传，不转 number', () => {
    expect(preserveId('10000010000200001')).toBe('10000010000200001');
    expect(preserveId('0001')).toBe('0001');
    expect(preserveId(null)).toBeNull();
    expect(preserveId(undefined)).toBeUndefined();
    expect(preserveVersion('9')).toBe('9');
    expect(preserveVersion('009')).toBe('009');
    expect(preserveVersion(null)).toBeNull();
  });

  it('枚举未命中时兜底输出原值或占位符', () => {
    const labels = { ACTIVE: '进行中', PLANNED: '未开始' };
    expect(enumLabel('ACTIVE', labels)).toBe('进行中');
    expect(enumLabel('WEIRD', labels)).toBe('WEIRD');
    expect(enumLabel(undefined, labels)).toBe('-');
    expect(enumLabel('', labels, '暂无')).toBe('暂无');
  });
});

describe('分页与排序白名单', () => {
  it('page 从 1 开始，size 缺省 20 并夹紧到 1..200', () => {
    expect(normalizePageQuery({}, ACADEMIC_TERM_SORT_FIELDS)).toEqual({
      page: 1,
      size: 20,
      sort: [],
    });
    expect(
      normalizePageQuery({ page: 0, size: 0 }, ACADEMIC_TERM_SORT_FIELDS),
    ).toEqual({
      page: 1,
      size: 1,
      sort: [],
    });
    expect(
      normalizePageQuery({ page: 2, size: 201 }, ACADEMIC_TERM_SORT_FIELDS),
    ).toEqual({
      page: 2,
      size: 200,
      sort: [],
    });
  });

  it('学期与班级两套白名单互不串味', () => {
    expect([...ACADEMIC_TERM_SORT_FIELDS].toSorted()).toEqual([
      'fromDate',
      'id',
      'ordinalInYear',
      'schemeVersion',
      'termType',
      'toDate',
      'year',
    ]);
    expect([...CLAZZ_SORT_FIELDS].toSorted()).toEqual([
      'campusId',
      'clazzType',
      'closedDate',
      'id',
      'name',
      'startTermId',
      'status',
    ]);
    expect(normalizeSort(['closedDate,desc'], CLAZZ_SORT_FIELDS)).toEqual([
      { direction: 'desc', field: 'closedDate' },
    ]);

    // 派生字段不在班级白名单内（跨学期口径歧义）
    expect(
      normalizeSort(['displayName,asc', 'timeStatus,desc'], CLAZZ_SORT_FIELDS),
    ).toEqual([]);
    // ordinalInYear 只在学期白名单内
    expect(normalizeSort(['ordinalInYear'], CLAZZ_SORT_FIELDS)).toEqual([]);
    expect(normalizeSort(['ordinalInYear'], ACADEMIC_TERM_SORT_FIELDS)).toEqual(
      [{ direction: 'asc', field: 'ordinalInYear' }],
    );
    // campusId 只在班级白名单内
    expect(normalizeSort(['campusId'], ACADEMIC_TERM_SORT_FIELDS)).toEqual([]);
    expect(normalizeSort(['campusId,desc'], CLAZZ_SORT_FIELDS)).toEqual([
      { direction: 'desc', field: 'campusId' },
    ]);
  });

  it('sort 方向规范化，非法方向与非白名单字段被丢弃', () => {
    expect(
      normalizeSort(
        ['name,DESC', 'id', 'ignored,asc', 'name,bad'],
        CLAZZ_SORT_FIELDS,
      ),
    ).toEqual([
      { direction: 'desc', field: 'name' },
      { direction: 'asc', field: 'id' },
    ]);
  });

  it('多值 sort 展开为重复 query 参数', () => {
    const query = buildQuery({
      page: 2,
      size: 20,
      sort: ['year,desc', 'fromDate,asc'],
    });
    const params = new URLSearchParams(query);
    expect(params.getAll('sort')).toEqual(['year,desc', 'fromDate,asc']);
    expect(params.get('page')).toBe('2');
    expect(params.get('size')).toBe('20');
  });

  it('分页结果的 total 始终是 string', () => {
    expect(buildPageResult({ items: [], page: 1, size: 20, total: 1 })).toEqual(
      {
        items: [],
        page: 1,
        size: 20,
        total: '1',
        totalPages: 1,
      },
    );
    expect(
      buildPageResult({ items: [], page: 3, size: 20, total: '0' }),
    ).toMatchObject({ total: '0', totalPages: 0 });
  });

  it('query 跳过空值但保留 0 与 false', () => {
    const params = new URLSearchParams(
      buildQuery({
        campusId: '',
        asOfDate: undefined,
        ordinalInYear: 0,
        keyword: null,
        timeStatus: 'ACTIVE',
      }),
    );
    expect(params.get('ordinalInYear')).toBe('0');
    expect(params.get('timeStatus')).toBe('ACTIVE');
    expect(params.has('campusId')).toBe(false);
    expect(params.has('keyword')).toBe(false);
    expect(params.has('asOfDate')).toBe(false);
  });
});

describe('日期归一', () => {
  it('日历日校验并原样保留', () => {
    expect(isCalendarDate('2026-09-01')).toBe(true);
    expect(isCalendarDate('2026-9-1')).toBe(false);
    expect(normalizeCalendarDate('2026-09-01')).toBe('2026-09-01');
    expect(normalizeCalendarDate('2026-9-1')).toBeNull();
  });

  it('instant 使用独立格式化逻辑', () => {
    expect(formatInstantDate('2026-09-01T00:00:00Z')).toBe('2026-09-01');
    expect(formatInstant('2026-09-01T08:05:09Z')).toBe('2026-09-01 08:05:09');
    expect(formatInstant('invalid')).toBe('-');
  });
});

describe('学期表单 payload 组装', () => {
  it('自由型不提交 year，升级型缺 year 时也不提交（由后端推定）', () => {
    const free = buildTermCreateRequest({
      campusId: '100000900002',
      commandId: 'c-1',
      fromDate: '2027-01-20',
      name: '寒假集训',
      schemeVersion: 1,
      termType: 'FREE',
      toDate: '2027-02-05',
      year: 2027,
    });
    expect('year' in free).toBe(false);
    expect('ordinalInYear' in free).toBe(false);

    const promotion = buildTermCreateRequest({
      campusId: null,
      commandId: 'c-2',
      fromDate: '2026-09-01',
      name: '2026 学年第一学期',
      schemeVersion: 1,
      termType: 'PROMOTION',
      toDate: '2027-01-29',
      year: 2026,
    });
    expect(promotion.year).toBe(2026);
    expect(promotion.campusId).toBeNull();
  });

  it('未选学期类型或未填方案版本时直接抛错', () => {
    expect(() =>
      buildTermCreateRequest({
        campusId: null,
        commandId: 'c-3',
        fromDate: '2026-09-01',
        name: 'x',
        schemeVersion: 1,
        termType: null,
        toDate: '2027-01-29',
        year: 2026,
      }),
    ).toThrow('termType');
  });

  it('修订只提交变化的字段，且 ordinalInYear 永不进请求体', () => {
    const current = {
      fromDate: '2026-09-01',
      name: '2026 学年第一学期',
      toDate: '2027-01-29',
      year: 2026,
    };
    const unchanged = buildTermReviseRequest(current, {
      commandId: 'c-4',
      reason: '无改动',
    });
    expect(unchanged.hasChange).toBe(false);
    expect(unchanged.request).toEqual({ commandId: 'c-4', reason: '无改动' });

    const renamed = buildTermReviseRequest(current, {
      commandId: 'c-5',
      name: '2026 学年第一学期（调整）',
      reason: '改名',
    });
    expect(renamed.changed).toEqual({
      boundary: false,
      name: true,
      year: false,
    });
    expect(renamed.request).toEqual({
      commandId: 'c-5',
      name: '2026 学年第一学期（调整）',
      reason: '改名',
    });
    expect('ordinalInYear' in renamed.request).toBe(false);
  });

  it('确认后重发才带 confirmReinterpretHistory', () => {
    const current = {
      fromDate: '2026-09-01',
      name: '2026 学年第一学期',
      toDate: '2027-01-29',
      year: 2026,
    };
    const draft = {
      commandId: 'c-6',
      fromDate: '2026-09-02',
      reason: '开学顺延',
      year: 2027,
    };
    const first = buildTermReviseRequest(current, draft);
    expect(first.changed).toEqual({ boundary: true, name: false, year: true });
    expect('confirmReinterpretHistory' in first.request).toBe(false);

    const confirmed = buildTermReviseRequest(current, {
      ...draft,
      confirmReinterpretHistory: true,
    });
    expect(confirmed.request.confirmReinterpretHistory).toBe(true);
  });

  it('确认框只在被引用且改动学年/边界时触发', () => {
    expect(termReviseNeedsConfirm(true, { boundary: true, year: false })).toBe(
      true,
    );
    expect(termReviseNeedsConfirm(true, { boundary: false, year: true })).toBe(
      true,
    );
    // 被引用但只改名：不弹框
    expect(termReviseNeedsConfirm(true, { boundary: false, year: false })).toBe(
      false,
    );
    // 未被引用：改什么都不弹框
    expect(termReviseNeedsConfirm(false, { boundary: true, year: true })).toBe(
      false,
    );
  });

  it('升级型年份硬校验只接受 year 或 year+1', () => {
    expect(promotionYearRangeValid(2026, '2026-09-01', '2027-01-29')).toBe(
      true,
    );
    expect(promotionYearRangeValid(2026, '2027-02-01', '2027-07-31')).toBe(
      true,
    );
    expect(promotionYearRangeValid(2026, '2026-09-01', '2028-01-29')).toBe(
      false,
    );
    expect(promotionYearRangeValid(null, '2026-09-01', '2027-01-29')).toBe(
      false,
    );
  });
});

describe('学期列表分组与学年候选', () => {
  const terms = [
    { fromDate: '2027-09-01', name: 'a', year: 2027 },
    { fromDate: '2027-02-01', name: 'b', year: 2026 },
    { fromDate: '2026-09-01', name: 'c', year: 2026, yearWarning: true },
    { fromDate: '2027-01-20', name: 'd', year: null },
  ];

  it('按 year 降序分组，自由型独立成最后一组，组内按 fromDate 升序', () => {
    const groups = groupTermsByYear(terms);
    expect(groups.map((group) => group.year)).toEqual([2027, 2026, null]);
    expect(groups[1]?.items.map((item) => item.name)).toEqual(['c', 'b']);
    expect(groups[1]?.warning).toBe(true);
    expect(groups[0]?.warning).toBe(false);
  });

  it('学年候选来自可用集合的 year 倒序去重并并入推定值', () => {
    expect(collectYearCandidates(terms, 2028)).toEqual([2028, 2027, 2026]);
    expect(collectYearCandidates([{ year: null }], null)).toEqual([]);
    expect(collectYearCandidates([{ year: 2026 }], undefined)).toEqual([2026]);
  });
});

describe('班级表单 payload 组装', () => {
  it('建班不产生任何日期字段', () => {
    const request = buildClazzCreateRequest({
      campusId: '100000900002',
      clazzType: 'PROMOTION',
      commandId: 'c-10',
      name: '太阳班',
      startGradeLevel: 'K2',
      startTermId: '893486425394122752',
    });
    expect(request).toEqual({
      campusId: '100000900002',
      clazzType: 'PROMOTION',
      commandId: 'c-10',
      name: '太阳班',
      startGradeLevel: 'K2',
      startTermId: '893486425394122752',
    });
    expect('fromDate' in request).toBe(false);
    expect('toDate' in request).toBe(false);
  });

  it('非升级制提交自由文本年级，不提交起始年级', () => {
    const request = buildClazzCreateRequest({
      campusId: '100000900003',
      clazzType: 'NON_PROMOTION',
      commandId: 'c-11',
      gradeLevel: '成人班',
      name: '少儿美术班',
      startTermId: '893486425394122752',
    });
    expect(request.gradeLevel).toBe('成人班');
    expect('startGradeLevel' in request).toBe(false);
  });

  it('升级制必须有起始年级与起始学期', () => {
    expect(
      promotionClazzComplete({
        clazzType: 'PROMOTION',
        startGradeLevel: 'K2',
        startTermId: 't-1',
      }),
    ).toBe(true);
    expect(
      promotionClazzComplete({ clazzType: 'PROMOTION', startTermId: 't-1' }),
    ).toBe(false);
    expect(promotionClazzComplete({ clazzType: 'NON_PROMOTION' })).toBe(true);
  });

  it('修订班级只装配传入字段，清空用显式标志', () => {
    const request = buildClazzReviseRequest({
      clearCapacity: true,
      commandId: 'c-12',
      name: '太阳班（新名）',
      reason: '扩容与改名',
    });
    expect(request).toEqual({
      clearCapacity: true,
      commandId: 'c-12',
      name: '太阳班（新名）',
      reason: '扩容与改名',
    });
    expect('endTermId' in request).toBe(false);
    expect('gradeLevel' in request).toBe(false);
  });

  it('清空标志与同名字段互斥', () => {
    expect(() =>
      buildClazzReviseRequest({
        capacity: 25,
        clearCapacity: true,
        commandId: 'c-13',
        reason: '冲突',
      }),
    ).toThrow('clearCapacity 与 capacity 不能同时传入');
    expect(() =>
      buildClazzReviseRequest({
        clearEndTermId: true,
        commandId: 'c-14',
        endTermId: 't-9',
        reason: '冲突',
      }),
    ).toThrow('clearEndTermId 与 endTermId 不能同时传入');
    expect(() =>
      buildClazzReviseRequest({
        clearGradeLevel: true,
        commandId: 'c-15',
        gradeLevel: '成人班',
        reason: '冲突',
      }),
    ).toThrow('clearGradeLevel 与 gradeLevel 不能同时传入');
  });

  it('修订班级不会装配建设期事实字段', () => {
    const request = buildClazzReviseRequest({
      commandId: 'c-16',
      reason: '改名',
    });
    for (const field of [
      'campusId',
      'clazzType',
      'startGradeLevel',
      'startTermId',
      'fromDate',
      'toDate',
      'ordinalInYear',
    ]) {
      expect(field in request).toBe(false);
    }
  });
});
