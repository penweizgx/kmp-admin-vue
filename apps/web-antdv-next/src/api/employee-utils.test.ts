import type { EmployeeProfileDraft } from '../features/staffing/employee-rules';
import type { EmployeeView, TeachingAssignmentView } from './employee-utils';

import { describe, expect, it } from 'vitest';

import {
  accountLinkReceiptKey,
  assignableRoles,
  buildOnboardRequest,
  buildProfileRequest,
  diffEmployeeProfile,
  evaluateEmployeeActions,
  findOpenTeaching,
  formatCampusName,
  formatClazzName,
  formatDepartments,
  formatUnitName,
  gateTeachingRelease,
  hasProfileChanges,
  needsIdCardClearAck,
  openTeachingCount,
  openTeachings,
  resolveEmployeeStatusLabel,
  resolveGenderLabel,
  resolveTeachingTypeLabel,
  teachingReleaseOutcome,
  validateEmployeeProfileDraft,
  validateOnboardDraft,
} from '../features/staffing/employee-rules';
import {
  clampEmployeePage,
  describeEmployeeError,
  EMPLOYEE_ADDRESS_MAX_LENGTH,
  EMPLOYEE_ERROR_CODES,
  EMPLOYEE_ID_CARD_MAX_LENGTH,
  EMPLOYEE_KEYWORD_MAX_LENGTH,
  EMPLOYEE_LIST_PAGE_SIZE,
  EMPLOYEE_NAME_MAX_LENGTH,
  EMPLOYEE_PHONE_PATTERN,
  EMPLOYEE_SORT_FIELDS,
  employeePageQueryString,
  formatEmployeeSort,
  isEmployeeSortField,
  maskIdCardNo,
  maskPhone,
  normalizeEmployeeKeyword,
  normalizeEmployeePhone,
  normalizeGender,
  normalizeInstant,
  normalizeOptionalText,
  parseEmployeeSort,
  readEmployeePageShell,
  toEmployeePageParams,
} from './employee-utils';
import { ErrorCode, resolveErrorMessage } from './types';

/** 构造一个员工视图（字段缺省值与真机响应一致：id 是字符串、手机号已脱敏）。 */
function employee(overrides: Partial<EmployeeView> = {}): EmployeeView {
  return {
    accountId: null,
    address: null,
    canPurgeDirectly: false,
    departments: [],
    derivedRoleCodes: [],
    employeeId: '100000900010',
    explicitRoleCodes: [],
    gender: null,
    genderName: null,
    idCardNo: null,
    name: '张三',
    onboardedAt: '2026-10-01T13:16:00.447894Z',
    phone: '139****1111',
    resigned: false,
    resignedAt: null,
    status: 'ACTIVE',
    teachings: [],
    tenantId: '1000009',
    unitId: '100000900001',
    unitName: '演示幼儿园',
    unitPath: '演示幼儿园',
    ...overrides,
  };
}

function teaching(
  overrides: Partial<TeachingAssignmentView> = {},
): TeachingAssignmentView {
  return {
    campusId: '100000900002',
    campusName: '城北幼儿园',
    clazzId: '10000090000200001',
    clazzName: '太阳班',
    derivedRoleCode: 'teacher-head',
    endDate: null,
    fromDate: '2026-09-01',
    isOpen: true,
    type: 'HEAD_TEACHER',
    typeName: '班主任老师',
    ...overrides,
  };
}

function draft(
  overrides: Partial<EmployeeProfileDraft> = {},
): EmployeeProfileDraft {
  return {
    address: '',
    gender: null,
    idCardNo: '',
    name: '张三',
    onboardedAt: null,
    phone: '',
    ...overrides,
  };
}

describe('员工字段归一', () => {
  it('可选文本：空串与全空白归一成 null，其余去首尾空白', () => {
    expect(normalizeOptionalText(undefined)).toBeNull();
    expect(normalizeOptionalText(null)).toBeNull();
    expect(normalizeOptionalText('')).toBeNull();
    expect(normalizeOptionalText('   ')).toBeNull();
    expect(normalizeOptionalText('\t\n')).toBeNull();
    expect(normalizeOptionalText(' 110101 ')).toBe('110101');
  });

  it('手机号归一化去掉空格、连字符与制表符（与后端 normalizePhone 同口径）', () => {
    expect(normalizeEmployeePhone('139 0000 1111')).toBe('13900001111');
    expect(normalizeEmployeePhone('139-0000-1111')).toBe('13900001111');
    expect(normalizeEmployeePhone('\t13900001111')).toBe('13900001111');
    expect(normalizeEmployeePhone('13900001111')).toBe('13900001111');
  });

  it('性别：null 与 UNKNOWN 视为同一件事，非法值也归到 UNKNOWN', () => {
    expect(normalizeGender(null)).toBe('UNKNOWN');
    expect(normalizeGender(undefined)).toBe('UNKNOWN');
    expect(normalizeGender('')).toBe('UNKNOWN');
    expect(normalizeGender('未填')).toBe('UNKNOWN');
    expect(normalizeGender('MALE')).toBe('MALE');
    expect(normalizeGender('FEMALE')).toBe('FEMALE');
  });

  it('instant 归一到 ISO；非法值原样返回（不静默变成 1970）', () => {
    expect(normalizeInstant('2026-10-01T13:16:00.447894Z')).toBe(
      '2026-10-01T13:16:00.447Z',
    );
    expect(normalizeInstant(null)).toBeNull();
    expect(normalizeInstant('不是日期')).toBe('不是日期');
  });

  it('手机号脱敏保留前 3 后 4，与后端 maskPhone 逐字一致（含短号分支）', () => {
    expect(maskPhone('13900001111')).toBe('139****1111');
    expect(maskPhone('139 0000 1111')).toBe('139****1111');
    expect(maskPhone('123456')).toBe('123456');
  });

  it('身份证脱敏保留前 3 后 4，与后端 maskIdCardNo 逐字一致（含短号分支）', () => {
    expect(maskIdCardNo('110101199001011234')).toBe('110***********1234');
    expect(maskIdCardNo('123456')).toBe('****');
    // 恰好 7 位时"中间"为空 ⇒ 原样返回（后端 `"*".repeat(len - 7)` 也是 0 个星号）
    expect(maskIdCardNo('1234567')).toBe('1234567');
    expect(maskIdCardNo('12345678')).toBe('123*5678');
  });
});

describe('员工展示辅助', () => {
  it('状态中文名：只有两态，未知取默认在职', () => {
    expect(resolveEmployeeStatusLabel('ACTIVE')).toBe('在职');
    expect(resolveEmployeeStatusLabel('RESIGNED')).toBe('已注销');
    expect(resolveEmployeeStatusLabel(undefined)).toBe('在职');
  });

  it('性别中文名优先用后端 genderName，缺失时才用本地兜底', () => {
    expect(resolveGenderLabel('MALE', '男')).toBe('男');
    expect(resolveGenderLabel('MALE')).toBe('男');
    expect(resolveGenderLabel('FEMALE')).toBe('女');
    expect(resolveGenderLabel('UNKNOWN')).toBe('未知');
    expect(resolveGenderLabel(null)).toBe('未填写');
  });

  it('任教类型中文名优先用后端 typeName', () => {
    expect(resolveTeachingTypeLabel('HEAD_TEACHER', '班主任老师')).toBe(
      '班主任老师',
    );
    expect(resolveTeachingTypeLabel('HEAD_TEACHER')).toBe('班主任老师');
    expect(resolveTeachingTypeLabel('TEACHER')).toBe('普通老师');
    expect(resolveTeachingTypeLabel('LIFE_TEACHER')).toBe('生活老师');
    expect(resolveTeachingTypeLabel('NOPE')).toBe('未知类型');
  });

  it('部门拼接：空数组用破折号，名字缺失时退回 nodeId', () => {
    expect(formatDepartments([])).toBe('—');
    expect(formatDepartments(undefined)).toBe('—');
    expect(
      formatDepartments([
        { name: '教务部', nodeId: '1' },
        { name: null, nodeId: '2' },
      ]),
    ).toBe('教务部、2');
  });

  it('单位展示回退链：unitName → unitPath → unitId', () => {
    expect(formatUnitName({ unitId: '1', unitName: '演示幼儿园' })).toBe(
      '演示幼儿园',
    );
    expect(formatUnitName({ unitId: '1', unitName: '', unitPath: 'A/B' })).toBe(
      'A/B',
    );
    expect(
      formatUnitName({ unitId: '1', unitName: null, unitPath: null }),
    ).toBe('1');
  });

  it('任教段的开放段与计数', () => {
    const items = [
      teaching({ clazzId: '1', isOpen: true }),
      teaching({ clazzId: '2', isOpen: false }),
    ];
    expect(openTeachings(items)).toHaveLength(1);
    expect(openTeachingCount(items)).toBe(1);
    expect(openTeachingCount([])).toBe(0);
    expect(openTeachingCount(undefined)).toBe(0);
  });

  it('班级名与校区名都有兜底，campusName 为 null 时显示破折号（不是异常）', () => {
    expect(formatClazzName({ clazzId: '9', clazzName: '太阳班' })).toBe(
      '太阳班',
    );
    expect(formatClazzName({ clazzId: '9', clazzName: null })).toBe('9');
    expect(formatCampusName({ campusId: '8', campusName: '城北幼儿园' })).toBe(
      '城北幼儿园',
    );
    expect(formatCampusName({ campusId: null, campusName: null })).toBe('—');
  });

  it('同班同类型的开放段预检：只在 clazzId 与 type 都相同且开放时命中', () => {
    const items = [
      teaching({ clazzId: 'A', type: 'HEAD_TEACHER', isOpen: true }),
      teaching({ clazzId: 'B', type: 'TEACHER', isOpen: false }),
    ];
    expect(findOpenTeaching(items, 'A', 'HEAD_TEACHER')?.clazzId).toBe('A');
    expect(findOpenTeaching(items, 'B', 'TEACHER')).toBeNull();
    expect(findOpenTeaching(items, 'A', 'TEACHER')).toBeNull();
    expect(findOpenTeaching(items, null, 'TEACHER')).toBeNull();
    expect(findOpenTeaching(undefined, 'A', 'HEAD_TEACHER')).toBeNull();
  });

  it('解除任教的后果预判：早于起始日会移除该段', () => {
    expect(teachingReleaseOutcome('2026-09-01', null)).toBe('truncate');
    expect(teachingReleaseOutcome('2026-09-01', '2026-09-20')).toBe('truncate');
    expect(teachingReleaseOutcome('2026-09-01', '2026-08-31')).toBe('remove');
    expect(teachingReleaseOutcome('2026-09-01', '2026-09-01')).toBe('truncate');
    expect(teachingReleaseOutcome(null, '2026-08-31')).toBe('truncate');
  });
});

describe('建档与改档请求体组装', () => {
  it('建档：空串归 null 且不下发可选字段，id 保持字符串', () => {
    const request = buildOnboardRequest({
      address: '   ',
      departmentIds: [],
      gender: null,
      idCardNo: '',
      name: '  李四 ',
      onboardedAt: null,
      phone: '139 0000 2222',
      roleCodes: [],
      unitId: '100000900001',
    });

    expect(request).toEqual({
      name: '李四',
      phone: '13900002222',
      unitId: '100000900001',
    });
    expect(request.unitId).toBe('100000900001');
    expect(typeof request.unitId).toBe('string');
  });

  it('建档：填了可选字段才下发，且有值的字段去首尾空白', () => {
    const request = buildOnboardRequest({
      address: ' 幸福路 1 号 ',
      departmentIds: ['10000090000100001'],
      gender: 'FEMALE',
      idCardNo: ' 110101199001011234 ',
      name: '李四',
      onboardedAt: '2026-09-01T00:00:00.000Z',
      phone: '13900002222',
      roleCodes: ['tenant-admin'],
      unitId: '100000900001',
    });

    expect(request).toEqual({
      address: '幸福路 1 号',
      departmentIds: ['10000090000100001'],
      gender: 'FEMALE',
      idCardNo: '110101199001011234',
      name: '李四',
      onboardedAt: '2026-09-01T00:00:00.000Z',
      phone: '13900002222',
      roleCodes: ['tenant-admin'],
      unitId: '100000900001',
    });
  });

  it('改档：整体替换语义下空串显式传 null（是真清空，不是"没传"）', () => {
    expect(
      buildProfileRequest({
        address: '   ',
        gender: null,
        idCardNo: '',
        name: '张三',
        onboardedAt: '2026-10-01T13:16:00.447Z',
        phone: '13900001111',
      }),
    ).toEqual({
      address: null,
      gender: undefined,
      idCardNo: null,
      name: '张三',
      onboardedAt: '2026-10-01T13:16:00.447Z',
      phone: '13900001111',
    });
  });

  it('改档：入职时间原样带上（后端该字段非空，漏传会被写成 1970-01-01）', () => {
    const request = buildProfileRequest({
      address: '',
      gender: 'MALE',
      idCardNo: '',
      name: '张三',
      onboardedAt: '2026-10-01T13:16:00.447Z',
      phone: '13900001111',
    });
    expect(request.onboardedAt).toBe('2026-10-01T13:16:00.447Z');
    expect(request.gender).toBe('MALE');
  });
});

describe('改档的差异判定', () => {
  const current = employee({
    address: '幸福路 1 号',
    gender: 'MALE',
    idCardNo: '110***********1234',
    name: '张三',
    onboardedAt: '2026-10-01T13:16:00.447Z',
    phone: '139****1111',
  });

  it('重新输入同样的手机号 / 身份证号不算改动（按后端脱敏规则比对掩码）', () => {
    const changes = diffEmployeeProfile(current, {
      address: '幸福路 1 号',
      gender: 'MALE',
      idCardNo: '110101199001011234',
      name: '张三',
      onboardedAt: '2026-10-01T13:16:00.447894Z',
      phone: '13900001111',
    });

    expect(changes).toEqual({
      address: false,
      gender: false,
      idCardNo: false,
      name: false,
      onboardedAt: false,
      phone: false,
    });
    expect(hasProfileChanges(changes)).toBe(false);
  });

  it('null 与 UNKNOWN 视为同一件事：选一次"未知"不算改动', () => {
    const changes = diffEmployeeProfile(
      employee({ gender: null }),
      draft({ name: '张三', phone: '13900001111', gender: 'UNKNOWN' }),
    );
    expect(changes.gender).toBe(false);
  });

  it('真改了才为 true：手机号、姓名、地址、身份证清空', () => {
    const changes = diffEmployeeProfile(current, {
      address: ' 幸福路 2 号 ',
      gender: 'FEMALE',
      idCardNo: '',
      name: ' 张三丰 ',
      onboardedAt: '2026-10-01T13:16:00.447Z',
      phone: '13900002222',
    });

    expect(changes).toEqual({
      address: true,
      gender: true,
      idCardNo: true,
      name: true,
      onboardedAt: false,
      phone: true,
    });
    expect(hasProfileChanges(changes)).toBe(true);
  });

  it('原本没填身份证号、现在也没填，不算改动；原本有、现在清空才算', () => {
    expect(
      diffEmployeeProfile(
        employee({ idCardNo: null }),
        draft({ name: '张三', phone: '13900001111' }),
      ).idCardNo,
    ).toBe(false);
    expect(
      diffEmployeeProfile(
        current,
        draft({ name: '张三', phone: '13900001111' }),
      ).idCardNo,
    ).toBe(true);
  });

  it('手机号留空不算改动（含义是"没重输"，不是"要清空"）', () => {
    // 留空 ⇒ false：否则"什么都没改"会被判成"有改动"，让"无变化就不发请求"失效
    expect(
      diffEmployeeProfile(current, draft({ name: '张三', phone: '' })).phone,
    ).toBe(false);
    // 重输了同样的号码 ⇒ 掩码一致 ⇒ 也不算改动
    expect(
      diffEmployeeProfile(
        current,
        draft({ name: '张三', phone: '13900001111' }),
      ).phone,
    ).toBe(false);
    // 重输了不同的号码 ⇒ 才算改动
    expect(
      diffEmployeeProfile(
        current,
        draft({ name: '张三', phone: '13700002222' }),
      ).phone,
    ).toBe(true);
  });

  it('改档抽屉的初始表单（手机号 / 身份证号留空 + 其余原样）判定为"无变化"', () => {
    // 这是"打开改档抽屉，什么都没动"的真实初值——必须判成无变化，
    // 否则按钮会显示成"可提交"，用户在没做任何修改的情况下点下去只会拿到校验错误。
    const blank = employee({ idCardNo: null, address: null, gender: null });
    const initial = diffEmployeeProfile(blank, {
      address: blank.address ?? '',
      gender: blank.gender,
      idCardNo: '',
      name: blank.name,
      onboardedAt: blank.onboardedAt,
      phone: '',
    });
    expect(initial).toEqual({
      address: false,
      gender: false,
      idCardNo: false,
      name: false,
      onboardedAt: false,
      phone: false,
    });
    expect(hasProfileChanges(initial)).toBe(false);
  });

  it('改档前必须为"清空身份证号"单独确认', () => {
    expect(
      needsIdCardClearAck(
        { idCardNo: '110***********1234' },
        { idCardNo: '   ' },
      ),
    ).toBe(true);
    expect(needsIdCardClearAck({ idCardNo: null }, { idCardNo: '' })).toBe(
      false,
    );
    expect(
      needsIdCardClearAck(
        { idCardNo: '110***********1234' },
        { idCardNo: '110101199001011234' },
      ),
    ).toBe(false);
  });
});

describe('员工表单本地校验', () => {
  it('姓名必填、≤50 字符', () => {
    expect(
      validateEmployeeProfileDraft(draft({ name: '  ' }), 'create'),
    ).toEqual({ field: 'name', messageKey: 'nameRequired' });
    expect(
      validateEmployeeProfileDraft(
        draft({
          name: '张'.repeat(EMPLOYEE_NAME_MAX_LENGTH + 1),
          phone: '13900001111',
        }),
        'create',
      ),
    ).toEqual({ field: 'name', messageKey: 'nameTooLong' });
    expect(
      validateEmployeeProfileDraft(
        draft({
          name: '张'.repeat(EMPLOYEE_NAME_MAX_LENGTH),
          phone: '13900001111',
        }),
        'create',
      ),
    ).toBeNull();
  });

  it('手机号必填且必须是 11 位大陆号（与后端 PHONE_PATTERN 逐字一致）', () => {
    expect(EMPLOYEE_PHONE_PATTERN.test('13900001111')).toBe(true);
    expect(EMPLOYEE_PHONE_PATTERN.test('12900001111')).toBe(false);
    expect(
      validateEmployeeProfileDraft(
        draft({ name: '张三', phone: '' }),
        'create',
      ),
    ).toEqual({ field: 'phone', messageKey: 'phoneRequired' });
    expect(
      validateEmployeeProfileDraft(
        draft({ name: '张三', phone: '1390000' }),
        'create',
      ),
    ).toEqual({ field: 'phone', messageKey: 'phoneInvalid' });
    // 带分隔符的输入先归一化再校验（与后端一致）
    expect(
      validateEmployeeProfileDraft(
        draft({ name: '张三', phone: '139 0000 1111' }),
        'create',
      ),
    ).toBeNull();
  });

  it('身份证号只校验长度上限，刻意不做 18 位格式校验（不比后端更严）', () => {
    expect(
      validateEmployeeProfileDraft(
        draft({ name: '张三', phone: '13900001111', idCardNo: 'abc' }),
        'create',
      ),
    ).toBeNull();
    expect(
      validateEmployeeProfileDraft(
        draft({
          name: '张三',
          phone: '13900001111',
          idCardNo: '1'.repeat(EMPLOYEE_ID_CARD_MAX_LENGTH + 1),
        }),
        'create',
      ),
    ).toEqual({ field: 'idCardNo', messageKey: 'idCardTooLong' });
  });

  it('地址只校验长度上限', () => {
    expect(
      validateEmployeeProfileDraft(
        draft({
          name: '张三',
          phone: '13900001111',
          address: '路'.repeat(EMPLOYEE_ADDRESS_MAX_LENGTH + 1),
        }),
        'create',
      ),
    ).toEqual({ field: 'address', messageKey: 'addressTooLong' });
    expect(
      validateEmployeeProfileDraft(
        draft({
          name: '张三',
          phone: '13900001111',
          address: '路'.repeat(EMPLOYEE_ADDRESS_MAX_LENGTH),
        }),
        'create',
      ),
    ).toBeNull();
  });

  it('改档时入职时间必填（建档时可空，服务端取当前时刻）', () => {
    expect(
      validateEmployeeProfileDraft(
        draft({ name: '张三', phone: '13900001111' }),
        'create',
      ),
    ).toBeNull();
    expect(
      validateEmployeeProfileDraft(
        draft({ name: '张三', phone: '13900001111' }),
        'profile',
      ),
    ).toEqual({ field: 'onboardedAt', messageKey: 'onboardedAtRequired' });
  });

  it('建档草稿额外要求单位必填（部门可空 = 不挂部门）', () => {
    const base = {
      address: '',
      departmentIds: [],
      gender: null,
      idCardNo: '',
      name: '张三',
      onboardedAt: null,
      phone: '13900001111',
      roleCodes: [],
      unitId: null,
    };
    expect(validateOnboardDraft(base)).toEqual({
      field: 'unitId',
      messageKey: 'unitRequired',
    });
    expect(
      validateOnboardDraft({ ...base, unitId: '100000900001' }),
    ).toBeNull();
  });
});

describe('状态机 × 权限码 → 按钮可用性', () => {
  const allPermissions = {
    assignOrg: true,
    assignTeaching: true,
    delete: true,
    grantRole: true,
    linkAccount: true,
    releaseTeaching: true,
    resign: true,
    revokeRole: true,
    transfer: true,
    unlinkAccount: true,
    update: true,
  };

  it('在职 + 全部权限：除"解除关联"（未绑）外全部可用', () => {
    const gates = evaluateEmployeeActions(
      {
        accountId: null,
        canPurgeDirectly: true,
        resigned: false,
        status: 'ACTIVE',
      },
      allPermissions,
    );

    expect(Object.keys(gates).toSorted()).toEqual(
      Object.keys(allPermissions).toSorted(),
    );
    expect(gates.update.allowed).toBe(true);
    expect(gates.transfer.allowed).toBe(true);
    expect(gates.assignOrg.allowed).toBe(true);
    expect(gates.grantRole.allowed).toBe(true);
    expect(gates.revokeRole.allowed).toBe(true);
    expect(gates.assignTeaching.allowed).toBe(true);
    expect(gates.releaseTeaching.allowed).toBe(true);
    expect(gates.resign.allowed).toBe(true);
    expect(gates.delete.allowed).toBe(true);
    expect(gates.linkAccount.allowed).toBe(true);
    // 未绑定时"解除关联"没有对象
    expect(gates.unlinkAccount).toEqual({
      allowed: false,
      reason: 'not-linked',
    });
  });

  it('已绑账号时"绑定"被拦、"解除关联"可用', () => {
    const gates = evaluateEmployeeActions(
      {
        accountId: '893486286868844544',
        canPurgeDirectly: true,
        resigned: false,
        status: 'ACTIVE',
      },
      allPermissions,
    );
    expect(gates.linkAccount).toEqual({
      allowed: false,
      reason: 'already-linked',
    });
    expect(gates.unlinkAccount).toEqual({ allowed: true, reason: null });
  });

  it('已注销是终止态：除彻底删除外全部被状态拦下', () => {
    const gates = evaluateEmployeeActions(
      {
        accountId: '893486286868844544',
        canPurgeDirectly: true,
        resigned: true,
        status: 'RESIGNED',
      },
      allPermissions,
    );

    expect(gates.update.reason).toBe('resigned');
    expect(gates.transfer.reason).toBe('resigned');
    expect(gates.assignOrg.reason).toBe('resigned');
    expect(gates.grantRole.reason).toBe('resigned');
    expect(gates.revokeRole.reason).toBe('resigned');
    expect(gates.assignTeaching.reason).toBe('resigned');
    expect(gates.releaseTeaching.reason).toBe('resigned');
    expect(gates.resign.reason).toBe('resigned');
    expect(gates.linkAccount.reason).toBe('resigned');
    expect(gates.unlinkAccount.reason).toBe('resigned');
    // 注销后后端仍返回 canPurgeDirectly = true ⇒ 彻底删除恒可
    expect(gates.delete).toEqual({ allowed: true, reason: null });
  });

  it('建档未满 1 小时之外：canPurgeDirectly 为 false 时彻底删除置灰并说明窗口', () => {
    const gates = evaluateEmployeeActions(
      {
        accountId: null,
        canPurgeDirectly: false,
        resigned: false,
        status: 'ACTIVE',
      },
      allPermissions,
    );
    expect(gates.delete).toEqual({ allowed: false, reason: 'purge-window' });
  });

  it('缺权限码时一律 no-permission，且**先于**业务前置判定', () => {
    const gates = evaluateEmployeeActions(
      {
        accountId: null,
        canPurgeDirectly: false,
        resigned: true,
        status: 'RESIGNED',
      },
      {},
    );

    for (const gate of Object.values(gates)) {
      expect(gate.allowed).toBe(false);
      expect(gate.reason).toBe('no-permission');
    }
  });

  it('只缺某一个码时只拦那一个操作，不牵连其它', () => {
    const gates = evaluateEmployeeActions(
      {
        accountId: null,
        canPurgeDirectly: true,
        resigned: false,
        status: 'ACTIVE',
      },
      { ...allPermissions, delete: false },
    );
    expect(gates.delete).toEqual({ allowed: false, reason: 'no-permission' });
    expect(gates.update.allowed).toBe(true);
    expect(gates.resign.allowed).toBe(true);
  });

  it('任教行级判定：只有开放段可解除，已注销与缺码各自给出原因', () => {
    expect(
      gateTeachingRelease({
        hasPermission: true,
        isOpen: true,
        resigned: false,
      }),
    ).toEqual({ allowed: true, reason: null });
    expect(
      gateTeachingRelease({
        hasPermission: true,
        isOpen: false,
        resigned: false,
      }),
    ).toEqual({ allowed: false, reason: 'closed-segment' });
    expect(
      gateTeachingRelease({
        hasPermission: true,
        isOpen: true,
        resigned: true,
      }),
    ).toEqual({ allowed: false, reason: 'resigned' });
    expect(
      gateTeachingRelease({
        hasPermission: false,
        isOpen: false,
        resigned: true,
      }),
    ).toEqual({ allowed: false, reason: 'no-permission' });
  });
});

describe('可手工授予的角色目录', () => {
  it('只列 isAssignable 且 ACTIVE：三类教师派生角色天然被排除', () => {
    const roles = [
      { isAssignable: true, roleCode: 'tenant-admin', status: 'ACTIVE' },
      { isAssignable: false, roleCode: 'teacher-head', status: 'ACTIVE' },
      { isAssignable: false, roleCode: 'teacher', status: 'ACTIVE' },
      { isAssignable: false, roleCode: 'teacher-life', status: 'ACTIVE' },
      { isAssignable: true, roleCode: 'retired-role', status: 'RETIRED' },
    ];

    expect(assignableRoles(roles).map((role) => role.roleCode)).toEqual([
      'tenant-admin',
    ]);
    expect(assignableRoles(undefined)).toEqual([]);
  });

  it('缺 isAssignable / status 的行一律不列（fail-closed）', () => {
    expect(
      assignableRoles([
        { roleCode: 'x' },
        { isAssignable: true, roleCode: 'y' },
      ]),
    ).toEqual([]);
  });
});

describe('账号绑定回执文案', () => {
  it('三种组合各自一个键，且不谎称发过短信', () => {
    expect(
      accountLinkReceiptKey({ accountCreated: true, notified: true }),
    ).toBe('createdNotified');
    expect(
      accountLinkReceiptKey({ accountCreated: true, notified: false }),
    ).toBe('createdNotNotified');
    expect(
      accountLinkReceiptKey({ accountCreated: false, notified: false }),
    ).toBe('boundExisting');
  });

  it('契约外的组合（未建账号却称已通知）按"绑定既有账号"表述', () => {
    expect(
      accountLinkReceiptKey({ accountCreated: false, notified: true }),
    ).toBe('boundExisting');
  });
});

describe('列表服务端分页：界面状态 → 查询参数', () => {
  it('缺省请求：page=1&size=20&sort=id,asc（与后端缺省排序逐字一致）', () => {
    expect(employeePageQueryString(toEmployeePageParams())).toBe(
      'page=1&size=20&sort=id,asc',
    );
  });

  it('翻到第 2 页时发出的参数就是 page=2&size=20&sort=id,asc', () => {
    expect(employeePageQueryString(toEmployeePageParams({ page: 2 }))).toBe(
      'page=2&size=20&sort=id,asc',
    );
  });

  it('改 size 与改排序都真的下发（sort 形如 name,desc）', () => {
    expect(
      employeePageQueryString(
        toEmployeePageParams({
          page: 1,
          size: 50,
          sort: { direction: 'desc', field: 'name' },
        }),
      ),
    ).toBe('page=1&size=50&sort=name,desc');
  });

  it('筛选与分页同发：unitId / status 在 page 之前，空值不下发', () => {
    const params = toEmployeePageParams({
      page: 3,
      status: 'ACTIVE',
      unitId: '100000900002',
    });
    expect(params).toMatchObject({
      page: 3,
      size: EMPLOYEE_LIST_PAGE_SIZE,
      sort: 'id,asc',
      status: 'ACTIVE',
      unitId: '100000900002',
    });
    expect(
      employeePageQueryString(
        toEmployeePageParams({
          page: 3,
          status: 'RESIGNED',
          unitId: ' 100000900002 ',
        }),
      ),
    ).toBe('unitId=100000900002&status=RESIGNED&page=3&size=20&sort=id,asc');

    // 空串会被后端当成非法枚举（90001）⇒ 一律不下发
    const blank = toEmployeePageParams({ status: '', unitId: '   ' });
    expect(blank).not.toHaveProperty('status');
    expect(blank).not.toHaveProperty('unitId');
    expect(employeePageQueryString(blank)).toBe('page=1&size=20&sort=id,asc');
  });

  it('非法 page / size 先本地夹好（page<1 ⇒ 1，size 夹进 1..200），不吃 90001', () => {
    expect(toEmployeePageParams({ page: 0 }).page).toBe(1);
    expect(toEmployeePageParams({ page: -3 }).page).toBe(1);
    expect(toEmployeePageParams({ page: Number.NaN }).page).toBe(1);
    expect(toEmployeePageParams({ page: 2.9 }).page).toBe(2);
    expect(toEmployeePageParams({ size: 0 }).size).toBe(1);
    expect(toEmployeePageParams({ size: 201 }).size).toBe(200);
    expect(toEmployeePageParams({ size: Number.NaN }).size).toBe(
      EMPLOYEE_LIST_PAGE_SIZE,
    );
  });

  it('排序白名单只有六个字段：白名单外（含派生字段与 phone）一律丢弃', () => {
    expect([...EMPLOYEE_SORT_FIELDS]).toEqual([
      'id',
      'name',
      'onboardedAt',
      'resignedAt',
      'status',
      'unitId',
    ]);
    expect(isEmployeeSortField('unitId')).toBe(true);
    expect(isEmployeeSortField('onboardedAt')).toBe(true);
    expect(isEmployeeSortField('unitName')).toBe(false);
    expect(isEmployeeSortField('phone')).toBe(false);
    expect(isEmployeeSortField('teaching')).toBe(false);
    expect(isEmployeeSortField(undefined)).toBe(false);
  });

  it('排序串解析与格式化与后端格式一致；非法字段/方向 ⇒ null', () => {
    expect(parseEmployeeSort('name,desc')).toEqual({
      direction: 'desc',
      field: 'name',
    });
    expect(parseEmployeeSort('name')).toEqual({
      direction: 'asc',
      field: 'name',
    });
    expect(parseEmployeeSort('name,DESC')).toEqual({
      direction: 'desc',
      field: 'name',
    });
    expect(parseEmployeeSort('phone,asc')).toBeNull();
    expect(parseEmployeeSort('name,sideways')).toBeNull();
    expect(parseEmployeeSort('')).toBeNull();
    expect(parseEmployeeSort(undefined)).toBeNull();
    expect(formatEmployeeSort({ direction: 'desc', field: 'name' })).toBe(
      'name,desc',
    );
  });
});

describe('列表服务端检索：keyword 参数映射', () => {
  it('关键字归一：null / undefined / 全空白 ⇒ 空串，其余去首尾空白', () => {
    expect(normalizeEmployeeKeyword(undefined)).toBe('');
    expect(normalizeEmployeeKeyword(null)).toBe('');
    expect(normalizeEmployeeKeyword('')).toBe('');
    expect(normalizeEmployeeKeyword('   ')).toBe('');
    expect(normalizeEmployeeKeyword('\t\n')).toBe('');
    expect(normalizeEmployeeKeyword(' 张三 ')).toBe('张三');
  });

  it('空白关键字不下发：查询串与完全不传 keyword 逐字节一致', () => {
    // 契约：`trim` 后为空 ⇒ 不过滤（`keyword=` 与不传等价）。`allow-clear` 清空输入框走的就是这条路径。
    for (const blank of [undefined, null, '', '   ', '\t\n']) {
      const params = toEmployeePageParams({ keyword: blank });
      expect(params).not.toHaveProperty('keyword');
      expect(employeePageQueryString(params)).toBe(
        'page=1&size=20&sort=id,asc',
      );
    }
  });

  it('关键字与筛选同发：顺序是 unitId → status → keyword → page → size → sort（与契约逐字一致）', () => {
    expect(
      employeePageQueryString(
        toEmployeePageParams({
          keyword: '  zhang ',
          page: 2,
          status: 'ACTIVE',
          unitId: ' 100000900002 ',
        }),
      ),
    ).toBe(
      'unitId=100000900002&status=ACTIVE&keyword=zhang&page=2&size=20&sort=id,asc',
    );
  });

  it('中文关键字按 UTF-8 百分号编码下发（线上报文合法，服务端解码后就是原字）', () => {
    const query = employeePageQueryString(
      toEmployeePageParams({ keyword: '张三' }),
    );
    expect(query).toContain(`keyword=${encodeURIComponent('张三')}`);
    expect(query).not.toContain('张三'); // 不裸奔到线上
  });

  it('手机号形态原样下发：连字符 / 空格交给后端归一化，前端不预加工', () => {
    // 后端在匹配手机号前会按**建档时的同一套**规则归一化关键字 ⇒ `139-9999-0701` 能搜到
    // `13999990701`；前端若"好心"先归一化，按姓名/工号搜的语义就会跟着漂移。
    for (const typed of ['139-9999-0701', '139 9999 0701']) {
      expect(toEmployeePageParams({ keyword: typed }).keyword).toBe(typed);
    }
    // 掩码串**搜不到**（那是契约，不是缺陷）——前端照发，由后端如实回"没有这个人"
    expect(toEmployeePageParams({ keyword: '139****0701' }).keyword).toBe(
      '139****0701',
    );
  });

  it('通配符 % / _ 只走传输层编码，前端不预转义（转义由后端的 escape 负责）', () => {
    const params = toEmployeePageParams({ keyword: '%_!' });
    // 前端原样交给后端：一旦在这里写成 `\%`，用户搜"百分号"反而搜不到了（新的静默错误）
    expect(params.keyword).toBe('%_!');
    const query = employeePageQueryString(params);
    expect(query).toContain('keyword=%25_%21'); // `%` / `!` 只是 URL 编码
    expect(query).not.toContain('%5C'); // 没有反斜杠转义
  });

  it('上限 50 字：常量与契约一致，且超长**不截断**（后端拒绝，前端只卡输入框）', () => {
    expect(EMPLOYEE_KEYWORD_MAX_LENGTH).toBe(50);
    const tooLong = '张'.repeat(51);
    const params = toEmployeePageParams({ keyword: tooLong });
    // 截断 = 静默把用户搜的 51 字换成前 50 字，与"不静默忽略"的纪律冲突 ⇒ 这里原样下发
    expect(params.keyword).toBe(tooLong);
    expect(params.keyword).toHaveLength(51);
  });

  it('仅看在任教师：false/null/undefined 均不下发，true 时按固定顺序下发', () => {
    for (const unset of [undefined, null, false] as const) {
      const params = toEmployeePageParams({ activeTeacherOnly: unset });
      expect(params).not.toHaveProperty('activeTeacherOnly');
      expect(employeePageQueryString(params)).toBe(
        'page=1&size=20&sort=id,asc',
      );
    }
    const activeParams = toEmployeePageParams({
      activeTeacherOnly: true,
      keyword: '张',
      page: 2,
      status: 'ACTIVE',
      unitId: '100000900002',
    });
    expect(activeParams.activeTeacherOnly).toBe(true);
    expect(employeePageQueryString(activeParams)).toBe(
      `unitId=100000900002&status=ACTIVE&keyword=${encodeURIComponent('张')}&activeTeacherOnly=true&page=2&size=20&sort=id,asc`,
    );
  });
});

describe('列表服务端分页：分页外壳 → 页面状态', () => {
  it('total 是字符串：保留原值，另给折算好的数字喂分页控件', () => {
    const result = readEmployeePageShell({
      items: [employee()],
      page: 2,
      size: 20,
      total: '137',
      totalPages: 7,
    });
    expect(typeof result.total).toBe('string');
    expect(result.total).toBe('137');
    expect(result.totalNumber).toBe(137);
    expect(result.items).toHaveLength(1);
    expect(result.page).toBe(2);
    expect(result.size).toBe(20);
    expect(result.totalPages).toBe(7);
  });

  it('越界页原样读出（后端 page 回显不夹紧），夹紧交给 clampEmployeePage', () => {
    const result = readEmployeePageShell({
      items: [],
      page: 9,
      size: 20,
      total: '137',
      totalPages: 7,
    });
    expect(result.items).toEqual([]);
    expect(result.page).toBe(9);
    expect(result.totalNumber).toBe(137);
    expect(result.totalPages).toBe(7);
    expect(clampEmployeePage(9, result.totalPages)).toBe(7);
    expect(clampEmployeePage(1, result.totalPages)).toBe(1);
  });

  it('空租户：total "0" / totalPages 0 ⇒ 页码夹回第 1 页', () => {
    const result = readEmployeePageShell({
      items: [],
      page: 1,
      size: 20,
      total: '0',
      totalPages: 0,
    });
    expect(result.total).toBe('0');
    expect(result.totalNumber).toBe(0);
    expect(result.totalPages).toBe(0);
    expect(clampEmployeePage(3, result.totalPages)).toBe(1);
  });

  it('脏外壳不崩：items 为 null ⇒ 空数组，page / size 回落到本次请求值', () => {
    const result = readEmployeePageShell(
      { items: null, page: null, size: null, total: null, totalPages: null },
      { page: 3, size: 50 },
    );
    expect(result.items).toEqual([]);
    expect(result.page).toBe(3);
    expect(result.size).toBe(50);
    expect(result.total).toBe('0');
    expect(result.totalNumber).toBe(0);
    expect(result.totalPages).toBe(0);
  });

  it('外壳整体缺失（没有响应体）⇒ 空结果而不是抛异常', () => {
    const result = readEmployeePageShell(undefined, { page: 2, size: 20 });
    expect(result.items).toEqual([]);
    expect(result.total).toBe('0');
    expect(result.totalNumber).toBe(0);
    expect(result.page).toBe(2);
    expect(result.totalPages).toBe(0);
  });
});

describe('错误码 → 文案与分类', () => {
  function apiError(code: number, msg?: string): unknown {
    return {
      response: { data: { code, data: null, msg: msg ?? '后端原始信息' } },
    };
  }

  it('员工相关的 13 个业务码全部有分类，取不到清单也不漏', () => {
    const expected = [
      ErrorCode.EMPLOYEE_NOT_FOUND,
      ErrorCode.EMPLOYEE_LINK_NOT_FOUND,
      ErrorCode.ACCOUNT_ALREADY_LINKED,
      ErrorCode.EMPLOYEE_ALREADY_LINKED,
      ErrorCode.EMPLOYEE_UNIT_INVALID,
      ErrorCode.EMPLOYEE_SUB_NODE_INVALID,
      ErrorCode.ROLE_CODE_NOT_FOUND,
      ErrorCode.EMPLOYEE_ACCOUNT_NOT_FOUND,
      ErrorCode.EMPLOYEE_PHONE_TAKEN,
      ErrorCode.EMPLOYEE_DELETE_WINDOW_EXPIRED,
      ErrorCode.TEACHING_ASSIGNMENT_CONFLICT,
      ErrorCode.TEACHING_ASSIGNMENT_NOT_FOUND,
      ErrorCode.ROLE_NOT_ASSIGNABLE,
    ];
    for (const code of expected) {
      expect(EMPLOYEE_ERROR_CODES).toContain(code);
      expect(describeEmployeeError(apiError(code)).kind).not.toBe('unknown');
    }
  });

  it('30013 给出可操作指引（改用分配任教），不是照抄"业务规则不满足"', () => {
    const described = describeEmployeeError(
      apiError(ErrorCode.ROLE_NOT_ASSIGNABLE),
    );
    expect(described.kind).toBe('derived-role');
    expect(described.message).toContain('分配任教');
    expect(described.message).not.toContain('业务规则不满足');
  });

  it('30010 引导"先注销再彻底删除"', () => {
    const described = describeEmployeeError(
      apiError(ErrorCode.EMPLOYEE_DELETE_WINDOW_EXPIRED),
    );
    expect(described.kind).toBe('conflict');
    expect(described.message).toContain('先注销');
  });

  it('90008 原样展示后端 msg：状态守卫的原因只在它里面', () => {
    const described = describeEmployeeError(
      apiError(ErrorCode.INVARIANT_VIOLATED, '员工已离职，不能改档'),
    );
    expect(described.kind).toBe('state');
    expect(described.message).toBe('员工已离职，不能改档');
    expect(described.rawMessage).toBe('员工已离职，不能改档');
  });

  it('没有登记文案的码回落到后端 msg，取不到 msg 时给兜底文案', () => {
    // 40xxx（租户与入驻）不在员工模块的文案表里，也未被 types.ts 登记 ⇒ 用后端 msg
    expect(
      describeEmployeeError(apiError(40_001, '入驻案不存在')).message,
    ).toBe('入驻案不存在');
    expect(
      describeEmployeeError({ response: { data: { code: 999_999 } } }).message,
    ).toBe('请求失败，请稍后重试');
  });

  it('取不到统一外壳（网络 / 网关）时给中文兜底，不抛英文 message', () => {
    expect(describeEmployeeError(new Error('Network Error')).message).toBe(
      '网络异常，请检查网络后重试',
    );
    expect(
      describeEmployeeError({ response: { status: 500 } }).message,
    ).toContain('HTTP 500');
    expect(describeEmployeeError(undefined).kind).toBe('unknown');
  });

  it('文案表里的 30009 与 30011 / 30012 都是可照着下一步动作的', () => {
    expect(resolveErrorMessage(ErrorCode.EMPLOYEE_PHONE_TAKEN)).toContain(
      '租户内唯一',
    );
    expect(
      resolveErrorMessage(ErrorCode.TEACHING_ASSIGNMENT_CONFLICT),
    ).toContain('先解除');
    expect(
      resolveErrorMessage(ErrorCode.TEACHING_ASSIGNMENT_NOT_FOUND),
    ).toContain('刷新');
  });
});
