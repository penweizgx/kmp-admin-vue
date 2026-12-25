import type { PermissionResource } from './permission-utils';

import { describe, expect, it } from 'vitest';

import {
  ALLOWED_PARENT_TYPES,
  buildResourceTree,
  findAncestorChain,
  isFieldRequired,
  isFieldVisible,
  isValidPermissionCode,
  isValidResourceCode,
} from './permission-utils';

/** 造一个节点（只填被测字段关心的部分，其余给默认值） */
function node(
  code: string,
  overrides: Partial<PermissionResource> = {},
): PermissionResource {
  return {
    code,
    type: 'MENU',
    parentCode: null,
    name: code,
    icon: null,
    route: null,
    component: null,
    visible: true,
    sort: 0,
    permissionCode: null,
    tier: 'TENANT',
    ...overrides,
  };
}

describe('资源标识与权限码的格式校验', () => {
  it('点分小写路径合法，单段或含冒号非法', () => {
    expect(isValidResourceCode('attendance.rollcall.page')).toBe(true);
    expect(isValidResourceCode('staff.employee.create')).toBe(true);
    expect(isValidResourceCode('staff')).toBe(false);
    expect(isValidResourceCode('staff:employee')).toBe(false);
    expect(isValidResourceCode('Staff.Employee')).toBe(false);
    expect(isValidResourceCode('staff..employee')).toBe(false);
  });

  it('三段式权限码合法，段内允许连字符（后端实际形态）', () => {
    expect(isValidPermissionCode('staff:employee:list')).toBe(true);
    expect(isValidPermissionCode('staff:employee:assign-teaching')).toBe(true);
    expect(isValidPermissionCode('org:clazz:open')).toBe(true);
    expect(isValidPermissionCode('staff:employee')).toBe(false);
    expect(isValidPermissionCode('staff:employee:list:extra')).toBe(false);
    expect(isValidPermissionCode('staff:employee:')).toBe(false);
    expect(isValidPermissionCode('staff:employee:LIST')).toBe(false);
  });
});

describe('扁平清单组树', () => {
  it('按 parentCode 挂载，目录→菜单→按钮三层', () => {
    const tree = buildResourceTree([
      node('staff', { type: 'DIRECTORY' }),
      node('staff.employee', { parentCode: 'staff' }),
      node('staff.employee.create', {
        parentCode: 'staff.employee',
        type: 'BUTTON',
      }),
    ]);

    expect(tree).toHaveLength(1);
    expect(tree[0]?.code).toBe('staff');
    expect(tree[0]?.children?.[0]?.code).toBe('staff.employee');
    expect(tree[0]?.children?.[0]?.children?.[0]?.code).toBe(
      'staff.employee.create',
    );
  });

  it('孤儿节点挂到根上而不是被丢掉', () => {
    // 父节点不在清单里（权限过滤、或清单不全）：丢掉会让这个节点在前端"消失"，
    // 而后端仍认为它存在——改删都会成功，用户却看不到它。
    const tree = buildResourceTree([
      node('orphan', { parentCode: 'not-in-list' }),
    ]);

    expect(tree).toHaveLength(1);
    expect(tree[0]?.code).toBe('orphan');
    expect(tree[0]?.parentCode).toBe('not-in-list');
  });

  it('按 sort 升序、同 sort 按 code 字典序，保证渲染顺序稳定', () => {
    const tree = buildResourceTree([
      node('b', { sort: 20 }),
      node('a', { sort: 10 }),
      node('c', { sort: 10 }),
    ]);

    expect(tree.map((item) => item.code)).toEqual(['a', 'c', 'b']);
  });

  it('子节点同样参与排序', () => {
    const tree = buildResourceTree([
      node('root', { type: 'DIRECTORY', sort: 1 }),
      node('root.z', { parentCode: 'root', sort: 2 }),
      node('root.a', { parentCode: 'root', sort: 1 }),
    ]);

    expect(tree[0]?.children?.map((item) => item.code)).toEqual([
      'root.a',
      'root.z',
    ]);
  });

  it('不修改传入的清单（组树是纯函数）', () => {
    const input = [node('root', { type: 'DIRECTORY' })];
    buildResourceTree(input);

    expect(input[0]?.children).toBeUndefined();
  });

  it('空清单返回空数组', () => {
    expect(buildResourceTree([])).toEqual([]);
  });
});

describe('祖先链', () => {
  it('从根到自身', () => {
    const list = [
      node('staff', { type: 'DIRECTORY' }),
      node('staff.employee', { parentCode: 'staff' }),
      node('staff.employee.create', {
        parentCode: 'staff.employee',
        type: 'BUTTON',
      }),
    ];

    expect(findAncestorChain(list, 'staff.employee.create')).toEqual([
      'staff',
      'staff.employee',
      'staff.employee.create',
    ]);
  });

  it('根节点只有自己', () => {
    expect(findAncestorChain([node('staff')], 'staff')).toEqual(['staff']);
  });

  it('找不到的 code 返回空数组', () => {
    expect(findAncestorChain([node('staff')], 'nope')).toEqual([]);
  });

  it('parentCode 成环时不死循环', () => {
    // 后端应当拦住环，但前端不该因为一份坏数据把页面挂死
    const list = [
      node('a', { parentCode: 'b' }),
      node('b', { parentCode: 'a' }),
    ];

    expect(findAncestorChain(list, 'a').length).toBeLessThanOrEqual(3);
  });
});

describe('类型与字段的联动规则', () => {
  it('菜单可挂目录或菜单，按钮只能挂菜单', () => {
    expect(ALLOWED_PARENT_TYPES.MENU).toEqual(['DIRECTORY', 'MENU']);
    expect(ALLOWED_PARENT_TYPES.DIRECTORY).toEqual(['DIRECTORY']);
    expect(ALLOWED_PARENT_TYPES.BUTTON).toEqual(['MENU']);
  });

  it('route/component 只有 MENU 可见且必填', () => {
    for (const field of ['route', 'component'] as const) {
      expect(isFieldVisible('MENU', field)).toBe(true);
      expect(isFieldRequired('MENU', field)).toBe(true);
      expect(isFieldVisible('DIRECTORY', field)).toBe(false);
      expect(isFieldVisible('BUTTON', field)).toBe(false);
    }
  });

  it('permissionCode 对目录隐藏，对按钮必填、对菜单可选', () => {
    expect(isFieldVisible('DIRECTORY', 'permissionCode')).toBe(false);
    expect(isFieldVisible('MENU', 'permissionCode')).toBe(true);
    expect(isFieldRequired('MENU', 'permissionCode')).toBe(false);
    expect(isFieldVisible('BUTTON', 'permissionCode')).toBe(true);
    expect(isFieldRequired('BUTTON', 'permissionCode')).toBe(true);
  });
});
