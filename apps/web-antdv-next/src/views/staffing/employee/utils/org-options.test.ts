import { describe, expect, it } from 'vitest';

import type { OrgNodeLike } from './org-options';

import {
  hasOption,
  normalizeDepartmentIds,
  shouldClearDepartmentsOnUnitChange,
  toDepartmentOptions,
  toUnitOptions,
} from './org-options';

/**
 * 组织节点 → 下拉选项的纯逻辑用例。
 *
 * 这里守的是两件容易"静默出错"的事：
 *
 * 1. **类型过滤**：不传 `parentId` 回的是顶层单位（HQ / CAMPUS），传了回的是部门。
 *    两个取值域本不重叠，但接口没把"这是哪一种"写进参数——一旦后端放开分层，
 *    把 HQ / CAMPUS 混进"部门多选"就是一次静默的数据错误，因此显式过滤。
 * 2. **展示回退链**：`fullPath`（含祖先链）→ `name`；`nodeTypeName` 缺失时也不能
 *    渲染出 `undefined`。
 */

function node(overrides: Partial<OrgNodeLike> = {}): OrgNodeLike {
  return {
    fullPath: null,
    name: '城北幼儿园',
    nodeId: '100000900002',
    nodeType: 'CAMPUS',
    nodeTypeName: '校区',
    ...overrides,
  };
}

describe('组织节点选项：单位与部门', () => {
  it('顶层单位：HQ 与 CAMPUS 都收，DEPARTMENT 被剔除', () => {
    const options = toUnitOptions([
      node({ nodeId: '1', nodeType: 'HQ', nodeTypeName: '总部' }),
      node({ nodeId: '2', nodeType: 'CAMPUS' }),
      node({ nodeId: '3', nodeType: 'DEPARTMENT', nodeTypeName: '部门' }),
    ]);
    expect(options.map((item) => item.nodeId)).toEqual(['1', '2']);
    expect(options.map((item) => item.nodeTypeName)).toEqual(['总部', '校区']);
  });

  it('部门：只保留 DEPARTMENT（HQ / CAMPUS 混进来也不收）', () => {
    const options = toDepartmentOptions([
      node({ nodeId: '9', nodeType: 'DEPARTMENT', nodeTypeName: '部门' }),
      node({ nodeId: '1', nodeType: 'HQ' }),
      node({ nodeId: '2', nodeType: 'CAMPUS' }),
    ]);
    expect(options.map((item) => item.nodeId)).toEqual(['9']);
  });

  it('空 / 未定义清单回空数组（不是异常，界面走空态）', () => {
    expect(toUnitOptions([])).toEqual([]);
    expect(toUnitOptions(undefined)).toEqual([]);
    expect(toDepartmentOptions([])).toEqual([]);
    expect(toDepartmentOptions(undefined)).toEqual([]);
  });

  it('展示名回退：fullPath 优先，缺失时退回 name', () => {
    const [withPath] = toUnitOptions([
      node({ fullPath: '演示幼儿园/城北幼儿园', name: '城北幼儿园' }),
    ]);
    expect(withPath?.label).toBe('演示幼儿园/城北幼儿园');
    const [noPath] = toUnitOptions([node({ fullPath: null })]);
    expect(noPath?.label).toBe('城北幼儿园');
    const [emptyPath] = toUnitOptions([node({ fullPath: '' })]);
    expect(emptyPath?.label).toBe('城北幼儿园');
  });

  it('nodeTypeName 缺失时用占位名而不是 undefined', () => {
    const [option] = toUnitOptions([node({ nodeTypeName: undefined })]);
    expect(option?.nodeTypeName).toBe('节点');
    expect(option?.nodeTypeName).not.toContain('undefined');
  });

  it('hasOption：命中 / 未命中 / 空值', () => {
    const options = toUnitOptions([node({ nodeId: '1' })]);
    expect(hasOption(options, '1')).toBe(true);
    expect(hasOption(options, '2')).toBe(false);
    expect(hasOption(options, null)).toBe(false);
    expect(hasOption(options, undefined)).toBe(false);
    expect(hasOption(options, '')).toBe(false);
  });

  it('normalizeDepartmentIds：去重、去空、保序', () => {
    expect(normalizeDepartmentIds(['2', '1', '2', '', '  ', '1'])).toEqual([
      '2',
      '1',
    ]);
    expect(normalizeDepartmentIds([])).toEqual([]);
    expect(normalizeDepartmentIds(undefined)).toEqual([]);
    expect(normalizeDepartmentIds([' 3 ', '3'])).toEqual(['3']);
  });

  /**
   * 真机自测抓到过的那条缺陷（PLAN §6.6 D6）的回归护栏。
   *
   * 场景：部门挂载弹窗打开时先把"当前挂载"回填进 v-model，随后 `DepartmentSelect`
   * 首次挂载、`immediate` 回调立刻执行。此时若"已选非空就清空"，回填会被当场清掉，
   * 用户什么都不点、一按保存就摘掉了全部部门（后端是整体替换语义，空数组 = 全摘）。
   */
  it('单位变化时的清空判定：首次挂载绝不清空（防"打开弹窗即全摘"）', () => {
    // 首次挂载：父级已回填当前挂载 ⇒ 必须保留
    expect(shouldClearDepartmentsOnUnitChange(undefined, 'u1', 1)).toBe(false);
    // 单位从空变成第一个值：此刻选择本就是空的（或由父级回填）⇒ 不清
    expect(shouldClearDepartmentsOnUnitChange(null, 'u1', 1)).toBe(false);
    // 同一单位重复触发（权限码到齐 / 点"重载"）⇒ 不清
    expect(shouldClearDepartmentsOnUnitChange('u1', 'u1', 1)).toBe(false);
  });

  it('单位变化时的清空判定：换单位才清，且只在已选非空时清', () => {
    // 真的换了单位 ⇒ 清（原有挂载一定不属于新单位）
    expect(shouldClearDepartmentsOnUnitChange('u1', 'u2', 1)).toBe(true);
    expect(shouldClearDepartmentsOnUnitChange('u1', null, 1)).toBe(true);
    expect(shouldClearDepartmentsOnUnitChange('u1', undefined, 1)).toBe(true);
    // 已选为空时没有任何东西可清（也不需要清）
    expect(shouldClearDepartmentsOnUnitChange('u1', 'u2', 0)).toBe(false);
    // 从未生效过单位 ⇒ 不是"换"，不清
    expect(shouldClearDepartmentsOnUnitChange(null, 'u2', 1)).toBe(false);
  });
});
