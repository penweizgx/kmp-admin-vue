import { describe, expect, it } from 'vitest';

import {
  getTenantBadgeInitial,
  normalizeTenantConfig,
  resolveLoginPageLocale,
  resolveSupportedTenantLocale,
} from './tenant-config';

describe('tenant-config helpers', () => {
  it('returns null when neither tenant identity nor enabled demo config is present', () => {
    expect(normalizeTenantConfig(null)).toBeNull();
    expect(normalizeTenantConfig(undefined)).toBeNull();
    expect(
      normalizeTenantConfig({ tenantId: '', tenantName: 'Test' }),
    ).toBeNull();
    expect(
      normalizeTenantConfig({
        demo: { accounts: [], enabled: false },
        tenantId: '1000001',
        tenantName: '   ',
      }),
    ).toBeNull();
  });

  it('normalizes valid tenant config fields along with nested demo config', () => {
    expect(
      normalizeTenantConfig({
        branding: { primaryColor: '#2563eb' },
        defaultLocale: ' en-US ',
        demo: {
          accounts: [
            {
              code: 'tenant-admin',
              employeeName: 'Alex Mercer',
              password: 'KmpDemo123!',
              phone: '13910010001',
              roleName: 'Tenant Admin',
              scope: 'Headquarters',
            },
          ],
          enabled: true,
        },
        logoUrl: ' https://cdn.example.com/logo.png ',
        tenantId: '1000001',
        tenantName: ' BrightStar Early Learning Group ',
        welcomeSubtitle: ' Sign in to continue ',
        welcomeTitle: ' Welcome ',
      }),
    ).toEqual({
      branding: { primaryColor: '#2563eb' },
      defaultLocale: 'en-US',
      demo: {
        accounts: [
          {
            code: 'tenant-admin',
            employeeName: 'Alex Mercer',
            password: 'KmpDemo123!',
            phone: '13910010001',
            roleName: 'Tenant Admin',
            scope: 'Headquarters',
          },
        ],
        enabled: true,
      },
      logoUrl: 'https://cdn.example.com/logo.png',
      tenantId: '1000001',
      tenantName: 'BrightStar Early Learning Group',
      welcomeSubtitle: 'Sign in to continue',
      welcomeTitle: 'Welcome',
    });
  });

  it('keeps demo-only config when no tenant subdomain identity is returned', () => {
    expect(
      normalizeTenantConfig({
        demo: {
          accounts: [
            {
              code: 'tenant-admin',
              employeeName: '系统管理员',
              password: 'KmpDemo123!',
              phone: '13010000000',
              roleName: '租户管理员',
            },
          ],
          enabled: true,
        },
      }),
    ).toEqual({
      branding: null,
      defaultLocale: null,
      demo: {
        accounts: [
          {
            code: 'tenant-admin',
            employeeName: '系统管理员',
            password: 'KmpDemo123!',
            phone: '13010000000',
            roleName: '租户管理员',
          },
        ],
        enabled: true,
      },
      logoUrl: null,
      tenantId: null,
      tenantName: null,
      welcomeSubtitle: null,
      welcomeTitle: null,
    });
  });

  it('maps supported BCP-47 locales and ignores unsupported locales', () => {
    expect(resolveSupportedTenantLocale('zh-CN')).toBe('zh-CN');
    expect(resolveSupportedTenantLocale('zh_Hans')).toBe('zh-CN');
    expect(resolveSupportedTenantLocale('en-US')).toBe('en-US');
    expect(resolveSupportedTenantLocale('en')).toBe('en-US');
    expect(resolveSupportedTenantLocale('ko-KR')).toBe('ko-KR');
    expect(resolveSupportedTenantLocale('ko')).toBe('ko-KR');
    expect(resolveSupportedTenantLocale('ja-JP')).toBeNull();
    expect(resolveSupportedTenantLocale('')).toBeNull();
    expect(resolveSupportedTenantLocale(null)).toBeNull();
  });

  it('defaults login page locale to zh-CN when tenant defaultLocale is absent or unsupported', () => {
    expect(resolveLoginPageLocale('en-US')).toBe('en-US');
    expect(resolveLoginPageLocale('zh-CN')).toBe('zh-CN');
    expect(resolveLoginPageLocale('ko-KR')).toBe('ko-KR');
    expect(resolveLoginPageLocale('ja-JP')).toBe('zh-CN');
    expect(resolveLoginPageLocale('')).toBe('zh-CN');
    expect(resolveLoginPageLocale(null)).toBe('zh-CN');
    expect(resolveLoginPageLocale(undefined)).toBe('zh-CN');
  });

  it('extracts uppercase initial character for default badge', () => {
    expect(getTenantBadgeInitial('brightStar')).toBe('B');
    expect(getTenantBadgeInitial('星辰教育集团')).toBe('星');
    expect(getTenantBadgeInitial('별빛유아교육그룹')).toBe('별');
  });
});
