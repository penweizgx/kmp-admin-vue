import { describe, expect, it } from 'vitest';

import { buildClazzReviseRequest } from '../../../api/clazz-utils';
import {
  buildClazzListQuery,
  canCloseByState,
  canReopenByState,
  capacityValid,
  CLAZZ_REVISE_FROZEN_FIELDS,
  clazzReviseConflicts,
  endTermBeforeStart,
  endTermCandidates,
  formatEffectiveRange,
  gateClazzAction,
  gradeFilterHint,
  gradeFilterMode,
  groupTermsForPicker,
  hasClazzReviseConflict,
  reopenEntryVisible,
  startTermCandidates,
  validateClazzCreateForm,
} from './page-logic';

const emptyFilters = {
  clazzType: '' as const,
  gradeLevel: '',
  keyword: '',
  status: '' as const,
  timeStatus: '' as const,
};

describe('班级列表查询组装', () => {
  it('空筛选不下发空串，只带分页与默认值', () => {
    const query = buildClazzListQuery(emptyFilters);
    expect(query).toEqual({ page: 1, size: 20 });
    expect(Object.keys(query)).not.toContain('campusId');
    expect(Object.keys(query)).not.toContain('keyword');
    expect(Object.keys(query)).not.toContain('gradeLevel');
  });

  it('在读学期与年级同时下发（按学期下的派生年级匹配的前提）', () => {
    const query = buildClazzListQuery(
      {
        ...emptyFilters,
        campusId: '100000900002',
        gradeLevel: 'K3',
        termId: '893487313542189056',
      },
      { page: 2, size: 50 },
    );
    expect(query.termId).toBe('893487313542189056');
    expect(query.gradeLevel).toBe('K3');
    expect(query.campusId).toBe('100000900002');
    expect(query.page).toBe(2);
    expect(query.size).toBe(50);
  });

  it('持久状态与时间态是两个维度，各带各的', () => {
    const query = buildClazzListQuery({
      ...emptyFilters,
      status: 'ACTIVE',
      timeStatus: 'PLANNED',
    });
    expect(query.status).toBe('ACTIVE');
    expect(query.timeStatus).toBe('PLANNED');
  });

  it('排序只在班级白名单内生效，白名单外字段被丢弃', () => {
    const allowed = buildClazzListQuery(emptyFilters, {
      sort: { direction: 'desc', field: 'name' },
    });
    expect(allowed.sort).toEqual([{ direction: 'desc', field: 'name' }]);

    // 派生字段不在白名单（跨学期口径有歧义）⇒ 丢弃，不发必被 90001 的请求
    const dropped = buildClazzListQuery(emptyFilters, {
      sort: { direction: 'desc', field: 'currentGradeName' },
    });
    expect(dropped.sort).toBeUndefined();
  });

  it('分页参数被夹紧到 1..200', () => {
    expect(
      buildClazzListQuery(emptyFilters, { page: 0, size: 9999 }),
    ).toMatchObject({ page: 1, size: 200 });
  });
});

describe('年级筛选与在读学期的耦合', () => {
  it('选了年级却没选在读学期时给出需先选学期的提示', () => {
    expect(gradeFilterHint({ gradeLevel: 'K3', termId: null })).toBe(
      'need-term',
    );
    expect(
      gradeFilterHint({ gradeLevel: 'K3', termId: '893487313542189056' }),
    ).toBe('term-selected');
  });

  it('没填年级时只提示未选学期，不误报为冲突', () => {
    expect(gradeFilterHint({ gradeLevel: '', termId: null })).toBe('no-term');
  });

  it('年级控件形态随校区学段变化，未选校区时不猜学段', () => {
    expect(gradeFilterMode('KINDERGARTEN')).toBe('select');
    expect(gradeFilterMode('PRIMARY')).toBe('select');
    expect(gradeFilterMode('TRAINING')).toBe('text');
    expect(gradeFilterMode(null)).toBe('text');
  });
});

describe('学期下拉分组与候选过滤', () => {
  const terms = [
    {
      fromDate: '2027-09-01',
      name: '2027 学年第一学期',
      ordinalInYear: 1,
      termId: 't2027',
      termType: 'PROMOTION',
      year: 2027,
    },
    {
      fromDate: '2026-09-01',
      name: '2026 学年第一学期',
      ordinalInYear: 1,
      termId: 't2026a',
      termType: 'PROMOTION',
      year: 2026,
    },
    {
      fromDate: '2027-02-01',
      name: '2026 学年第二学期',
      ordinalInYear: 2,
      termId: 't2026b',
      termType: 'PROMOTION',
      year: 2026,
    },
    {
      fromDate: '2027-01-20',
      name: '寒假集训',
      ordinalInYear: null,
      termId: 'tfree',
      termType: 'FREE',
      year: null,
    },
  ];

  it('升级型按学年升序分组、组内按序号升序，自由型单列最后一组', () => {
    const groups = groupTermsForPicker(terms);
    expect(groups.map((group) => group.year)).toEqual([2026, 2027, null]);
    expect(groups[0]?.terms.map((term) => term.termId)).toEqual([
      't2026a',
      't2026b',
    ]);
    expect(groups.at(-1)?.terms[0]?.termId).toBe('tfree');
  });

  it('升级制的起始学期只列升级型，非升级制可引用全部（含自由型）', () => {
    // 本函数只负责过滤，展示顺序由 groupTermsForPicker 决定 ⇒ 顺序无关断言
    expect(
      startTermCandidates(terms, 'PROMOTION')
        .map((term) => term.termId)
        .toSorted(),
    ).toEqual(['t2026a', 't2026b', 't2027']);
    expect(
      startTermCandidates(terms, 'PROMOTION').some(
        (term) => term.termType === 'FREE',
      ),
    ).toBe(false);
    expect(startTermCandidates(terms, 'NON_PROMOTION')).toHaveLength(4);
    expect(startTermCandidates(terms, null)).toHaveLength(4);
  });

  it('结束学期候选含自由型，且只在已加载集合内比较先后', () => {
    expect(endTermCandidates(terms)).toHaveLength(4);
    expect(endTermBeforeStart(terms, 't2027', 't2026a')).toBe(true);
    expect(endTermBeforeStart(terms, 't2026a', 't2027')).toBe(false);
    // 学期不在已加载集合里就放弃判断，交后端 90001 兜底
    expect(endTermBeforeStart(terms, 't2026a', 'unknown')).toBe(false);
  });
});

describe('建班表单本地拦截', () => {
  const base = {
    campusId: '100000900002',
    campusStage: 'KINDERGARTEN',
    capacity: null,
    clazzType: 'PROMOTION' as const,
    endTermId: null,
    gradeLevel: '',
    name: '太阳班',
    startGradeLevel: 'K2',
    startTermId: 't2026a',
    startTermType: 'PROMOTION',
  };

  it('合规的升级制草稿没有拦截项', () => {
    expect(validateClazzCreateForm(base)).toBeNull();
  });

  it('校区与其学段是建班前提', () => {
    expect(
      validateClazzCreateForm({ ...base, campusId: null })?.messageKey,
    ).toBe('campusRequired');
    expect(
      validateClazzCreateForm({ ...base, campusStage: null })?.messageKey,
    ).toBe('campusStageMissing');
  });

  it('培训机构校区不得建升级制班级', () => {
    expect(
      validateClazzCreateForm({
        ...base,
        campusStage: 'TRAINING',
        clazzType: 'PROMOTION',
      }),
    ).toEqual({ field: 'clazzType', messageKey: 'trainingNoPromotion' });
  });

  it('升级制名称命中本校区年级词时先拦，拦不住的交后端 90001', () => {
    expect(validateClazzCreateForm({ ...base, name: '中班·太阳班' })).toEqual({
      field: 'name',
      messageKey: 'nameHasGradeWord',
    });
    // 小学学段的词表不含幼儿园年级词
    expect(
      validateClazzCreateForm({
        ...base,
        campusStage: 'PRIMARY',
        name: '中班·太阳班',
        startGradeLevel: 'P1',
      }),
    ).toBeNull();
  });

  it('升级制必须有落在年级域内的起始年级', () => {
    expect(
      validateClazzCreateForm({ ...base, startGradeLevel: null })?.messageKey,
    ).toBe('startGradeRequired');
    expect(
      validateClazzCreateForm({ ...base, startGradeLevel: 'P1' })?.messageKey,
    ).toBe('startGradeNotInStage');
  });

  it('升级制的起始学期必须是升级型学期', () => {
    expect(validateClazzCreateForm({ ...base, startTermType: 'FREE' })).toEqual(
      { field: 'startTermId', messageKey: 'startTermMustBePromotion' },
    );
  });

  it('非升级制的自由文本年级可空但有长度上限', () => {
    expect(
      validateClazzCreateForm({
        ...base,
        clazzType: 'NON_PROMOTION',
        campusStage: 'TRAINING',
        gradeLevel: '',
        startGradeLevel: null,
      }),
    ).toBeNull();
    expect(
      validateClazzCreateForm({
        ...base,
        clazzType: 'NON_PROMOTION',
        campusStage: 'TRAINING',
        gradeLevel: '年'.repeat(33),
        startGradeLevel: null,
      })?.messageKey,
    ).toBe('gradeLevelTooLong');
  });

  it('容量必须落在 1..999，未设置可空', () => {
    expect(capacityValid(1)).toBe(true);
    expect(capacityValid(999)).toBe(true);
    expect(capacityValid(0)).toBe(false);
    expect(capacityValid(1000)).toBe(false);
    expect(validateClazzCreateForm({ ...base, capacity: 0 })).toEqual({
      field: 'capacity',
      messageKey: 'capacityInvalid',
    });
    expect(validateClazzCreateForm({ ...base, capacity: null })).toBeNull();
  });

  it('班级名称去空格后不得为空且不超过 64 字符', () => {
    expect(validateClazzCreateForm({ ...base, name: '   ' })?.messageKey).toBe(
      'nameRequired',
    );
    expect(
      validateClazzCreateForm({ ...base, name: '班'.repeat(65) })?.messageKey,
    ).toBe('nameTooLong');
  });
});

describe('修订班级的清空标志与不可改字段', () => {
  it('勾了清空又填了同名字段时报告冲突，页面据此阻断提交', () => {
    const conflicts = clazzReviseConflicts({
      clearEndTermId: true,
      endTermId: 't2026b',
    });
    expect(conflicts.endTermId).toBe(true);
    expect(hasClazzReviseConflict(conflicts)).toBe(true);
  });

  it('只勾清空不带值时不报冲突，且由本体字段缺席表达清空', () => {
    const conflicts = clazzReviseConflicts({ clearEndTermId: true });
    expect(hasClazzReviseConflict(conflicts)).toBe(false);
    const request = buildClazzReviseRequest({
      clearEndTermId: true,
      commandId: 'c1',
      reason: '回到长期班',
    });
    expect(request.clearEndTermId).toBe(true);
    expect(Object.keys(request)).not.toContain('endTermId');
  });

  it('四个建设期事实字段不进修订 payload', () => {
    const request = buildClazzReviseRequest({
      commandId: 'c2',
      name: '太阳班（新名）',
      reason: '改名',
    });
    for (const field of CLAZZ_REVISE_FROZEN_FIELDS) {
      expect(Object.keys(request)).not.toContain(field);
    }
    // 班级没有任何日期字段：修订里出现 fromDate / toDate 会被后端 90001 拒
    expect(Object.keys(request)).not.toContain('fromDate');
    expect(Object.keys(request)).not.toContain('toDate');
  });
});

describe('在读期与按钮禁用口径', () => {
  it('结束学期为空时在读期显示未定，不用哨兵日期填充', () => {
    const range = formatEffectiveRange('2026-09-01', null, '未定');
    expect(range.from).toBe('2026-09-01');
    expect(range.to).toBe('未定');
    expect(range.openEnded).toBe(true);
    expect(JSON.stringify(range)).not.toContain('1970-01-01');
    expect(JSON.stringify(range)).not.toContain('9999-01-01');
  });

  it('两端都缺失时都是未定，且不补任何默认日期', () => {
    const range = formatEffectiveRange(null, undefined, '未定');
    expect(range).toMatchObject({ from: '未定', fromUnset: true, to: '未定' });
  });

  it('无权限时按钮可见但禁用，提示走权限原因', () => {
    expect(gateClazzAction(false)).toEqual({
      disabled: true,
      reason: 'no-permission',
    });
    // failOpen 下 granted 为 true ⇒ 不因权限禁用
    expect(gateClazzAction(true)).toEqual({ disabled: false, reason: null });
  });

  it('权限够但状态不允许时同样禁用，但原因换成状态', () => {
    expect(gateClazzAction(true, false)).toEqual({
      disabled: true,
      reason: 'state',
    });
    expect(gateClazzAction(false, false)?.reason).toBe('no-permission');
  });

  it('结班与重开的状态口径互斥，重开入口在 ACTIVE 时不显示', () => {
    expect(canCloseByState('ACTIVE')).toBe(true);
    expect(canCloseByState('CLOSED')).toBe(false);
    expect(canReopenByState('CLOSED')).toBe(true);
    expect(canReopenByState('ACTIVE')).toBe(false);
    expect(reopenEntryVisible('CLOSED')).toBe(true);
    expect(reopenEntryVisible('ACTIVE')).toBe(false);
  });
});
