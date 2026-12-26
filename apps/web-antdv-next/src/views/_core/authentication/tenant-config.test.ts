import { describe, expect, it } from 'vitest';

import {
  getTenantBadgeInitial,
  normalizeTenantConfig,
  resolveSupportedTenantLocale,
} from './tenant-config';

describe('tenant-config helpers', () => {
  it('returns null when raw config is missing tenantId or tenantName', () => {
    expect(normalizeTenantConfig(null)).toBeNull();
    expect(normalizeTenantConfig(undefined)).toBeNull();
    expect(
      normalizeTenantConfig({ tenantId: '', tenantName: 'Test' }),
    ).toBeNull();
    expect(
      normalizeTenantConfig({ tenantId: '1000001', tenantName: '   ' }),
    ).toBeNull();
  });

  it('normalizes valid tenant config fields', () => {
    expect(
      normalizeTenantConfig({
        branding: { primaryColor: '#2563eb' },
        defaultLocale: ' en-US ',
        logoUrl: ' https://cdn.example.com/logo.png ',
        tenantId: '1000001',
        tenantName: ' BrightStar Early Learning Group ',
        welcomeSubtitle: ' Sign in to continue ',
        welcomeTitle: ' Welcome ',
      }),
    ).toEqual({
      branding: { primaryColor: '#2563eb' },
      defaultLocale: 'en-US',
      logoUrl: 'https://cdn.example.com/logo.png',
      tenantId: '1000001',
      tenantName: 'BrightStar Early Learning Group',
      welcomeSubtitle: 'Sign in to continue',
      welcomeTitle: 'Welcome',
    });
  });

  it('maps supported BCP-47 locales and ignores unsupported locales', () => {
    expect(resolveSupportedTenantLocale('zh-CN')).toBe('zh-CN');
    expect(resolveSupportedTenantLocale('zh_Hans')).toBe('zh-CN');
    expect(resolveSupportedTenantLocale('en-US')).toBe('en-US');
    expect(resolveSupportedTenantLocale('en')).toBe('en-US');
    expect(resolveSupportedTenantLocale('ko-KR')).toBeNull();
    expect(resolveSupportedTenantLocale('')).toBeNull();
    expect(resolveSupportedTenantLocale(null)).toBeNull();
  });

  it('extracts uppercase initial character for default badge', () => {
    expect(getTenantBadgeInitial('brightStar')).toBe('B');
    expect(getTenantBadgeInitial('星辰教育集团')).toBe('星');
    expect(getTenantBadgeInitial('별빛유아교육그룹')).toBe('별');
  });
});
