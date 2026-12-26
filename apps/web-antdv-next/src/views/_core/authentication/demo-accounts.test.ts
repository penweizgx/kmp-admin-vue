import { describe, expect, it } from 'vitest';

import {
  buildDemoLoginCredentials,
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
});
