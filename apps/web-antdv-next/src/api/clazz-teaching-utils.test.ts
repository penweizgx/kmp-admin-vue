import type {
  ClazzTeachingView,
  TeacherSearchState,
} from './clazz-teaching-utils';
import type { EmployeePageResult, EmployeeView } from './employee-utils';

import { describe, expect, it } from 'vitest';

import {
  classifyClazzTeachingError,
  countClazzTeachingsByType,
  createTeacherSearchState,
  findClazzTeaching,
  formatTeacherOptionLabel,
  mergeTeacherSearchPage,
  readClazzTeachingList,
  resolveClazzTeachingBlockState,
  teacherSearchQuery,
} from './clazz-teaching-utils';

/**
 * F4-A 读侧与教师选择器的纯逻辑用例。
 *
 * **全部用桩数据，不依赖活的后端**——本批后端端点尚未部署到演示环境，
 * 用例若依赖真机就永远是红的。这里钉的是四条结论：
 * ① 顺序原样透传（前端不重排）；② `200 + []` 与失败**不是**同一件事；
 * ③ 多个班主任逐条计数（不静默丢人）；④ 选择器**远程搜索 + 显式翻页**（不拉全量）。
 */

function row(overrides: Partial<ClazzTeachingView> = {}): ClazzTeachingView {
  return {
    derivedRoleCode: 'teacher',
    employeeId: '100000100007',
    employeeName: '李四',
    fromDate: '2026-09-01',
    type: 'TEACHER',
    typeName: '普通老师',
    ...overrides,
  };
}

function employee(
  employeeId: string,
  name: string,
  phone = '139****1111',
): EmployeeView {
  return {
    accountId: null,
    address: null,
    canPurgeDirectly: false,
    departments: [],
    derivedRoleCodes: [],
    employeeId,
    explicitRoleCodes: [],
    gender: null,
    genderName: null,
    idCardNo: null,
    name,
    onboardedAt: '2026-09-01T00:00:00Z',
    phone,
    resigned: false,
    resignedAt: null,
    status: 'ACTIVE',
    teachings: [],
    tenantId: '1000009',
    unitId: '100000100001',
    unitName: '总部',
    unitPath: '总部',
  };
}

function page(
  items: EmployeeView[],
  overrides: Partial<EmployeePageResult> = {},
): EmployeePageResult {
  return {
    items,
    page: 1,
    size: 20,
    total: String(items.length),
    totalNumber: items.length,
    totalPages: 1,
    ...overrides,
  };
}

/** 造一个 HTTP 失败（带统一返回体外壳），形状与 `pickApiResponse` 认的一致。 */
function apiError(code: number, msg: string): unknown {
  return { response: { data: { code, data: null, msg }, status: 400 } };
}

describe('readClazzTeachingList', () => {
  it('原样返回服务端行序，不做任何重排', () => {
    // 故意给一个"生活老师在最前"的数组：前端若按类型自己排一遍，这里就会露馅。
    const rows = [
      row({ employeeId: '3', type: 'LIFE_TEACHER', typeName: '生活老师' }),
      row({ employeeId: '1', type: 'HEAD_TEACHER', employeeName: '张三' }),
      row({ employeeId: '2', type: 'HEAD_TEACHER', employeeName: '王五' }),
    ];
    expect(readClazzTeachingList(rows).map((item) => item.employeeId)).toEqual([
      '3',
      '1',
      '2',
    ]);
  });

  it('空数组是正常空态的数据，不是错误', () => {
    expect(readClazzTeachingList([])).toEqual([]);
  });

  it('非数组载荷回落空数组，不抛错', () => {
    expect(readClazzTeachingList(null)).toEqual([]);
    expect(readClazzTeachingList(undefined)).toEqual([]);
    expect(readClazzTeachingList({ items: [] })).toEqual([]);
  });
});

describe('resolveClazzTeachingBlockState', () => {
  it('200 且空数组判定为 empty（不是 failed）', () => {
    expect(resolveClazzTeachingBlockState(null, [])).toBe('empty');
  });

  it('200 且无失败但有行判定为 ready', () => {
    expect(resolveClazzTeachingBlockState(null, [row()])).toBe('ready');
  });

  it('90001（clazzId 不存在）判定为 notFound，与空态分开', () => {
    const failure = classifyClazzTeachingError(apiError(90_001, '参数不合法'));
    expect(resolveClazzTeachingBlockState(failure, [])).toBe('notFound');
  });

  it('网络失败判定为 failed，与空态分开', () => {
    const failure = classifyClazzTeachingError(new Error('Network Error'));
    expect(failure.kind).toBe('failed');
    expect(resolveClazzTeachingBlockState(failure, [])).toBe('failed');
  });

  it('403 判定为 failed（由调用方按 denied 给文案）', () => {
    const failure = classifyClazzTeachingError(apiError(403, '无权限'));
    expect(failure.kind).toBe('denied');
    expect(resolveClazzTeachingBlockState(failure, [])).toBe('failed');
  });
});

describe('classifyClazzTeachingError', () => {
  it('90001 归为 notFound 并保留后端原文', () => {
    const failure = classifyClazzTeachingError(
      apiError(90_001, '班级不存在：100000199999'),
    );
    expect(failure.kind).toBe('notFound');
    expect(failure.code).toBe(90_001);
    expect(failure.rawMessage).toBe('班级不存在：100000199999');
  });

  it('notFound 不给展示文案（后端原文可能是不该露给用户的框架异常）', () => {
    // 真机实测：`clazzId` 非数字时后端 90001 的 msg 是 Spring 的英文类型转换异常
    const failure = classifyClazzTeachingError(
      apiError(
        90_001,
        "Method parameter 'clazzId': Failed to convert value of type 'java.lang.String' to required type 'long'",
      ),
    );
    expect(failure.kind).toBe('notFound');
    expect(failure.message).toBe('');
    expect(failure.rawMessage).toContain('Failed to convert');
  });

  it('20002 不被当成 notFound（契约明文不用该码，不替实现兜底）', () => {
    expect(
      classifyClazzTeachingError(apiError(20_002, '班级不存在')).kind,
    ).toBe('failed');
  });

  it('取不到统一外壳时给出网络/HTTP 兜底文案', () => {
    expect(classifyClazzTeachingError(new Error('boom')).message).toContain(
      '网络异常',
    );
    expect(
      classifyClazzTeachingError({ response: { status: 502 } }).message,
    ).toContain('502');
  });

  it('未登记文案的码回落后端 msg', () => {
    const failure = classifyClazzTeachingError(
      apiError(90_008, '任教段没有变化'),
    );
    expect(failure.code).toBe(90_008);
    expect(failure.message).toBe('任教段没有变化');
  });
});

describe('countClazzTeachingsByType', () => {
  it('同班两个班主任逐条计数，不压成一条', () => {
    const counts = countClazzTeachingsByType([
      row({ employeeId: '1', type: 'HEAD_TEACHER' }),
      row({ employeeId: '2', type: 'HEAD_TEACHER' }),
      row({ employeeId: '3', type: 'TEACHER' }),
      row({ employeeId: '4', type: 'LIFE_TEACHER' }),
    ]);
    expect(counts).toEqual([
      { count: 2, type: 'HEAD_TEACHER' },
      { count: 1, type: 'TEACHER' },
      { count: 1, type: 'LIFE_TEACHER' },
    ]);
  });

  it('三类齐全时一个都不少（含生活老师）', () => {
    const counts = countClazzTeachingsByType([
      row({ type: 'LIFE_TEACHER' }),
      row({ type: 'HEAD_TEACHER' }),
      row({ type: 'TEACHER' }),
    ]);
    expect(counts.map((item) => item.type).toSorted()).toEqual([
      'HEAD_TEACHER',
      'LIFE_TEACHER',
      'TEACHER',
    ]);
  });

  it('空数组给空计数', () => {
    expect(countClazzTeachingsByType([])).toEqual([]);
    expect(countClazzTeachingsByType(undefined)).toEqual([]);
  });
});

describe('findClazzTeaching', () => {
  const rows = [
    row({ employeeId: '1', type: 'HEAD_TEACHER' }),
    row({ employeeId: '1', type: 'TEACHER' }),
  ];

  it('同一员工同一类型命中（后端会答 30011）', () => {
    expect(findClazzTeaching(rows, '1', 'HEAD_TEACHER')?.type).toBe(
      'HEAD_TEACHER',
    );
  });

  it('同一员工不同类型不冲突（同班可兼多类）', () => {
    expect(findClazzTeaching(rows, '1', 'LIFE_TEACHER')).toBeNull();
  });

  it('不同员工同类型不冲突（一个班可以有多个班主任）', () => {
    expect(findClazzTeaching(rows, '2', 'HEAD_TEACHER')).toBeNull();
  });
});

describe('teacherSearchQuery', () => {
  it('下发 keyword + status=ACTIVE + 显式 page/size，不拉全量', () => {
    const query = teacherSearchQuery({ keyword: '张' }, 2);
    expect(query).toEqual({
      keyword: '张',
      page: 2,
      size: 20,
      status: 'ACTIVE',
    });
  });

  it('不新增 role 之类未声明的筛选参数', () => {
    expect(Object.keys(teacherSearchQuery({ keyword: '' })).toSorted()).toEqual(
      ['keyword', 'page', 'size', 'status'],
    );
  });

  it('空白关键字归一为空串（交给参数层判定为不下发）', () => {
    expect(teacherSearchQuery({ keyword: '   ' }).keyword).toBe('');
  });

  it('页码非法时归一为 1（后端对 page<1 会答 90001）', () => {
    expect(teacherSearchQuery({ keyword: '' }, 0).page).toBe(1);
    expect(teacherSearchQuery({ keyword: '' }, -3).page).toBe(1);
  });
});

describe('mergeTeacherSearchPage', () => {
  const first = page([employee('1', '张三'), employee('2', '李四')], {
    page: 1,
    total: '5',
    totalNumber: 5,
    totalPages: 3,
  });

  it('第 1 页替换并给出还有更多', () => {
    const state = mergeTeacherSearchPage(createTeacherSearchState('张'), first);
    expect(state.employees.map((item) => item.employeeId)).toEqual(['1', '2']);
    expect(state.hasMore).toBe(true);
    expect(state.total).toBe(5);
    expect(state.page).toBe(1);
  });

  it('后续页追加而不是替换', () => {
    const one = mergeTeacherSearchPage(createTeacherSearchState('张'), first);
    const two = mergeTeacherSearchPage(
      one,
      page([employee('3', '王五')], {
        page: 2,
        total: '5',
        totalNumber: 5,
        totalPages: 3,
      }),
    );
    expect(two.employees.map((item) => item.employeeId)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(two.hasMore).toBe(true);
    expect(two.page).toBe(2);
  });

  it('按 employeeId 去重（分页期间数据变动会让同一行出现在两页）', () => {
    const one = mergeTeacherSearchPage(createTeacherSearchState(), first);
    const two = mergeTeacherSearchPage(
      one,
      page([employee('2', '李四'), employee('3', '王五')], {
        page: 2,
        total: '3',
        totalNumber: 3,
        totalPages: 1,
      }),
    );
    expect(two.employees.map((item) => item.employeeId)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(two.hasMore).toBe(false);
  });

  it('加载完最后一页后 hasMore 收口', () => {
    const one = mergeTeacherSearchPage(createTeacherSearchState(), first);
    const two = mergeTeacherSearchPage(
      one,
      page(
        [employee('3', '王五'), employee('4', '赵六'), employee('5', '钱七')],
        {
          page: 2,
          total: '5',
          totalNumber: 5,
          totalPages: 2,
        },
      ),
    );
    expect(two.employees).toHaveLength(5);
    expect(two.hasMore).toBe(false);
  });

  it('越界空页必须终止翻页（后端原值回显页码，否则会无限加载）', () => {
    const one = mergeTeacherSearchPage(createTeacherSearchState(), first);
    const outOfRange = mergeTeacherSearchPage(
      one,
      page([], { page: 9, total: '5', totalNumber: 5, totalPages: 3 }),
    );
    expect(outOfRange.employees).toHaveLength(2);
    expect(outOfRange.hasMore).toBe(false);
  });

  it('空关键字下无匹配时既是空结果也没有更多', () => {
    const state = mergeTeacherSearchPage(
      createTeacherSearchState('查无此人'),
      page([], { total: '0', totalNumber: 0, totalPages: 0 }),
    );
    expect(state.employees).toEqual([]);
    expect(state.hasMore).toBe(false);
    expect(state.total).toBe(0);
  });
});

describe('createTeacherSearchState', () => {
  it('重建后丢掉旧结果与旧页码（换关键字必须从头来）', () => {
    const state: TeacherSearchState = {
      employees: [employee('1', '张三')],
      hasMore: true,
      keyword: '张',
      page: 3,
      total: 40,
    };
    expect(createTeacherSearchState('李')).toEqual({
      employees: [],
      hasMore: false,
      keyword: '李',
      page: 0,
      total: 0,
    });
    expect(state.page).toBe(3);
  });
});

describe('formatTeacherOptionLabel', () => {
  it('拼出姓名 · 脱敏手机号 · 工号，且工号原样保留字符串', () => {
    expect(
      formatTeacherOptionLabel(employee('100000100001', '张三', '139****1111')),
    ).toBe('张三 · 139****1111 · 100000100001');
  });

  it('超过 2^53 的 id 不丢精度（证明没有 Number()）', () => {
    expect(
      formatTeacherOptionLabel(employee('9007199254740993', '张三', '')),
    ).toBe('张三 · 9007199254740993');
  });
});
