/**
 * `enrollment-utils` 的纯逻辑用例。
 *
 * 这里只测**不依赖 HTTP 客户端、不依赖 Vue** 的规则：分页外壳归一、query 装配、
 * 写命令 payload 组装与本地校验、错误分类、读模型畸形输入回落。
 * ⚠️ 用例标题不得以大写字母开头（`vitest/prefer-lowercase-title`）；
 * 本文件不得 `import '#/...'` 运行时导入（根 `vitest.config.ts` 没有 `#/` 映射）。
 */
import { describe, expect, it } from 'vitest';

import {
  buildAddGuardianContactRequest,
  buildRegisterStudentRequest,
  buildReviseGuardianContactRequest,
  buildReviseStudentRequest,
  buildTransferStudentRequest,
  clampStudentPage,
  describeEnrollmentError,
  effectiveEndDateText,
  guardianSearchQueryString,
  isMembershipOpen,
  isMobilePhone,
  readClazzRosterShell,
  readGuardianContactListShell,
  readGuardianSearchShell,
  readStudentClazzHistoryShell,
  readStudentPageShell,
  readStudentStudyTimelineShell,
  shouldReloadAfterError,
  studentListQueryString,
  studentStudyTimelineQueryString,
} from './enrollment-utils';

/** 造一个统一返回体外壳（`{ code, data, msg }`）的伪造 axios 错误。 */
function envelope(code: number) {
  return { response: { data: { code, data: null, msg: '后端原始文案' } } };
}

describe('学生列表分页外壳归一', () => {
  it('items 非数组回落空数组，total 保持字符串并另给数字', () => {
    const result = readStudentPageShell(
      { items: null, page: 2, size: 20, total: '137', totalPages: 7 },
      {},
    );
    expect(result.items).toEqual([]);
    expect(result.total).toBe('137');
    expect(result.totalNumber).toBe(137);
    expect(result.page).toBe(2);
    expect(result.size).toBe(20);
    expect(result.totalPages).toBe(7);
  });

  it('缺 totalPages 回落 0、缺 asOfDate 回落 null、缺 items 回落空数组', () => {
    const result = readStudentPageShell({ total: 0 }, { page: 1, size: 20 });
    expect(result.totalPages).toBe(0);
    expect(result.totalNumber).toBe(0);
    expect(result.asOfDate).toBeNull();
    expect(result.items).toEqual([]);
  });

  it('外壳完全畸形时不抛错，page/size 回落本次请求值', () => {
    const result = readStudentPageShell(null, { page: 3, size: 50 });
    expect(result.page).toBe(3);
    expect(result.size).toBe(50);
    expect(result.total).toBe('0');
    expect(result.totalPages).toBe(0);
  });

  it('请求值与外壳值都要经过 page/size 夹紧', () => {
    const result = readStudentPageShell(
      { page: 0, size: 999 },
      { page: 1, size: 20 },
    );
    expect(result.page).toBe(1);
    expect(result.size).toBe(200);
  });
});

describe('clampStudentPage', () => {
  it('页码超出总页数时夹回最后一页', () => {
    expect(clampStudentPage(5, 3)).toBe(3);
  });

  it('总页数非法或小于 1 时回到第一页', () => {
    expect(clampStudentPage(5, 0)).toBe(1);
    expect(clampStudentPage(5, Number.NaN)).toBe(1);
  });

  it('页码非正数先归一为第一页', () => {
    expect(clampStudentPage(0, 4)).toBe(1);
    expect(clampStudentPage(-2, 4)).toBe(1);
  });
});

describe('studentListQueryString', () => {
  it('空 keyword 不拼，sort 缺省不下发', () => {
    expect(studentListQueryString({ keyword: '   ', page: 1, size: 20 })).toBe(
      'page=1&size=20',
    );
  });

  it('status=LEFT 与 keyword 能拼出，参数顺序与契约一致', () => {
    expect(
      studentListQueryString({
        keyword: ' zhang ',
        page: 2,
        size: 50,
        status: 'LEFT',
      }),
    ).toBe('keyword=zhang&status=LEFT&page=2&size=50');
  });

  it('按学籍号精确查询时下发 studentId，且不补 status', () => {
    expect(
      studentListQueryString({ page: 1, size: 20, studentId: ' 7401001 ' }),
    ).toBe('studentId=7401001&page=1&size=20');
  });

  it('studentId 为空串时不下发，退化为普通列表查询', () => {
    expect(
      studentListQueryString({ page: 1, size: 20, studentId: '   ' }),
    ).toBe('page=1&size=20');
  });

  it('白名单内的排序项按 field,direction 下发', () => {
    expect(
      studentListQueryString({
        page: 1,
        size: 20,
        sort: [{ direction: 'desc', field: 'name' }],
      }),
    ).toBe('page=1&size=20&sort=name%2Cdesc');
  });

  it('白名单外的排序字段被丢弃，不发非法 sort', () => {
    expect(
      studentListQueryString({
        page: 1,
        size: 20,
        sort: [
          { direction: 'asc', field: 'createdAt' },
          { direction: 'asc', field: 'status' },
        ],
      }),
    ).toBe('page=1&size=20&sort=status%2Casc');
  });

  it('size 越界先夹紧再下发', () => {
    expect(studentListQueryString({ page: -3, size: 500 })).toBe(
      'page=1&size=200',
    );
  });

  it('clazzId 有值时 trim 后下发，空串不下发', () => {
    expect(
      studentListQueryString({
        clazzId: ' 8201001 ',
        page: 1,
        size: 20,
        status: 'ACTIVE',
      }),
    ).toBe('status=ACTIVE&clazzId=8201001&page=1&size=20');
    expect(
      studentListQueryString({
        clazzId: '   ',
        page: 1,
        size: 20,
      }),
    ).toBe('page=1&size=20');
  });
});

describe('buildRegisterStudentRequest', () => {
  const guardians = [{ phone: '13800000001' }];

  it('可选字段 trim 后为空则不携带该字段', () => {
    expect(
      buildRegisterStudentRequest(
        { birthDate: '   ', gender: '  ', guardians, name: ' 张三 ' },
        'cmd-1',
      ),
    ).toEqual({
      commandId: 'cmd-1',
      guardians: [{ phone: '13800000001' }],
      name: '张三',
    });
  });

  it('可选字段有值时 trim 后保留', () => {
    expect(
      buildRegisterStudentRequest(
        {
          birthDate: ' 2020-01-02 ',
          gender: ' 女 ',
          guardians: [
            { name: ' 王女士 ', phone: ' 13800000001 ', relation: ' 妈妈 ' },
          ],
          name: '李四',
        },
        'cmd-2',
      ),
    ).toEqual({
      birthDate: '2020-01-02',
      commandId: 'cmd-2',
      gender: '女',
      guardians: [{ name: '王女士', phone: '13800000001', relation: '妈妈' }],
      name: '李四',
    });
  });

  it('联系人姓名与关系 trim 后为空就不下发这些字段', () => {
    expect(
      buildRegisterStudentRequest(
        {
          guardians: [{ name: '  ', phone: '13800000001', relation: '' }],
          name: '张三',
        },
        'cmd-3',
      ).guardians,
    ).toEqual([{ phone: '13800000001' }]);
  });

  it('一位联系人都不带给不出请求体（后端必回 90001，前端不发这一趟）', () => {
    expect(() =>
      buildRegisterStudentRequest({ guardians: [], name: '张三' }, 'cmd-4'),
    ).toThrow('新生建档必须至少录入一位家长联系人');
  });

  it('超过 5 位联系人在本地就被拦下', () => {
    expect(() =>
      buildRegisterStudentRequest(
        {
          guardians: [1, 2, 3, 4, 5, 6].map((i) => ({
            phone: `1390000900${i}`,
          })),
          name: '张三',
        },
        'cmd-5',
      ),
    ).toThrow('新生建档最多录入 5 位家长联系人');
  });

  it('某一条电话格式非法时整批被拒（不发注定 400 的请求）', () => {
    expect(() =>
      buildRegisterStudentRequest(
        {
          guardians: [{ phone: '13800000001' }, { phone: '01088886666' }],
          name: '张三',
        },
        'cmd-6',
      ),
    ).toThrow('联系电话必须是 11 位手机号');
  });
});

describe('buildReviseStudentRequest', () => {
  it('三项全空且无清空标志时被本地拦下', () => {
    expect(() => buildReviseStudentRequest({}, '更正', 'cmd-1')).toThrow(
      /至少要有一个待改字段/,
    );
  });

  it('clearGender 与非空白 gender 互斥', () => {
    expect(() =>
      buildReviseStudentRequest(
        { clearGender: true, gender: '男' },
        '更正',
        'cmd-1',
      ),
    ).toThrow(/不能同时提交/);
  });

  it('clearBirthDate 与 birthDate 互斥', () => {
    expect(() =>
      buildReviseStudentRequest(
        { birthDate: '2020-01-02', clearBirthDate: true },
        '更正',
        'cmd-1',
      ),
    ).toThrow(/不能同时提交/);
  });

  it('仅清空性别是合法更正', () => {
    expect(
      buildReviseStudentRequest({ clearGender: true }, '更正', 'cmd-2'),
    ).toEqual({ clearGender: true, commandId: 'cmd-2', reason: '更正' });
  });

  it('只改名时只带 name 与必填项', () => {
    expect(
      buildReviseStudentRequest({ name: ' 王五 ' }, '更正姓名', 'cmd-3'),
    ).toEqual({ commandId: 'cmd-3', name: '王五', reason: '更正姓名' });
  });
});

describe('buildTransferStudentRequest', () => {
  it('源班级与目标班级相同时被本地拦下', () => {
    expect(() =>
      buildTransferStudentRequest(
        {
          effectiveFrom: '2026-01-01',
          fromClazzId: '9',
          reason: '转班',
          studentId: '1',
          toClazzId: '9',
        },
        'cmd-1',
      ),
    ).toThrow(/不能相同/);
  });

  it('源与目标不同时装配请求并 trim 文本字段', () => {
    expect(
      buildTransferStudentRequest(
        {
          effectiveFrom: ' 2026-01-01 ',
          fromClazzId: '9',
          reason: ' 名额调整 ',
          studentId: '1',
          toClazzId: '10',
        },
        'cmd-1',
      ),
    ).toEqual({
      commandId: 'cmd-1',
      effectiveFrom: '2026-01-01',
      fromClazzId: '9',
      reason: '名额调整',
      studentId: '1',
      toClazzId: '10',
    });
  });
});

describe('describeEnrollmentError', () => {
  it('50001 归入 notActive', () => {
    expect(describeEnrollmentError(envelope(50_001))).toBe('notActive');
  });

  it('50003 归入 conflict', () => {
    expect(describeEnrollmentError(envelope(50_003))).toBe('conflict');
  });

  it('50004 归入 closed', () => {
    expect(describeEnrollmentError(envelope(50_004))).toBe('closed');
  });

  it('90001 归入 param', () => {
    expect(describeEnrollmentError(envelope(90_001))).toBe('param');
  });

  it('90011 归入 conflict', () => {
    expect(describeEnrollmentError(envelope(90_011))).toBe('conflict');
  });

  it('403 归入 denied', () => {
    expect(describeEnrollmentError(envelope(403))).toBe('denied');
  });

  it('未登记的错误码走 unknown', () => {
    expect(describeEnrollmentError(envelope(12_345))).toBe('unknown');
  });

  it('取不到统一外壳走 unknown', () => {
    expect(describeEnrollmentError(new Error('boom'))).toBe('unknown');
    expect(describeEnrollmentError(undefined)).toBe('unknown');
  });
});

describe('shouldReloadAfterError', () => {
  it('closed / conflict / notFound 之后该重新取数', () => {
    expect(shouldReloadAfterError('closed')).toBe(true);
    expect(shouldReloadAfterError('conflict')).toBe(true);
    expect(shouldReloadAfterError('notFound')).toBe(true);
  });

  it('param / denied / unknown 之后重取无益', () => {
    expect(shouldReloadAfterError('param')).toBe(false);
    expect(shouldReloadAfterError('denied')).toBe(false);
    expect(shouldReloadAfterError('unknown')).toBe(false);
  });
});

describe('读模型外壳畸形回退', () => {
  it('名册外壳非对象时给空视图', () => {
    expect(readClazzRosterShell(null)).toEqual({
      asOfDate: '',
      auxiliaryCount: 0,
      clazzId: '',
      clazzName: '',
      items: [],
      primaryCount: 0,
      resolvedTermId: null,
    });
  });

  it('名册 items 非数组回落空数组、计数缺失回落 0', () => {
    const view = readClazzRosterShell({
      clazzId: '1',
      items: 'oops',
      primaryCount: null,
    });
    expect(view.items).toEqual([]);
    expect(view.primaryCount).toBe(0);
    expect(view.auxiliaryCount).toBe(0);
    expect(view.clazzId).toBe('1');
  });

  it('名册条目缺字段时逐字段回落且不抛错', () => {
    const view = readClazzRosterShell({ items: [{}] });
    expect(view.items).toHaveLength(1);
    expect(view.items[0]).toEqual({
      clazzId: '',
      effectiveEndDate: null,
      effectiveStatus: 'ACTIVE',
      gradeOverride: null,
      membershipId: '',
      membershipType: 'PRIMARY',
      studentId: '',
      studentName: null,
      validFrom: '',
      validTo: null,
    });
  });

  it('名册条目保留后端原值', () => {
    const view = readClazzRosterShell({
      items: [
        {
          effectiveEndDate: '2026-07-31',
          effectiveStatus: 'ENDED',
          membershipId: '100000900002',
          membershipType: 'AUXILIARY',
          studentName: '张三',
          validTo: '2026-07-31',
        },
      ],
    });
    const item = view.items[0];
    expect(item?.membershipId).toBe('100000900002');
    expect(item?.membershipType).toBe('AUXILIARY');
    expect(item?.effectiveStatus).toBe('ENDED');
    expect(item?.studentName).toBe('张三');
  });

  it('历史外壳畸形时给空视图', () => {
    expect(readStudentClazzHistoryShell(undefined)).toEqual({
      asOfDate: '',
      items: [],
      resolvedTermId: null,
      studentId: '',
      studentName: '',
    });
  });

  it('历史 items 非数组回落空数组', () => {
    expect(readStudentClazzHistoryShell({ items: 42 }).items).toEqual([]);
  });

  it('历史条目缺字段时把毕业预警回落为 false', () => {
    const view = readStudentClazzHistoryShell({ items: [{}] });
    expect(view.items[0]?.graduationWarning).toBe(false);
    expect(view.items[0]?.graduationWarningText).toBeNull();
    expect(view.items[0]?.resolvedTermId).toBe('');
  });
});

describe('归属展示纯函数', () => {
  it('effectiveEndDateText 只把空值显示为破折号', () => {
    expect(effectiveEndDateText(null)).toBe('—');
    expect(effectiveEndDateText('2026-07-31')).toBe('2026-07-31');
  });

  it('isMembershipOpen 只在 validTo 为空时成立', () => {
    expect(isMembershipOpen({ validTo: null })).toBe(true);
    expect(isMembershipOpen({ validTo: '2026-07-31' })).toBe(false);
  });
});

describe('家长联系人手机号校验', () => {
  it('只认 11 位 1[3-9] 开头的号码，先 trim', () => {
    expect(isMobilePhone('13800000001')).toBe(true);
    expect(isMobilePhone('19900000000')).toBe(true);
    expect(isMobilePhone(' 13800000001 ')).toBe(true);
  });

  it('固话、+86、分隔符、10/12 位与 12 开头的号段一律拒绝', () => {
    for (const value of [
      '01088886666',
      '+8613800000001',
      '138-0000-0001',
      '138 0000 0001',
      '1380000000',
      '138000000012',
      '12800000001',
      '',
    ]) {
      expect(isMobilePhone(value), value).toBe(false);
    }
  });
});

describe('家长联系人新增请求组装', () => {
  const commandId = 'cmd-1';

  it('电话缺失或格式非法时抛错（后端必回 90001，前端不发这一趟）', () => {
    expect(() => buildAddGuardianContactRequest({}, commandId)).toThrow(
      '联系电话必填',
    );
    expect(() =>
      buildAddGuardianContactRequest({ phone: '01088886666' }, commandId),
    ).toThrow('联系电话必须是 11 位手机号');
  });

  it('姓名与关系 trim 后为空就不下发字段（没填 = 字段缺失）', () => {
    const request = buildAddGuardianContactRequest(
      { name: '  ', phone: ' 13800000001 ', relation: '' },
      commandId,
    );
    expect(request).toEqual({ phone: '13800000001', commandId });
    expect('name' in request).toBe(false);
    expect('relation' in request).toBe(false);
  });

  it('三项都填时原样（trim 后）进请求体', () => {
    expect(
      buildAddGuardianContactRequest(
        { name: ' 王女士 ', phone: '13800000001', relation: ' 妈妈 ' },
        commandId,
      ),
    ).toEqual({
      name: '王女士',
      phone: '13800000001',
      relation: '妈妈',
      commandId,
    });
  });
});

describe('家长联系人更正请求组装', () => {
  const commandId = 'cmd-2';

  it('一个待改字段都没有时抛错（后端必回 90001）', () => {
    expect(() => buildReviseGuardianContactRequest({}, commandId)).toThrow(
      '至少要有一个待改字段',
    );
    expect(() =>
      buildReviseGuardianContactRequest(
        { name: '   ', phone: '', relation: '  ' },
        commandId,
      ),
    ).toThrow('至少要有一个待改字段');
  });

  it('清空姓名与填写姓名不能同时提交', () => {
    expect(() =>
      buildReviseGuardianContactRequest(
        { name: '王女士', clearName: true },
        commandId,
      ),
    ).toThrow('清空姓名与填写姓名不能同时提交');
  });

  it('电话填了就必须合法；不填表示不改电话（没有 clearPhone）', () => {
    expect(() =>
      buildReviseGuardianContactRequest({ phone: '138-0000-0001' }, commandId),
    ).toThrow('联系电话必须是 11 位手机号');
    const request = buildReviseGuardianContactRequest(
      { relation: '外婆' },
      commandId,
    );
    expect(request).toEqual({ relation: '外婆', commandId });
    expect('phone' in request).toBe(false);
  });

  it('clearName / clearRelation 只在为 true 时下发（显式清空）', () => {
    expect(
      buildReviseGuardianContactRequest(
        { clearName: true, clearRelation: false },
        commandId,
      ),
    ).toEqual({ clearName: true, commandId });
  });
});

describe('家长联系人反查 query 装配', () => {
  it('phone 与夹紧后的 page/size 一并下发', () => {
    expect(
      guardianSearchQueryString({ phone: ' 13800000001 ', page: 2, size: 50 }),
    ).toBe('phone=13800000001&page=2&size=50');
  });

  it('page/size 夹紧到 1..200，空 phone 被丢弃（后端按缺失回 90001）', () => {
    expect(guardianSearchQueryString({ phone: '', page: 0, size: 999 })).toBe(
      'phone=&page=1&size=200'.replace('phone=&', ''),
    );
    expect(guardianSearchQueryString({ phone: '', page: 0, size: 999 })).toBe(
      'page=1&size=200',
    );
  });
});

describe('家长联系人读模型回落', () => {
  it('57 的输出：items 非数组回落空数组，null 保持 null 不编造文案', () => {
    expect(readGuardianContactListShell(null)).toEqual({
      studentId: '',
      items: [],
    });
    const view = readGuardianContactListShell({
      studentId: '900080100001',
      items: [
        {
          contactId: '740100001',
          name: null,
          phone: '13800000001',
          relation: null,
        },
      ],
    });
    expect(view.items).toEqual([
      {
        contactId: '740100001',
        name: null,
        phone: '13800000001',
        relation: null,
      },
    ]);
  });

  it('61 的输出：total 保持字符串、asOfDate 回落 null、缺字段回落空串', () => {
    const result = readGuardianSearchShell(
      { items: [{}], total: '3', totalPages: 1, page: 1, size: 20 },
      { page: 1, size: 20 },
    );
    expect(result.total).toBe('3');
    expect(result.totalNumber).toBe(3);
    expect(result.asOfDate).toBeNull();
    expect(result.items[0]).toEqual({
      studentId: '',
      studentName: '',
      studentStatus: 'ACTIVE',
      primaryClazzId: null,
      primaryClazzDisplayName: null,
      contactId: '',
      contactName: null,
      phone: '',
      relation: null,
    });
  });
});

describe('家长联系人错误分类', () => {
  it('50005（不存在或已删除）归 notFound 并触发重新取数', () => {
    const kind = describeEnrollmentError(envelope(50_005));
    expect(kind).toBe('notFound');
    expect(shouldReloadAfterError(kind)).toBe(true);
  });

  it('50001（学生不存在）归 notActive，重取无益', () => {
    expect(describeEnrollmentError(envelope(50_001))).toBe('notActive');
    expect(shouldReloadAfterError('notActive')).toBe(false);
  });

  it('90001（电话重复 / 格式 / 无变化）归 param，不算"数据不是最新"', () => {
    expect(describeEnrollmentError(envelope(90_001))).toBe('param');
  });
});

// ── 端点 62：学生就读轨迹 ────────────────────────────────────────────────────

describe('就读轨迹查询串装配（端点 62）', () => {
  it('空查询返回空串，调用方不会留下裸 `?`', () => {
    expect(studentStudyTimelineQueryString({})).toBe('');
    expect(
      studentStudyTimelineQueryString({
        asOfDate: '',
        from: undefined,
        membershipType: undefined,
        to: null as any,
      }),
    ).toBe('');
  });

  it('参数按 from → to → membershipType → asOfDate 顺序拼装', () => {
    expect(
      studentStudyTimelineQueryString({
        asOfDate: '2026-10-22',
        from: '2021-09-01',
        membershipType: 'AUXILIARY',
        to: '2026-06-30',
      }),
    ).toBe(
      'from=2021-09-01&to=2026-06-30&membershipType=AUXILIARY&asOfDate=2026-10-22',
    );
  });

  it('**没有 termId 参数**：展开轴固定为全部升级型学期（62 与 54 的分野）', () => {
    const search = studentStudyTimelineQueryString({ asOfDate: '2026-10-22' });
    expect(search).not.toContain('termId');
  });
});

describe('就读轨迹响应归一（端点 62）', () => {
  /** 一条真实的轴上行：星光班 P1 的第一学期。 */
  const onAxis = {
    campusId: '100000900001',
    campusName: '中心校区',
    clazzId: '10000090000200001',
    clazzName: '星光班',
    clazzType: 'PROMOTION',
    derivedDisplayName: '一年级·星光班',
    derivedGrade: '一年级',
    derivedGradeLevel: 'P1',
    effectiveStatus: 'ENDED',
    graduationWarning: false,
    graduationWarningText: null,
    gradeOverride: null,
    membershipId: '100000900001',
    membershipType: 'PRIMARY',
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
    validTo: '2027-06-30',
    year: 2021,
  };

  it('根字段：`Long` 保持字符串、`total` 是行数镜像的 Int', () => {
    const view = readStudentStudyTimelineShell({
      asOfDate: '2026-10-22',
      items: [onAxis],
      studentId: '100000900006',
      studentName: '林一鸣',
      studentStatus: 'ACTIVE',
      total: 11,
    });
    expect(view.studentId).toBe('100000900006');
    expect(view.asOfDate).toBe('2026-10-22');
    expect(view.total).toBe(11);
    expect(view.items).toHaveLength(1);
    // 轴上行的学期坐标原样保留
    expect(view.items[0]).toMatchObject({
      derivedGradeLevel: 'P1',
      noTermCoverage: false,
      termId: '10000090000100001',
      year: 2021,
    });
    // `ENDED` 只认得到 ENDED，其余（含缺失）才是 ACTIVE
    expect(view.items[0]?.effectiveStatus).toBe('ENDED');
  });

  it('显式 `null` 与字段缺席都落成 `null`，**不塌成 `0` / `""`**', () => {
    const view = readStudentStudyTimelineShell({
      items: [
        {
          // 轴外行：学期坐标全为显式 null，但班级与段必有值
          clazzId: '10000090000200001',
          clazzName: '星光班',
          membershipId: '100000900002',
          noTermCoverage: true,
          segmentFrom: '2026-07-01',
          segmentTo: '2026-08-31',
          validFrom: '2026-07-01',
          campusId: '100000900001',
          campusName: null,
          clazzType: 'PROMOTION',
          derivedDisplayName: '星光班',
          derivedGrade: null,
          derivedGradeLevel: null,
          effectiveStatus: 'ACTIVE',
          graduationWarning: false,
          graduationWarningText: null,
          gradeOverride: null,
          membershipType: 'PRIMARY',
          ordinalInYear: null,
          sourceCommandId: 'cmd-2',
          termFromDate: null,
          termId: null,
          termName: null,
          termToDate: null,
          validTo: null,
          year: null,
        },
        // 只给必有值字段，其余**全部缺席**（与显式 null 同义）
        {
          clazzId: '2',
          clazzName: '太阳班',
          membershipId: '3',
          segmentFrom: '2026-09-01',
          segmentTo: '2027-01-15',
          validFrom: '2026-09-01',
        },
      ],
      studentId: '100000900006',
    });
    const offAxis = view.items[0];
    expect(offAxis?.noTermCoverage).toBe(true);
    expect(offAxis?.termId).toBeNull();
    expect(offAxis?.year).toBeNull();
    expect(offAxis?.ordinalInYear).toBeNull();
    expect(offAxis?.campusName).toBeNull();
    expect(offAxis?.clazzName).toBe('星光班');
    expect(offAxis?.segmentTo).toBe('2026-08-31');

    const sparse = view.items[1];
    expect(sparse?.year).toBeNull();
    expect(sparse?.ordinalInYear).toBeNull();
    expect(sparse?.termId).toBeNull();
    expect(sparse?.graduationWarning).toBe(false);
    expect(sparse?.noTermCoverage).toBe(false);
    expect(sparse?.validTo).toBeNull();
    expect(sparse?.campusId).toBe('');
  });

  it('`year` / `ordinalInYear` 是 Int：数字字符串也收成数字，垃圾值落 `null`', () => {
    const view = readStudentStudyTimelineShell({
      items: [
        { ...onAxis, ordinalInYear: '2', year: '2022' },
        { ...onAxis, membershipId: 'x', ordinalInYear: 'n/a', year: null },
      ],
    });
    expect(view.items[0]).toMatchObject({ ordinalInYear: 2, year: 2022 });
    expect(view.items[1]).toMatchObject({ ordinalInYear: null, year: null });
  });

  it('枚举位只认封闭值：`LEFT` / `AUXILIARY` / `ENDED` 之外一律回落', () => {
    const view = readStudentStudyTimelineShell({
      items: [{ ...onAxis, effectiveStatus: 'WEIRD', membershipType: 'WEIRD' }],
      studentStatus: 'LEFT',
    });
    expect(view.studentStatus).toBe('LEFT');
    expect(view.items[0]?.membershipType).toBe('PRIMARY');
    expect(view.items[0]?.effectiveStatus).toBe('ACTIVE');
  });

  it('畸形响应整体回落：`items` 非数组 ⇒ `[]`，`total` 非法 ⇒ `0`', () => {
    expect(readStudentStudyTimelineShell(null).items).toEqual([]);
    expect(
      readStudentStudyTimelineShell({ items: 42, total: '-3' }),
    ).toMatchObject({
      asOfDate: '',
      studentId: '',
      studentStatus: 'ACTIVE',
      total: 0,
    });
  });
});
