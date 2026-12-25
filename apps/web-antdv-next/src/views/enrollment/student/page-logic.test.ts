import type {
  StudentClazzHistoryItem,
  StudentView,
} from '#/api/enrollment-utils';

import { describe, expect, it } from 'vitest';

import enPage from '../../../locales/langs/en-US/page.json';
import zhPage from '../../../locales/langs/zh-CN/page.json';
import {
  buildRevisePayload,
  closeValidToFloor,
  defaultMembershipType,
  duplicateLeftHintText,
  GRADE_OVERRIDE_MAX_LENGTH,
  groupStudyTimeline,
  leaveDateFloor,
  membershipActions,
  membershipSummary,
  primaryClazzCell,
  profileMemberships,
  reviseFormFrom,
  sortHistory,
  STUDENT_KEYWORD_MAX_LENGTH,
  STUDENT_NAME_MAX_LENGTH,
  studentListQuery,
  studyTimelineDisplayName,
  studyTimelineGradeText,
  studyTimelineRowKey,
  studyTimelineTermRange,
  studyTimelineWarningText,
  todayIso,
  transferEffectiveFromFloor,
  validateRegisterForm,
  validateRegisterGuardianContacts,
  validateStudentProfile,
} from './page-logic';

const TODAY = '2026-10-11';

/** 一条合法的家长联系人（增量二起建档必带 ≥1 条，故其余建档用例都要带上它）。 */
const GUARDIAN = { name: '王女士', phone: '13800000001', relation: '妈妈' };
const GUARDIANS = [GUARDIAN];

describe('建档表单的本地校验', () => {
  it('姓名 trim 后为空被拦下，纯空格也一样', () => {
    expect(
      validateRegisterForm({ guardians: GUARDIANS, name: '   ' }, TODAY),
    ).toEqual(['name.required']);
  });

  it('姓名超过 50 字被拦下', () => {
    expect(
      validateRegisterForm(
        { guardians: GUARDIANS, name: '甲'.repeat(51) },
        TODAY,
      ),
    ).toEqual(['name.tooLong']);
  });

  it('出生日期晚于业务今天被拦下，等于今天合法', () => {
    expect(
      validateRegisterForm(
        { birthDate: '2026-10-12', guardians: GUARDIANS, name: '甲' },
        TODAY,
      ),
    ).toEqual(['birthDate.future']);
    expect(
      validateRegisterForm(
        { birthDate: TODAY, guardians: GUARDIANS, name: '甲' },
        TODAY,
      ),
    ).toEqual([]);
  });

  it('未填出生日期与未填性别都不算错误（性别空串合法）', () => {
    expect(
      validateRegisterForm(
        { gender: '  ', guardians: GUARDIANS, name: '甲' },
        TODAY,
      ),
    ).toEqual([]);
  });

  it('三类问题一起返回，页面一次性展示', () => {
    expect(
      validateRegisterForm(
        {
          birthDate: '2027-01-01',
          gender: 'x'.repeat(33),
          guardians: GUARDIANS,
          name: '',
        },
        TODAY,
      ),
    ).toEqual(['name.required', 'gender.tooLong', 'birthDate.future']);
  });

  it('学生问题在前、联系人问题在后（页面只提示第一条）', () => {
    expect(
      validateRegisterForm({ guardians: [{ phone: '' }], name: '甲' }, TODAY),
    ).toEqual(['guardian.phoneRequired']);
  });
});

describe('建档家长联系人的本地校验', () => {
  it('一条都没有（空数组 / undefined）被拦下', () => {
    expect(validateRegisterGuardianContacts([])).toEqual([
      'guardians.required',
    ]);
    expect(validateRegisterGuardianContacts(undefined)).toEqual([
      'guardians.required',
    ]);
  });

  it('电话缺失或全是空白 ⇒ 必填，而不是格式错', () => {
    expect(validateRegisterGuardianContacts([{ phone: '' }])).toEqual([
      'guardian.phoneRequired',
    ]);
    expect(validateRegisterGuardianContacts([{ phone: '   ' }])).toEqual([
      'guardian.phoneRequired',
    ]);
  });

  it('非 11 位手机号一律格式错（固话 / +86 / 带空格都不做归一化）', () => {
    for (const phone of [
      '1380000000',
      '138000000012',
      '12800000001',
      '01088886666',
      '+8613800000001',
      '138 0000 0001',
      '138-0000-0001',
    ]) {
      expect(validateRegisterGuardianContacts([{ phone }])).toEqual([
        'guardian.phoneInvalid',
      ]);
    }
  });

  it('请求内电话重复被拦下，trim 后相同也算重复', () => {
    expect(
      validateRegisterGuardianContacts([
        { phone: '13800000001' },
        { phone: '13800000001' },
      ]),
    ).toEqual(['guardian.phoneDuplicate']);
    expect(
      validateRegisterGuardianContacts([
        { phone: ' 13800000001 ' },
        { phone: '13800000001' },
      ]),
    ).toEqual(['guardian.phoneDuplicate']);
  });

  it('恰好 5 条通过，6 条被拦下', () => {
    const five = [1, 2, 3, 4, 5].map((i) => ({ phone: `1390000900${i}` }));
    expect(validateRegisterGuardianContacts(five)).toEqual([]);
    expect(
      validateRegisterGuardianContacts([...five, { phone: '13900009006' }]),
    ).toEqual(['guardians.tooMany']);
  });

  it('姓名超过 50 字、关系超过 16 字被拦下（空姓名 / 空关系合法）', () => {
    expect(
      validateRegisterGuardianContacts([
        { name: '王'.repeat(51), phone: '13800000001' },
      ]),
    ).toEqual(['guardian.nameTooLong']);
    expect(
      validateRegisterGuardianContacts([
        { phone: '13800000001', relation: '妈'.repeat(17) },
      ]),
    ).toEqual(['guardian.relationTooLong']);
  });

  it('合法清单（姓名与关系留空、号码带首尾空白）没有 issue', () => {
    expect(
      validateRegisterGuardianContacts([
        { phone: ' 13800000001 ' },
        { name: '李', phone: '13900000002', relation: '外婆' },
      ]),
    ).toEqual([]);
  });
});

describe('学生档案字段的本地校验（不含联系人，供详情页更正复用）', () => {
  it('只判姓名 / 性别 / 出生日期，不看联系人', () => {
    // 详情页的「更正档案」（EC7）不接受联系人 ⇒ 传进来的表单本来就没有 guardians，
    // 这里必须不冒 guardians.required，否则更正会被建档的规则误拦。
    expect(
      validateStudentProfile(
        { birthDate: undefined, gender: undefined, name: '甲'.repeat(51) },
        TODAY,
      ),
    ).toEqual(['name.tooLong']);
    expect(
      validateStudentProfile(
        { birthDate: TODAY, gender: '男', name: '甲' },
        TODAY,
      ),
    ).toEqual([]);
  });
});

describe('学生列表查询参数', () => {
  it('关键字 trim 后为空则不带该参数', () => {
    expect(studentListQuery({ keyword: '   ' })).toEqual({});
    expect(studentListQuery({ keyword: ' 张三 ' })).toEqual({
      keyword: '张三',
    });
  });

  it('选择 ALL 与空状态都不带 status，只有两态才带', () => {
    // ⚠️ 不带 status ≠ "全部"：列表检索下服务端的缺省就是 ACTIVE（StudentListFilter.of），
    // "状态不限"只在传了 studentId 的精确查询里成立。所以列表页**不得**提供「全部」选项，
    // 这条用例钉的是"误传 ALL 会被消化成不带参数"，不是"ALL 能查到离校学生"。
    expect(studentListQuery({ status: 'ALL' })).toEqual({});
    expect(studentListQuery({ status: 'LEFT' })).toEqual({ status: 'LEFT' });
  });

  it('分页参数按原样带上，未给则不带', () => {
    expect(studentListQuery({ page: 2, size: 50 })).toEqual({
      page: 2,
      size: 50,
    });
  });

  it('clazzId 仅在 trim 后非空时带上', () => {
    expect(studentListQuery({ clazzId: null })).toEqual({});
    expect(studentListQuery({ clazzId: '   ' })).toEqual({});
    expect(studentListQuery({ clazzId: ' 8201001 ' })).toEqual({
      clazzId: '8201001',
    });
  });
});

describe('学生列表行的主班列', () => {
  it('服务端派生名缺失时不给兜底文案（RM7 明确不得任取一条）', () => {
    expect(
      primaryClazzCell({
        birthDate: null,
        gender: null,
        name: '张三',
        primaryClazzDisplayName: null,
        primaryClazzId: null,
        status: 'ACTIVE',
        studentId: '900080100001',
      }),
    ).toEqual({});
  });

  it('有 id 才允许跳转，有展示名才显示文本', () => {
    expect(
      primaryClazzCell({
        birthDate: null,
        gender: null,
        name: '张三',
        primaryClazzDisplayName: '大班·太阳班',
        primaryClazzId: '9000501',
        status: 'ACTIVE',
        studentId: '900080100001',
      }),
    ).toEqual({ clazzId: '9000501', text: '大班·太阳班' });
  });
});

describe('同名同生日的已离校提示', () => {
  it('没有提示时返回 undefined，本身不构成拒绝', () => {
    expect(duplicateLeftHintText(null)).toBeUndefined();
  });

  it('带出生日期与不带出生日期各有一种文案', () => {
    expect(
      duplicateLeftHintText({
        birthDate: '2020-05-01',
        name: '李四',
        studentId: '900080100002',
      }),
    ).toBe('李四（2020-05-01）');
    expect(
      duplicateLeftHintText({
        birthDate: null,
        name: '李四',
        studentId: '900080100002',
      }),
    ).toBe('李四（未填出生日期）');
  });
});

describe('档案更正表单', () => {
  const current = { birthDate: '2020-05-01', gender: '男', name: '王五' };

  it('初始值把 null 归一成空串（表单里 null 与空串同义）', () => {
    expect(
      reviseFormFrom({ birthDate: null, gender: null, name: '王五' }),
    ).toEqual({ birthDate: '', gender: '', name: '王五' });
  });

  it('只发确实变化的字段，原值不回传', () => {
    expect(
      buildRevisePayload(current, { ...current, name: '王五五' }, '改名'),
    ).toEqual({ name: '王五五', reason: '改名' });
  });

  it('清空性别走 clearGender，而不是发空串', () => {
    expect(
      buildRevisePayload(current, { ...current, gender: '' }, '资料更正'),
    ).toEqual({ clearGender: true, reason: '资料更正' });
  });

  it('原值本来就是空、表单也留空 ⇒ 无事可做', () => {
    const empty = { birthDate: null, gender: null, name: '王五' };
    expect(
      buildRevisePayload(
        empty,
        { birthDate: '', gender: '', name: '王五' },
        'x',
      ),
    ).toBeNull();
  });

  it('理由为空 ⇒ 本地拦下（后端 reason 必填）', () => {
    expect(
      buildRevisePayload(current, { ...current, name: '王五五' }, '   '),
    ).toBeNull();
  });

  it('姓名被清空不构成一次更正（姓名不能置空）', () => {
    expect(
      buildRevisePayload(current, { ...current, name: '   ' }, '改名'),
    ).toBeNull();
  });

  it('三项一起改时一次性带上', () => {
    expect(
      buildRevisePayload(
        current,
        { birthDate: '2021-01-01', gender: '女', name: '王五六' },
        '整档更正',
      ),
    ).toEqual({
      birthDate: '2021-01-01',
      gender: '女',
      name: '王五六',
      reason: '整档更正',
    });
  });
});

describe('归属行能做什么', () => {
  it('开放关系可调班可移出', () => {
    expect(membershipActions({ validTo: null })).toEqual({
      canRemove: true,
      canTransfer: true,
    });
  });

  it('已闭合是终态：两个按钮都禁用（后端一律 400+50004）', () => {
    expect(membershipActions({ validTo: '2026-09-30' })).toEqual({
      canRemove: false,
      canTransfer: false,
    });
  });

  it('调班下界是源生效日的次日：选当天会让后端把源段写成负区间', () => {
    // 后端先放行 effectiveFrom == 源 validFrom（不倒签），再写 validTo = effectiveFrom − 1，
    // 于是 closeForTransfer 要求 validTo >= validFrom 必然失败（400 + 90001）。
    expect(
      transferEffectiveFromFloor({
        fallbackToday: TODAY,
        sourceValidFrom: '2026-09-01',
      }),
    ).toBe('2026-09-02');
    expect(transferEffectiveFromFloor({ fallbackToday: TODAY })).toBe(TODAY);
  });

  it('调班下界跨月跨年跨闰日都不漂', () => {
    expect(
      transferEffectiveFromFloor({
        fallbackToday: TODAY,
        sourceValidFrom: '2026-12-31',
      }),
    ).toBe('2027-01-01');
    expect(
      transferEffectiveFromFloor({
        fallbackToday: TODAY,
        sourceValidFrom: '2028-02-28',
      }),
    ).toBe('2028-02-29');
    expect(
      transferEffectiveFromFloor({
        fallbackToday: TODAY,
        sourceValidFrom: '2026-01-31',
      }),
    ).toBe('2026-02-01');
  });

  it('调班下界不回今天：后端允许倒签，抬到今天会挡住合法补录', () => {
    // 源生效日在过去，下界仍是源生效日次日，而不是今天
    expect(
      transferEffectiveFromFloor({
        fallbackToday: TODAY,
        sourceValidFrom: '2026-09-30',
      }),
    ).toBe('2026-10-01');
  });

  it('移出的结束日下界是该关系生效日（等号合法，不 +1）', () => {
    expect(
      closeValidToFloor({
        fallbackToday: TODAY,
        sourceValidFrom: '2026-11-20',
      }),
    ).toBe('2026-11-20');
    expect(closeValidToFloor({ fallbackToday: TODAY })).toBe(TODAY);
  });

  it('离校日下界取最晚的那条开放关系生效日', () => {
    // 后端 EC6：leftDate 早于任一条开放关系的 validFrom ⇒ 整个命令被拒
    expect(
      leaveDateFloor({
        fallbackToday: TODAY,
        openValidFroms: ['2026-09-01', '2026-11-01', '2026-10-08'],
      }),
    ).toBe('2026-11-01');
    expect(leaveDateFloor({ fallbackToday: TODAY, openValidFroms: [] })).toBe(
      TODAY,
    );
    expect(
      leaveDateFloor({
        fallbackToday: TODAY,
        openValidFroms: ['', null, undefined],
      }),
    ).toBe(TODAY);
  });

  it('长度上限与后端列宽对齐（超了是 400，不截断）', () => {
    expect(STUDENT_NAME_MAX_LENGTH).toBe(50);
    expect(STUDENT_KEYWORD_MAX_LENGTH).toBe(STUDENT_NAME_MAX_LENGTH);
    expect(GRADE_OVERRIDE_MAX_LENGTH).toBe(32);
  });
});

describe('学生班级历史的派生展示', () => {
  const base = {
    campusId: '9000501',
    clazzId: '9000501',
    clazzName: '太阳班',
    clazzType: 'NON_PROMOTION',
    derivedDisplayName: '太阳班',
    derivedGrade: '大班',
    effectiveStatus: 'ACTIVE' as const,
    graduationWarning: false,
    graduationWarningText: null,
    gradeOverride: null,
    membershipId: '900080100009',
    membershipType: 'PRIMARY' as const,
    resolvedTermId: '9000000100',
    sourceCommandId: 'c1',
    studentId: '900080100001',
    validFrom: '2026-09-01',
    validTo: null,
  };

  it('历史按 validFrom 升序，同日按归属 id 破平手', () => {
    const sorted = sortHistory([
      { ...base, membershipId: '900080100010', validFrom: '2026-10-01' },
      { ...base, membershipId: '9000801000b2', validFrom: '2026-09-01' },
      { ...base, membershipId: '90008010000a', validFrom: '2026-09-01' },
    ]);
    expect(sorted.map((item) => item.membershipId)).toEqual([
      '90008010000a',
      '9000801000b2',
      '900080100010',
    ]);
  });

  it('汇总只数开放关系，主班与辅助班分开计数', () => {
    expect(
      membershipSummary([
        { ...base, membershipType: 'PRIMARY', validFrom: '2026-09-01' },
        {
          ...base,
          membershipId: '900080100010',
          membershipType: 'AUXILIARY',
          validFrom: '2026-09-01',
        },
        {
          ...base,
          membershipId: '900080100011',
          validFrom: '2025-09-01',
          validTo: '2026-06-30',
        },
      ]),
    ).toEqual({ auxiliaryCount: 1, openCount: 2, primaryCount: 1 });
  });

  it('已有开放主班 ⇒ 新入班默认辅助班（避免撞 50003）', () => {
    expect(
      defaultMembershipType([{ membershipType: 'PRIMARY', validTo: null }]),
    ).toBe('AUXILIARY');
    expect(
      defaultMembershipType([
        { membershipType: 'PRIMARY', validTo: '2026-06-30' },
      ]),
    ).toBe('PRIMARY');
  });

  it('todayIso 补零到 YYYY-MM-DD（本地时区）', () => {
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

// ── 端点 62：就读轨迹分组与展示口径 ─────────────────────────────────────────

/** 一条轴上行（星光班 2021 学年第一学期）。 */
function timelineRow(overrides: Record<string, unknown> = {}) {
  return {
    campusId: '100000900001',
    campusName: '中心校区',
    clazzId: '10000090000200001',
    clazzName: '星光班',
    clazzType: 'PROMOTION',
    derivedDisplayName: '一年级·星光班',
    derivedGrade: '一年级',
    derivedGradeLevel: 'P1',
    effectiveStatus: 'ACTIVE' as const,
    graduationWarning: false,
    graduationWarningText: null,
    gradeOverride: null,
    membershipId: '100000900001',
    membershipType: 'PRIMARY' as const,
    noTermCoverage: false,
    ordinalInYear: 1,
    segmentFrom: '2021-09-01',
    segmentTo: '2022-01-15',
    sourceCommandId: 'cmd-1',
    termFromDate: '2021-09-01',
    termId: '10000090000100001',
    termName: '2021-2022学年第一学期',
    termToDate: '2022-01-15',
    validFrom: '2021-09-01',
    validTo: null,
    year: 2021,
    ...overrides,
  };
}

describe('就读轨迹按学年分组', () => {
  it('一条跨两学年两学期的归属 ⇒ 四个学期桶、两个学年桶', () => {
    const board = groupStudyTimeline([
      timelineRow(),
      timelineRow({
        ordinalInYear: 2,
        segmentFrom: '2022-02-15',
        segmentTo: '2022-07-05',
        termId: '10000090000100002',
        termName: '2021-2022学年第二学期',
        termToDate: '2022-07-05',
      }),
      timelineRow({
        derivedGrade: '二年级',
        derivedGradeLevel: 'P2',
        ordinalInYear: 1,
        termFromDate: '2022-09-01',
        termId: '10000090000100003',
        termName: '2022-2023学年第一学期',
        termToDate: '2023-01-15',
        year: 2022,
      }),
    ]);
    expect(board.yearGroups.map((group) => group.year)).toEqual([2021, 2022]);
    expect(board.yearGroups[0]?.terms.map((term) => term.termId)).toEqual([
      '10000090000100001',
      '10000090000100002',
    ]);
    expect(board.onAxisRowCount).toBe(3);
    expect(board.axisOffRowCount).toBe(0);
  });

  it('同一学期两行 = 并行两个班：并列留在同一个学期桶，不合并也不重排', () => {
    const board = groupStudyTimeline([
      timelineRow({ clazzId: 'a', clazzName: '星光班', membershipId: 'm1' }),
      timelineRow({
        clazzId: 'b',
        clazzName: '月亮班',
        membershipId: 'm2',
        membershipType: 'AUXILIARY',
      }),
    ]);
    const term = board.yearGroups[0]?.terms[0];
    expect(term?.items.map((item) => item.clazzName)).toEqual([
      '星光班',
      '月亮班',
    ]);
  });

  it('前端不得重排：桶内顺序就是报文顺序（后端排好的 year → ordinalInYear → termId）', () => {
    const items = [
      timelineRow({ termId: 't2', year: 2022 }),
      timelineRow({ termId: 't1', year: 2021 }),
    ];
    const board = groupStudyTimeline(items);
    // 报文把 2022 排在前面（畸形），分组只做分桶、不纠正服务端顺序
    expect(board.yearGroups.map((group) => group.year)).toEqual([2022, 2021]);
  });

  it('noTermCoverage 行落到"学期轴外"分区，不丢弃、不进学年桶', () => {
    const offAxis = timelineRow({
      campusName: null,
      derivedDisplayName: '星光班',
      derivedGrade: null,
      derivedGradeLevel: null,
      noTermCoverage: true,
      ordinalInYear: null,
      segmentFrom: '2026-07-01',
      segmentTo: '2026-08-31',
      termFromDate: null,
      termId: null,
      termName: null,
      termToDate: null,
      year: null,
    });
    const board = groupStudyTimeline([timelineRow(), offAxis]);
    expect(board.yearGroups).toHaveLength(1);
    expect(board.onAxisRowCount).toBe(1);
    expect(board.axisOffRowCount).toBe(1);
    expect(board.offAxis[0]?.clazzName).toBe('星光班');
    expect(board.offAxis[0]?.segmentFrom).toBe('2026-07-01');
  });

  it('轴外行缺学期坐标但没打标记 ⇒ 仍归到轴外分区（不静默丢行）', () => {
    const board = groupStudyTimeline([
      timelineRow({ termId: null, year: null }),
      timelineRow({ termId: 't1', year: null }),
      timelineRow({ termId: null, year: 2021 }),
    ]);
    expect(board.onAxisRowCount).toBe(0);
    expect(board.offAxis).toHaveLength(3);
    expect(board.yearGroups).toEqual([]);
  });

  it('空报文 ⇒ 两个分区都空，不凭空造学年', () => {
    expect(groupStudyTimeline([])).toEqual({
      axisOffRowCount: 0,
      offAxis: [],
      onAxisRowCount: 0,
      yearGroups: [],
    });
  });
});

describe('就读轨迹的展示回落（显示层，不参与提交）', () => {
  it('graduationWarning 为假时不产文案（页面据此不渲染标识）', () => {
    expect(
      studyTimelineWarningText(
        { graduationWarning: false, graduationWarningText: '多余的后端文案' },
        '本地兜底',
      ),
    ).toBe('');
  });

  it('graduationWarning 为真：后端文案优先，缺失或空串才用兜底', () => {
    expect(
      studyTimelineWarningText(
        { graduationWarning: true, graduationWarningText: '越出 P6' },
        '本地兜底',
      ),
    ).toBe('越出 P6');
    expect(
      studyTimelineWarningText(
        { graduationWarning: true, graduationWarningText: null },
        '本地兜底',
      ),
    ).toBe('本地兜底');
    expect(
      studyTimelineWarningText(
        { graduationWarning: true, graduationWarningText: '   ' },
        '本地兜底',
      ),
    ).toBe('本地兜底');
  });

  it('年级文本只来自后端派生：derivedGrade 优先，回退 code，两者皆空 ⇒ 空串', () => {
    expect(
      studyTimelineGradeText({
        derivedGrade: '三年级',
        derivedGradeLevel: 'P3',
      }),
    ).toBe('三年级');
    expect(
      studyTimelineGradeText({ derivedGrade: null, derivedGradeLevel: 'P3' }),
    ).toBe('P3');
    // 越界分支：两个年级字段都是 null ⇒ 空串，**不是 "—"、不是 "0"**
    expect(
      studyTimelineGradeText({ derivedGrade: null, derivedGradeLevel: null }),
    ).toBe('');
  });

  it('主标题用 derivedDisplayName，越界回退班名（后端已回退，前端只兜畸形空值）', () => {
    expect(
      studyTimelineDisplayName({
        clazzName: '星光班',
        derivedDisplayName: '三年级·星光班',
      }),
    ).toBe('三年级·星光班');
    expect(
      studyTimelineDisplayName({ clazzName: '星光班', derivedDisplayName: '' }),
    ).toBe('星光班');
    expect(
      studyTimelineDisplayName({ clazzName: '', derivedDisplayName: '' }),
    ).toBe('—');
  });

  it('行 key 把 `Long` 当字符串拼，轴外行走哨兵段', () => {
    expect(
      studyTimelineRowKey(
        timelineRow({
          membershipId: '100000900001',
          termId: '10000090000100001',
        }),
      ),
    ).toBe('100000900001:10000090000100001:2021-09-01');
    expect(studyTimelineRowKey(timelineRow({ termId: null }))).toBe(
      '100000900001:off-axis:2021-09-01',
    );
  });

  it('学期区间文本：两侧都缺 ⇒ 空串（轴外分区不渲染区间，也不编日期）', () => {
    expect(
      studyTimelineTermRange({
        termFromDate: '2021-09-01',
        termToDate: '2022-01-15',
      }),
    ).toBe('2021-09-01 ~ 2022-01-15');
    expect(
      studyTimelineTermRange({ termFromDate: null, termToDate: null }),
    ).toBe('');
    expect(
      studyTimelineTermRange({ termFromDate: null, termToDate: '2022-01-15' }),
    ).toBe('— ~ 2022-01-15');
  });
});

// ── 就读轨迹的文案：两语言键必须齐全 ────────────────────────────────────────

/**
 * 按完整键（`page.enrollment.timeline.xxx`）取 i18n 节点（缺失即 undefined）。
 *
 * ⚠️ 第一段是文件名（`page.json` 被挂在 `page` 命名空间下），要丢掉。
 */
function localeNode(lang: 'en-US' | 'zh-CN', key: string): unknown {
  let node: unknown = lang === 'zh-CN' ? zhPage : enPage;
  for (const part of key.split('.').slice(1)) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

describe('就读轨迹文案的两语言一致性', () => {
  // 组件里用到的每一个键（含列头）都要在中英两份里存在且非空
  const KEYS = [
    'page.enrollment.timeline.title',
    'page.enrollment.timeline.loadFailed',
    'page.enrollment.timeline.empty',
    'page.enrollment.timeline.notFound',
    'page.enrollment.timeline.asOfDate',
    'page.enrollment.timeline.totalRows',
    'page.enrollment.timeline.yearGroup',
    'page.enrollment.timeline.yearUnknown',
    'page.enrollment.timeline.offAxis',
    'page.enrollment.timeline.offAxisHint',
    'page.enrollment.timeline.graduationWarningTag',
    'page.enrollment.timeline.graduationWarningFallback',
    'page.enrollment.timeline.gradeNotDerived',
    'page.enrollment.timeline.typeAll',
    'page.enrollment.timeline.columns.term',
    'page.enrollment.timeline.columns.display',
    'page.enrollment.timeline.columns.membershipType',
    'page.enrollment.timeline.columns.segment',
    'page.enrollment.timeline.columns.validity',
    'page.enrollment.timeline.columns.effectiveStatus',
    // 复用既有文案：缺一个就是渲染出裸键名
    'page.enrollment.common.refresh',
    'page.enrollment.common.typePrimary',
    'page.enrollment.common.typeAuxiliary',
    'page.enrollment.common.effectiveActive',
    'page.enrollment.common.effectiveEnded',
    'page.enrollment.common.openEnded',
    'page.enrollment.access.detailDenied',
    'page.enrollment.access.retry',
  ];

  for (const key of KEYS) {
    it(`${key} 在中英文里都是非空字符串`, () => {
      for (const lang of ['en-US', 'zh-CN'] as const) {
        const value = localeNode(lang, key);
        expect(typeof value, `${lang} ${key}`).toBe('string');
        expect((value as string).trim(), `${lang} ${key}`).not.toBe('');
      }
    });
  }

  it('轴外与越界两条分支的文案互不相同（不能都写成"加载失败"）', () => {
    const zh = zhPage as unknown as Record<string, any>;
    const timeline = zh.enrollment.timeline;
    const texts = new Set([
      timeline.gradeNotDerived,
      timeline.graduationWarningTag,
      timeline.offAxis,
    ]);
    expect(texts.size).toBe(3);
  });
});

describe('当前主辅班与收费校区', () => {
  const student: StudentView = {
    birthDate: null,
    gender: null,
    name: '林禾',
    primaryClazzDisplayName: '主班',
    primaryClazzId: '10',
    status: 'ACTIVE',
    studentId: '1',
  };
  const primary = {
    clazzId: '10',
    campusId: '20',
    effectiveStatus: 'ACTIVE',
    membershipType: 'PRIMARY',
  } as StudentClazzHistoryItem;
  const auxiliary = {
    ...primary,
    clazzId: '11',
    campusId: '21',
    membershipType: 'AUXILIARY',
  } as StudentClazzHistoryItem;
  it('只从一致的唯一有效主班推导收费校区，辅助班不影响', () => {
    expect(
      profileMemberships(student, [primary, auxiliary], true),
    ).toMatchObject({
      campusId: '20',
      primary: [primary],
      auxiliary: [auxiliary],
    });
  });
  it('拒绝历史未就绪、两端不一致、多主班、结束关系及已离校', () => {
    expect(
      profileMemberships(student, [primary], false).campusId,
    ).toBeUndefined();
    expect(profileMemberships(student, [auxiliary], true).inconsistent).toBe(
      true,
    );
    expect(
      profileMemberships(
        student,
        [primary, { ...primary, clazzId: '12' }],
        true,
      ).campusId,
    ).toBeUndefined();
    expect(
      profileMemberships(
        student,
        [{ ...primary, effectiveStatus: 'ENDED' }],
        true,
      ).campusId,
    ).toBeUndefined();
    expect(
      profileMemberships({ ...student, status: 'LEFT' }, [primary], true)
        .campusId,
    ).toBeUndefined();
  });
});
