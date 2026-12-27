import { describe, expect, it } from 'vitest';

import {
  buildDemoLoginCredentials,
  getDemoLanguageEntries,
  normalizeDemoConfig,
} from './demo-accounts';

describe('demo-accounts', () => {
  it('returns null when demo mode is disabled or missing', () => {
    expect(normalizeDemoConfig(null)).toBeNull();
    expect(normalizeDemoConfig(undefined)).toBeNull();
    expect(
      normalizeDemoConfig({
        accounts: [
          {
            code: 'tenant-admin',
            employeeName: '系统管理员',
            password: 'KmpDemo123!',
            phone: '13010000000',
            roleName: '租户管理员',
          },
        ],
        enabled: false,
      }),
    ).toBeNull();
  });

  it('keeps valid demo accounts and filters incomplete entries when enabled', () => {
    const config = normalizeDemoConfig({
      accounts: [
        {
          code: 'tenant-admin',
          employeeName: '系统管理员',
          password: 'KmpDemo123!',
          phone: '13010000000',
          roleName: '租户管理员',
          scope: '总部',
        },
        {
          code: 'broken-no-password',
          employeeName: '无效账号',
          password: '',
          phone: '13090000099',
          roleName: '无效',
        },
      ],
      enabled: true,
    });

    expect(config).toEqual({
      accounts: [
        {
          code: 'tenant-admin',
          employeeName: '系统管理员',
          password: 'KmpDemo123!',
          phone: '13010000000',
          roleName: '租户管理员',
          scope: '总部',
        },
      ],
      enabled: true,
    });
  });

  it('builds trimmed login credentials from a demo account', () => {
    expect(
      buildDemoLoginCredentials({
        password: 'KmpDemo123!',
        phone: ' 13010000000 ',
      }),
    ).toEqual({
      password: 'KmpDemo123!',
      phone: '13010000000',
    });
  });

  it('builds language demo site entries and marks current tenant', () => {
    const entries = getDemoLanguageEntries('1000001');
    expect(entries).toEqual([
      {
        current: false,
        href: 'https://td1000003.doixiao.com',
        label: '简体中文',
        locale: 'zh-CN',
        tenantId: '1000003',
      },
      {
        current: true,
        href: 'https://td1000001.doixiao.com',
        label: 'English',
        locale: 'en-US',
        tenantId: '1000001',
      },
      {
        current: false,
        href: 'https://td1000002.doixiao.com',
        label: '한국어',
        locale: 'ko-KR',
        tenantId: '1000002',
      },
    ]);

    expect(getDemoLanguageEntries(null).every((item) => !item.current)).toBe(
      true,
    );
  });
});
