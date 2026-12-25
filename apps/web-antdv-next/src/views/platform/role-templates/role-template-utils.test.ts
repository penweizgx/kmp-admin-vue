import type { PermissionResource } from '#/api/permission-utils';
import type { PlatformRoleTemplateView } from '#/api/platform';

import { describe, expect, it } from 'vitest';

import {
  buildDefinePayload,
  buildRevisePayload,
  buildTierCodeOptions,
  canRetireRoleTemplate,
  canReviveRoleTemplate,
  createReviseFormState,
  createRoleTemplateFormState,
  describeRoleTemplateError,
  groupRoleTemplateCodeOptions,
  isCodeSetEditable,
  isSameCodeSet,
  resolveCodeSetKindLabel,
  resolveSourceLabel,
  resolveStatusLabel,
  resolveTierLabel,
} from './role-template-utils';

/**
 * 基础角色纯逻辑用例
 *
 * 覆盖四类"错了不会报错、只会静默做错事"的判定：
 * 1. 按层级过滤权限码（跨层码后端必拒，前端不该让用户选到）；
 * 2. 码集合可编辑性（内置 / ALL_TENANT_CODES 不能改）；
 * 3. 修订请求体"没改就不传"（全量替换语义下传空数组＝把权限全删了）；
 * 4. 403 的含义（不是平台管理员，而不是"没有数据"）。
 */

function resource(
  partial: Partial<PermissionResource> & { code: string },
): PermissionResource {
  return {
    type: 'MENU',
    parentCode: null,
    name: partial.code,
    icon: null,
    route: null,
    component: null,
    visible: true,
    sort: 0,
    permissionCode: null,
    tier: 'TENANT',
    ...partial,
  };
}

/** 老数据：没有 tier 字段 ⇒ 按租户层处理（模拟后端尚未回填 tier 的历史节点）。 */
const legacyNode: PermissionResource = resource({
  code: 'legacy.menu',
  name: '历史菜单',
  permissionCode: 'legacy:read',
});
delete (legacyNode as Partial<PermissionResource>).tier;

const catalog: PermissionResource[] = [
  // 租户层：目录 → 菜单 → 按钮（按钮的顶层分组应上溯到目录名）
  resource({ code: 'sys', type: 'DIRECTORY', name: '系统管理' }),
  resource({
    code: 'sys.user',
    parentCode: 'sys',
    name: '用户管理',
    permissionCode: 'identity:user:read',
  }),
  resource({
    code: 'sys.user.create',
    type: 'BUTTON',
    parentCode: 'sys.user',
    name: '新增用户',
    permissionCode: 'identity:user:create',
  }),
  // 平台层：同名前缀但 tier 不同，必须被租户层选项过滤掉
  resource({ code: 'plat', type: 'DIRECTORY', name: '平台管理', tier: 'PLATFORM' }),
  resource({
    code: 'plat.tenant',
    parentCode: 'plat',
    name: '租户清单',
    permissionCode: 'platform:tenant:list',
    tier: 'PLATFORM',
  }),
  // 目录节点不承载权限码
  resource({ code: 'sys.config', parentCode: 'sys', name: '配置' }),
  legacyNode,
];

function view(partial: Partial<PlatformRoleTemplateView>): PlatformRoleTemplateView {
  return {
    codeSetKind: 'EXPLICIT',
    codeSetSource: 'DECLARED',
    codeSetSourceNote: '显式声明',
    description: null,
    isAssignable: true,
    name: '租户管理员',
    permissions: [],
    roleCode: 'tenant-admin',
    source: 'MANUAL',
    status: 'ACTIVE',
    templateCode: 'tpl.tenant-admin',
    tenantCustomizable: true,
    tenantUsable: true,
    tier: 'TENANT',
    ...partial,
  };
}

describe('基础角色的标签映射', () => {
  it('层级 / 状态 / 来源 / 码集合形态按契约输出中文', () => {
    expect(resolveTierLabel('PLATFORM')).toBe('平台层');
    expect(resolveTierLabel('TENANT')).toBe('租户层');
    expect(resolveStatusLabel('ACTIVE')).toBe('启用');
    expect(resolveStatusLabel('RETIRED')).toBe('已退役');
    expect(resolveSourceLabel('BUILTIN')).toBe('内置');
    expect(resolveSourceLabel('MANUAL')).toBe('手工定义');
    expect(resolveCodeSetKindLabel('ALL_TENANT_CODES')).toBe('全部租户层码');
    expect(resolveCodeSetKindLabel('EXPLICIT')).toBe('显式清单');
  });
});

describe('按层级构造可选权限码', () => {
  it('租户层模板只出现租户层码，并按最顶层目录分组', () => {
    const options = buildTierCodeOptions(catalog, 'TENANT');

    // 排序口径：分组（历史菜单 < 系统管理）→ 展示名 → 码
    expect(options.map((option) => option.code)).toEqual([
      'legacy:read',
      'identity:user:create',
      'identity:user:read',
    ]);
    const byCode = new Map(options.map((option) => [option.code, option]));
    expect(byCode.get('identity:user:read')?.group).toBe('系统管理');
    // 按钮节点上溯两级到目录，而不是停在菜单名
    expect(byCode.get('identity:user:create')?.group).toBe('系统管理');
    expect(byCode.get('legacy:read')?.missingInCatalog).toBe(false);
  });

  it('平台层模板只出现平台层码', () => {
    const options = buildTierCodeOptions(catalog, 'PLATFORM');
    expect(options.map((option) => option.code)).toEqual([
      'platform:tenant:list',
    ]);
  });

  it('已选但不在目录里的码仍出现在选项里，并标记 missingInCatalog', () => {
    const options = buildTierCodeOptions(catalog, 'TENANT', [
      'identity:user:read',
      'retired:code',
    ]);
    const missing = options.find((option) => option.code === 'retired:code');
    expect(missing).toMatchObject({
      missingInCatalog: true,
      group: '不在资源目录内',
      label: 'retired:code',
    });
    // 已在目录里的码不会被重复补一条
    expect(
      options.filter((option) => option.code === 'identity:user:read'),
    ).toHaveLength(1);
  });

  it('分组结果按分组名排序', () => {
    const groups = groupRoleTemplateCodeOptions(
      buildTierCodeOptions(catalog, 'TENANT'),
    );
    expect(groups.map((item) => item.group)).toEqual(
      [...groups.map((item) => item.group)].toSorted((a, b) =>
        a.localeCompare(b, 'zh-Hans-CN'),
      ),
    );
  });
});

describe('码集合可编辑性', () => {
  it('只有手工定义的显式清单可以改码集合', () => {
    expect(isCodeSetEditable(view({ codeSetKind: 'EXPLICIT', source: 'MANUAL' }))).toBe(true);
    expect(isCodeSetEditable(view({ codeSetKind: 'EXPLICIT', source: 'BUILTIN' }))).toBe(false);
    expect(
      isCodeSetEditable(view({ codeSetKind: 'ALL_TENANT_CODES', source: 'MANUAL' })),
    ).toBe(false);
  });

  it('退役 / 重启按钮只在对立状态可用', () => {
    expect(canRetireRoleTemplate({ status: 'ACTIVE' })).toBe(true);
    expect(canRetireRoleTemplate({ status: 'RETIRED' })).toBe(false);
    expect(canReviveRoleTemplate({ status: 'RETIRED' })).toBe(true);
    expect(canReviveRoleTemplate({ status: 'ACTIVE' })).toBe(false);
  });
});

describe('修订时判断码集合是否真的改了', () => {
  it('忽略顺序与重复', () => {
    expect(isSameCodeSet(['a', 'b', 'a'], ['b', 'a'])).toBe(true);
    expect(isSameCodeSet(['a'], ['a', 'b'])).toBe(false);
  });

  it('没改时 resourceCodes 传 null（不能传空数组）', () => {
    const target = view({
      permissions: [
        {
          groupName: '系统管理',
          missingInCatalog: false,
          nodeName: '用户管理',
          nodePath: '系统管理 / 用户管理',
          permissionCode: 'identity:user:read',
        },
      ],
    });
    const form = createReviseFormState(target);
    const payload = buildRevisePayload(target, form, {
      codeSetChanged: false,
      codeSetEditable: true,
    });
    expect(payload.resourceCodes).toBeNull();
    expect(payload.retainedCodes).toBeNull();
    expect(payload.templateCode).toBe('tpl.tenant-admin');
  });

  it('可编辑且改过时提交去重后的码集合', () => {
    const target = view({});
    const form = { ...createReviseFormState(target), resourceCodes: ['b', 'a', 'b'] };
    const payload = buildRevisePayload(target, form, {
      codeSetChanged: true,
      codeSetEditable: true,
    });
    expect(payload.resourceCodes).toEqual(['b', 'a']);
  });

  it('不可编辑时即使勾选变了也传 null', () => {
    const target = view({ codeSetKind: 'ALL_TENANT_CODES', source: 'MANUAL' });
    const form = { ...createReviseFormState(target), resourceCodes: ['x'] };
    const payload = buildRevisePayload(target, form, {
      codeSetChanged: true,
      codeSetEditable: false,
    });
    expect(payload.resourceCodes).toBeNull();
  });
});

describe('定义请求体', () => {
  it('裁剪空白、码集合去重，并显式传空 retainedCodes', () => {
    const form = {
      ...createRoleTemplateFormState(),
      templateCode: ' tpl.a ',
      roleCode: ' role-a ',
      name: ' 角色 A ',
      description: '   ',
      resourceCodes: ['identity:user:read', 'identity:user:read'],
    };
    expect(buildDefinePayload(form)).toEqual({
      description: null,
      isAssignable: true,
      name: '角色 A',
      resourceCodes: ['identity:user:read'],
      retainedCodes: [],
      roleCode: 'role-a',
      tenantCustomizable: true,
      tenantUsable: true,
      templateCode: 'tpl.a',
      tier: 'TENANT',
    });
  });
});

describe('错误归一', () => {
  it('403 归为「不是平台管理员」而不是空数据', () => {
    const described = describeRoleTemplateError({
      response: { data: { code: 403, msg: 'Access Denied' } },
    });
    expect(described).toMatchObject({
      code: 403,
      kind: 'forbidden',
      message: '当前账号不是平台管理员',
    });
  });

  it('拿不到响应体时归为网络错误', () => {
    expect(describeRoleTemplateError(new Error('timeout')).kind).toBe('network');
  });

  it('其它业务失败优先展示后端 msg', () => {
    const described = describeRoleTemplateError({
      response: { data: { code: 19998, msg: '跨层权限码不被允许' } },
    });
    expect(described).toMatchObject({
      code: 19998,
      kind: 'business',
      message: '跨层权限码不被允许',
    });
  });
});
