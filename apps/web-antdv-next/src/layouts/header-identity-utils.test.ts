import type { TenantWorkspace } from '@vben/stores';

import { describe, expect, it } from 'vitest';

import {
  resolveAccountDisplayName,
  resolveInstitutionNodeName,
  workspaceIdentity,
} from './header-identity-utils';

const platformAdminLabel = '平台管理员';

function buildWorkspace(
  partial: Partial<TenantWorkspace> = {},
): TenantWorkspace {
  return { tenantId: '1000001', ...partial };
}

describe('resolveInstitutionNodeName', () => {
  it('使用机构名称，所属单位单独展示', () => {
    expect(
      resolveInstitutionNodeName(
        buildWorkspace({ tenantName: ' 演示学校 ', unitName: '城东校区' }),
      ),
    ).toBe('演示学校');
  });

  it('机构名称缺失时使用机构编号', () => {
    expect(resolveInstitutionNodeName(buildWorkspace())).toBe('1000001');
    expect(resolveInstitutionNodeName(null)).toBe('');
  });
});

describe('workspaceIdentity', () => {
  it('有员工关系的平台账号显示当前机构的员工身份和归属', () => {
    expect(
      workspaceIdentity(
        buildWorkspace({
          employeeName: ' 李老师 ',
          platformAdmin: true,
          unitName: ' 城东校区 ',
        }),
        platformAdminLabel,
      ),
    ).toEqual({ name: '李老师', unitName: '城东校区' });
  });

  it('没有员工关系的平台账号显示平台身份', () => {
    expect(
      workspaceIdentity(
        buildWorkspace({ platformAdmin: true }),
        platformAdminLabel,
      ),
    ).toEqual({ name: platformAdminLabel, unitName: '' });
  });
});

describe('resolveAccountDisplayName', () => {
  it('有员工关系时显示员工姓名（优先于手机号）', () => {
    expect(
      resolveAccountDisplayName({
        employeeName: '李老师',
        maskedPhone: '139****3333',
        platformAdmin: false,
        platformAdminLabel,
      }),
    ).toBe('李老师');
  });

  it('平台管理员没有员工身份时显示平台管理员，不把手机号当姓名', () => {
    expect(
      resolveAccountDisplayName({
        employeeName: null,
        maskedPhone: '139****4444',
        platformAdmin: true,
        platformAdminLabel,
      }),
    ).toBe(platformAdminLabel);
  });

  it('普通账号没有员工身份时回落到脱敏手机号', () => {
    expect(
      resolveAccountDisplayName({
        employeeName: '  ',
        maskedPhone: '139****3333',
        platformAdmin: false,
        platformAdminLabel,
      }),
    ).toBe('139****3333');
  });

  it('字段全缺省时返回空串，不渲染空白的姓名行', () => {
    expect(
      resolveAccountDisplayName({
        platformAdmin: false,
        platformAdminLabel,
      }),
    ).toBe('');
  });
});
