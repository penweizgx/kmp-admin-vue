import type { RolePermissionFacts } from './role-utils';

import { describe, expect, it } from 'vitest';

import {
  buildPermissionOptions,
  describeAdoptResult,
  describeRoleActionError,
  describeTemplateDiff,
  evaluateAdoptAction,
  evaluateRoleActions,
  explainRolePermissions,
  groupPermissionOptions,
  isTemplateDiffEmpty,
  resolveAdoptionLabel,
  resolveRoleOriginDescription,
  resolveRoleOriginLabel,
  resolveRoleOriginTagColor,
  resolveRoleStatusLabel,
  UNKNOWN_CODE_GROUP,
  UNKNOWN_ROLE_ORIGIN_LABEL,
} from './role-utils';
import { ErrorCode } from './types';

/** 造一个"后端报错"对象：统一外壳挂在 `error.response.data`。 */
function apiError(code: number, msg: string) {
  return { response: { data: { code, data: null, msg } } };
}

describe('来源状态 → 中文标签', () => {
  it('三种来源态各有明确的中文标签', () => {
    expect(resolveRoleOriginLabel('TEMPLATE_REF')).toBe('引用自总控模板');
    expect(resolveRoleOriginLabel('TEMPLATE_CUSTOMIZED')).toBe('已本地定制');
    expect(resolveRoleOriginLabel('LOCAL')).toBe('自建角色');
  });

  it('三种标签两两不同，引用态与定制态不会混淆', () => {
    const labels = [
      resolveRoleOriginLabel('TEMPLATE_REF'),
      resolveRoleOriginLabel('TEMPLATE_CUSTOMIZED'),
      resolveRoleOriginLabel('LOCAL'),
    ];
    expect(new Set(labels).size).toBe(3);
  });

  it('取不到或后端新增取值时回落到兜底标签，不显示空白', () => {
    expect(resolveRoleOriginLabel(null)).toBe(UNKNOWN_ROLE_ORIGIN_LABEL);
    expect(resolveRoleOriginLabel(undefined)).toBe(UNKNOWN_ROLE_ORIGIN_LABEL);
    expect(resolveRoleOriginLabel('SOMETHING_NEW')).toBe(
      UNKNOWN_ROLE_ORIGIN_LABEL,
    );
  });

  it('标签颜色把引用态与定制态分开', () => {
    expect(resolveRoleOriginTagColor('TEMPLATE_REF')).not.toBe(
      resolveRoleOriginTagColor('TEMPLATE_CUSTOMIZED'),
    );
    expect(resolveRoleOriginTagColor('NOPE')).toBe('red');
  });

  it('每种来源态都有解释文案', () => {
    for (const origin of [
      'LOCAL',
      'TEMPLATE_CUSTOMIZED',
      'TEMPLATE_REF',
    ] as const) {
      expect(resolveRoleOriginDescription(origin).length).toBeGreaterThan(10);
    }
    expect(resolveRoleOriginDescription('NOPE')).toContain('还不认识');
  });

  it('角色状态映射中文标签', () => {
    expect(resolveRoleStatusLabel('ACTIVE')).toBe('在用');
    expect(resolveRoleStatusLabel('RETIRED')).toBe('已退役');
    expect(resolveRoleStatusLabel(null)).toBe('未知状态');
  });
});

describe('adoption → 采用按钮态', () => {
  const base = {
    adoptable: true,
    adoptBlockedReason: null,
    templateRetired: false,
  };

  it('未采用且可采用时可点击', () => {
    const state = evaluateAdoptAction({ ...base, adoption: 'NOT_ADOPTED' });
    expect(state.disabled).toBe(false);
    expect(state.text).toBe('采用');
    expect(state.reason).toBeUndefined();
  });

  it('已采用（引用态）置灰并写明是幂等命中，尽管后端 adoptable 仍为 true', () => {
    const state = evaluateAdoptAction({
      ...base,
      adoption: 'ADOPTED_REF',
      adoptable: true,
    });
    expect(state.disabled).toBe(true);
    expect(state.text).toBe('已采用（引用态）');
    expect(state.reason).toContain('幂等');
  });

  it('已采用（定制态）置灰并给出与引用态不同的文案', () => {
    const state = evaluateAdoptAction({
      ...base,
      adoption: 'ADOPTED_CUSTOMIZED',
      adoptable: true,
    });
    expect(state.disabled).toBe(true);
    expect(state.text).toBe('已采用（已本地定制）');
  });

  it('模板已退役时置灰并原样展示后端给出的阻断原因', () => {
    const state = evaluateAdoptAction({
      ...base,
      adoption: 'NOT_ADOPTED',
      adoptable: false,
      adoptBlockedReason: '该模板已退役，不能再采用（已引用的租户不受影响）',
      templateRetired: true,
    });
    expect(state.disabled).toBe(true);
    expect(state.reason).toBe(
      '该模板已退役，不能再采用（已引用的租户不受影响）',
    );
  });

  it('adoptable 为 false 时用后端原因为准，缺失时给兜底文案', () => {
    expect(
      evaluateAdoptAction({
        ...base,
        adoption: 'NOT_ADOPTED',
        adoptable: false,
        adoptBlockedReason:
          '本租户已有一个 code 为 teacher 的角色（来源：自建）',
      }).reason,
    ).toContain('本租户已有一个 code');
    expect(
      evaluateAdoptAction({
        ...base,
        adoption: 'NOT_ADOPTED',
        adoptable: false,
      }).reason,
    ).toBe('当前不可采用');
  });

  it('采用情况映射中文标签', () => {
    expect(resolveAdoptionLabel('NOT_ADOPTED')).toBe('未采用');
    expect(resolveAdoptionLabel('ADOPTED_REF')).toContain('跟随模板');
    expect(resolveAdoptionLabel('ADOPTED_CUSTOMIZED')).toContain('本地定制');
  });
});

describe('角色操作按钮可用性', () => {
  const activeRef = {
    builtin: false,
    customizable: true,
    resourceOrigin: 'TEMPLATE_REF',
    status: 'ACTIVE',
    templateCode: 'tpl.tenant-admin',
    templateMissing: false,
  } as const;

  it('在用且可定制的引用态角色可以改权限（需先确认脱离模板）', () => {
    expect(evaluateRoleActions(activeRef).changeResources.allowed).toBe(true);
  });

  it('已退役角色不可改权限、不可恢复默认、只可重启', () => {
    const actions = evaluateRoleActions({
      ...activeRef,
      resourceOrigin: 'TEMPLATE_CUSTOMIZED',
      status: 'RETIRED',
    });
    expect(actions.changeResources.allowed).toBe(false);
    expect(actions.changeResources.reason).toContain('先重启');
    expect(actions.restoreTemplate.allowed).toBe(false);
    expect(actions.restoreTemplate.reason).toContain('先重启');
    expect(actions.retire.allowed).toBe(false);
    expect(actions.revive.allowed).toBe(true);
  });

  it('不可定制角色（教师角色）任何情况下都不可改权限', () => {
    const actions = evaluateRoleActions({
      ...activeRef,
      customizable: false,
      resourceOrigin: 'TEMPLATE_CUSTOMIZED',
    });
    expect(actions.changeResources.allowed).toBe(false);
    expect(actions.changeResources.reason).toContain('不可定制');
  });

  it('内置角色不可退役，但可以改权限（内置不等于不可定制）', () => {
    const actions = evaluateRoleActions({ ...activeRef, builtin: true });
    expect(actions.retire.allowed).toBe(false);
    expect(actions.retire.reason).toContain('内置角色不可退役');
    expect(actions.changeResources.allowed).toBe(true);
  });

  it('自建角色没有总控默认可回，不能恢复模板', () => {
    const actions = evaluateRoleActions({
      ...activeRef,
      resourceOrigin: 'LOCAL',
      templateCode: null,
    });
    expect(actions.restoreTemplate.allowed).toBe(false);
    expect(actions.restoreTemplate.reason).toContain('自建角色');
    expect(actions.changeResources.allowed).toBe(true);
  });

  it('已是引用态的角色不能恢复默认，且原因是未发生变化', () => {
    const actions = evaluateRoleActions(activeRef);
    expect(actions.restoreTemplate.allowed).toBe(false);
    expect(actions.restoreTemplate.reason).toContain('已是引用态');
  });

  it('定制态角色可以恢复为总控默认', () => {
    const actions = evaluateRoleActions({
      ...activeRef,
      resourceOrigin: 'TEMPLATE_CUSTOMIZED',
    });
    expect(actions.restoreTemplate.allowed).toBe(true);
  });

  it('引用的模板行缺失时禁止改权限与恢复默认（fail-closed）', () => {
    const actions = evaluateRoleActions({
      ...activeRef,
      resourceOrigin: 'TEMPLATE_CUSTOMIZED',
      templateMissing: true,
    });
    expect(actions.changeResources.allowed).toBe(false);
    expect(actions.changeResources.reason).toContain('fail-closed');
    expect(actions.restoreTemplate.allowed).toBe(false);
    expect(actions.restoreTemplate.reason).toContain('空集');
  });

  it('在用角色不可重启', () => {
    const actions = evaluateRoleActions(activeRef);
    expect(actions.revive.allowed).toBe(false);
    expect(actions.revive.reason).toContain('未退役');
  });
});

describe('有效权限与本地权限的说明', () => {
  const referenced: RolePermissionFacts = {
    effectiveCodeSource: 'TEMPLATE_ALL_TENANT_CODES',
    effectiveCodeSourceNote:
      '跟随模板 tpl.tenant-admin：全部租户层码（随目录变化）',
    effectiveResourceCodes: ['a', 'b', 'c'],
    localResourceCodes: [],
    resourceOrigin: 'TEMPLATE_REF',
    status: 'ACTIVE',
    templateCode: 'tpl.tenant-admin',
    templateMissing: false,
  };

  it('引用态提示权限跟随模板并随目录变化自动生效', () => {
    const result = explainRolePermissions(referenced);
    expect(result.alert.type).toBe('info');
    expect(result.alert.title).toContain('权限跟随总控模板');
    expect(result.alert.title).toContain('随目录变化自动生效');
  });

  it('引用态本地码为空时写清本地无权限快照', () => {
    const result = explainRolePermissions(referenced);
    expect(result.localSummary).toContain('本地无权限快照');
    expect(result.localSummary).toContain('不落库');
  });

  it('引用态但本地仍保留历史快照时（迁移遗留）不谎称本地为空', () => {
    const result = explainRolePermissions({
      ...referenced,
      localResourceCodes: ['a', 'b'],
    });
    expect(result.localSummary).toContain('历史快照');
    expect(result.localSummary).toContain('不参与鉴权');
    expect(result.localSummary).not.toContain('本地无权限快照');
  });

  it('有效权限文案带上后端下发的来源说明与条数', () => {
    const result = explainRolePermissions(referenced);
    expect(result.effectiveSummary).toContain('全部租户层码（随目录变化）');
    expect(result.effectiveSummary).toContain('共 3 项');
  });

  it('模板缺失时给出 fail-closed 的人话告警而不是空列表', () => {
    const result = explainRolePermissions({
      ...referenced,
      effectiveCodeSource: 'EMPTY_TEMPLATE_MISSING',
      effectiveResourceCodes: [],
      templateMissing: true,
    });
    expect(result.alert.type).toBe('error');
    expect(result.alert.title).toContain('模板已不存在');
    expect(result.alert.description).toContain('空集');
    expect(result.emptyReason).toContain('fail-closed');
  });

  it('定制态提示改动不会被模板变化覆盖', () => {
    const result = explainRolePermissions({
      ...referenced,
      effectiveCodeSource: 'LOCAL',
      effectiveCodeSourceNote: '租户本地权限码',
      localResourceCodes: ['a'],
      resourceOrigin: 'TEMPLATE_CUSTOMIZED',
    });
    expect(result.alert.type).toBe('warning');
    expect(result.alert.description).toContain('模板变化不会覆盖');
    expect(result.localSummary).toContain('当前生效的就是这一套');
  });

  it('自建角色只讲本地清单，不提跟随模板', () => {
    const result = explainRolePermissions({
      ...referenced,
      effectiveCodeSource: 'LOCAL',
      effectiveCodeSourceNote: '租户本地权限码',
      localResourceCodes: ['a'],
      resourceOrigin: 'LOCAL',
      templateCode: null,
    });
    expect(result.alert.title).toBe('自建角色');
    expect(result.alert.description).toContain('与总控模板无关');
    expect(result.alert.description).not.toContain('跟随');
  });

  it('已退役角色说明有效权限恒为空且重启不恢复授予', () => {
    const result = explainRolePermissions({
      ...referenced,
      effectiveCodeSource: 'RETIRED',
      effectiveResourceCodes: [],
      status: 'RETIRED',
    });
    expect(result.alert.type).toBe('warning');
    expect(result.alert.description).toContain('重启不会恢复');
    expect(result.emptyReason).toContain('退役');
  });

  it('退役角色的告警优先展示后端给的退役说明', () => {
    const result = explainRolePermissions({
      ...referenced,
      effectiveResourceCodes: [],
      retiredNote: '该角色已于 2026-10-01 退役',
      status: 'RETIRED',
    });
    expect(result.alert.description).toBe('该角色已于 2026-10-01 退役');
  });

  it('无权限码但既非模板缺失也非退役时给出中性原因', () => {
    const result = explainRolePermissions({
      ...referenced,
      effectiveResourceCodes: [],
      resourceOrigin: 'LOCAL',
      templateCode: null,
    });
    expect(result.emptyReason).toBe('该角色当前没有任何有效权限码。');
    expect(result.alert.type).toBe('info');
  });

  it('有效权限非空时不产生空集原因', () => {
    expect(explainRolePermissions(referenced).emptyReason).toBeUndefined();
  });
});

describe('模板差异', () => {
  it('两个方向都为空时表述为与模板一致', () => {
    expect(isTemplateDiffEmpty({ added: [], removed: [] })).toBe(true);
    expect(describeTemplateDiff({ added: [], removed: [] })).toContain('一致');
  });

  it('区分"比模板多"与"比模板少"', () => {
    expect(describeTemplateDiff({ added: ['x'], removed: [] })).toContain(
      '多 1 个码',
    );
    expect(describeTemplateDiff({ added: [], removed: ['y', 'z'] })).toContain(
      '少 2 个码',
    );
    expect(describeTemplateDiff({ added: ['x'], removed: ['y'] })).toContain(
      '不会被模板变化覆盖',
    );
  });

  it('字段缺失时按空差异处理而不是抛错', () => {
    expect(isTemplateDiffEmpty(undefined)).toBe(true);
    expect(isTemplateDiffEmpty({})).toBe(true);
    expect(describeTemplateDiff(null)).toContain('一致');
  });
});

describe('错误码 → 用户提示文案', () => {
  it('模板不存在（10020）明确指这是平台侧问题而不是选错角色', () => {
    const error = describeRoleActionError(
      apiError(ErrorCode.ROLE_TEMPLATE_NOT_FOUND, '角色模板不存在：tpl.nope'),
    );
    expect(error.code).toBe(10_020);
    expect(error.kind).toBe('templateMissing');
    expect(error.message).toContain('平台侧');
    expect(error.message).toContain('不是选错了角色');
  });

  it('角色不存在（10011）提示刷新列表', () => {
    const error = describeRoleActionError(
      apiError(ErrorCode.ROLE_NOT_FOUND, '角色不存在：999999'),
    );
    expect(error.kind).toBe('notFound');
    expect(error.message).toContain('刷新');
  });

  it('同 code 异来源（10012）说明一个 code 不能指向两个角色', () => {
    const error = describeRoleActionError(
      apiError(ErrorCode.ROLE_CODE_ALREADY_EXISTS, '角色 code 已存在'),
    );
    expect(error.message).toContain('一个 code 不能指向两个角色');
  });

  it('90008 原样展示后端给出的可读原因，不吞掉', () => {
    const reason =
      '该角色仍有 2 个生效授予，不能退役：先撤销这些授予（退役会让被授予人静默失去权限）';
    const error = describeRoleActionError(
      apiError(ErrorCode.INVARIANT_VIOLATED, reason),
    );
    expect(error.kind).toBe('state');
    expect(error.message).toBe(reason);
    expect(error.rawMessage).toBe(reason);
  });

  it('90008 没带 msg 时退回一句通用说明而不是空白', () => {
    const error = describeRoleActionError(
      apiError(ErrorCode.INVARIANT_VIOLATED, ''),
    );
    expect(error.message).toContain('业务规则不满足');
  });

  it('无权限（403）提示缺哪个权限码', () => {
    const error = describeRoleActionError(
      apiError(ErrorCode.ACCESS_DENIED, '无权限'),
    );
    expect(error.kind).toBe('denied');
    expect(error.message).toContain('identity:role:manage');
  });

  it('未知业务码回落到后端 msg，再退到带码的兜底文案', () => {
    expect(
      describeRoleActionError(apiError(99_999, '后端给的原因')).message,
    ).toBe('后端给的原因');
    expect(describeRoleActionError(apiError(99_999, '')).message).toContain(
      '99999',
    );
  });

  it('取不到统一外壳（网络异常）时不显示英文或空白', () => {
    const error = describeRoleActionError(new Error('Network Error'));
    expect(error.kind).toBe('unknown');
    expect(error.message).toContain('网络异常');
  });
});

describe('采用结果文案', () => {
  it('新建与幂等命中给出不同文案', () => {
    expect(describeAdoptResult(true, 'tenant-admin')).toContain(
      '创建引用态角色',
    );
    expect(describeAdoptResult(false, 'tenant-admin')).toContain('幂等命中');
    expect(describeAdoptResult(false, 'tenant-admin')).toContain('没有新建');
  });
});

describe('权限勾选清单', () => {
  const catalog = [
    {
      code: 'identity',
      name: '身份与访问',
      permissionCode: null,
      children: [
        {
          code: 'identity.role',
          name: '角色管理',
          permissionCode: 'identity:role:read',
          tier: 'TENANT',
        },
        {
          code: 'identity.role.manage',
          name: '维护角色',
          permissionCode: 'identity:role:manage',
          tier: 'TENANT',
        },
        {
          code: 'platform.tenant',
          name: '租户运营',
          permissionCode: 'tenant:onboarding:manage',
          tier: 'PLATFORM',
        },
      ],
    },
  ];

  it('只收租户层码，平台层码不出现（勾了也必然被后端 10015 拒掉）', () => {
    const options = buildPermissionOptions({
      catalog,
      rolePermissions: [],
      selected: [],
    });
    expect(options.map((item) => item.value)).toEqual([
      'identity:role:read',
      'identity:role:manage',
    ]);
    expect(
      options.some((item) => item.value === 'tenant:onboarding:manage'),
    ).toBe(false);
  });

  it('目录里查不到的已绑码照样列出来并标记', () => {
    const options = buildPermissionOptions({
      catalog,
      rolePermissions: [
        {
          groupName: null,
          missingInCatalog: true,
          nodeName: 'staff:employee:list',
          permissionCode: 'staff:employee:list',
        },
      ],
      selected: [],
    });
    const missing = options.find(
      (item) => item.value === 'staff:employee:list',
    );
    expect(missing?.missingInCatalog).toBe(true);
    expect(missing?.group).toBe(UNKNOWN_CODE_GROUP);
  });

  it('当前勾选里多出来的码也不丢（全量替换下丢了等于删权限）', () => {
    const options = buildPermissionOptions({
      catalog,
      rolePermissions: [],
      selected: ['ghost:code:read'],
    });
    const ghost = options.find((item) => item.value === 'ghost:code:read');
    expect(ghost?.missingInCatalog).toBe(true);
    expect(ghost?.label).toBe('ghost:code:read');
  });

  it('目录已有该码时以后端标记为准（不重复出现）', () => {
    const options = buildPermissionOptions({
      catalog,
      rolePermissions: [
        {
          groupName: '身份与访问',
          missingInCatalog: true,
          nodeName: '角色管理',
          permissionCode: 'identity:role:read',
        },
      ],
      selected: ['identity:role:read'],
    });
    const matches = options.filter(
      (item) => item.value === 'identity:role:read',
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.missingInCatalog).toBe(true);
  });

  it('输出顺序稳定（按分组、展示名、码）', () => {
    const options = buildPermissionOptions({
      catalog,
      rolePermissions: [],
      selected: [],
    });
    // 「角色管理」< 「维护角色」（按展示名），同组内顺序可预期
    expect(options.map((item) => item.group)).toEqual([
      '身份与访问',
      '身份与访问',
    ]);
    expect(options.map((item) => item.label)).toEqual(['角色管理', '维护角色']);
  });

  it('分组聚合保留全部分组', () => {
    const groups = groupPermissionOptions(
      buildPermissionOptions({
        catalog,
        rolePermissions: [
          {
            groupName: null,
            missingInCatalog: true,
            nodeName: 'x',
            permissionCode: 'x:y:z',
          },
        ],
        selected: [],
      }),
    );
    expect(groups.map((item) => item.group)).toContain(UNKNOWN_CODE_GROUP);
    expect(groups.map((item) => item.group)).toContain('身份与访问');
  });

  it('空目录与空角色不报错', () => {
    expect(
      buildPermissionOptions({
        catalog: [],
        rolePermissions: [],
        selected: [],
      }),
    ).toEqual([]);
  });
});
