import { describe, expect, it, vi } from 'vitest';

import {
  admissionCommandReused,
  admissionRejected,
  bookingDecision,
  displayAge,
  displayCandidate,
  guardianPhones,
  hasChargeAccess,
  phoneKey,
  studentMatchParams,
} from './model';

vi.mock('#/locales', () => ({
  $t: (key: string, params?: { id?: string }) =>
    key === 'admissions.unnamed' ? `新生 #${params?.id}` : key,
}));

describe('admissions matching and enrollment', () => {
  it('shows the registration number once with or without a nickname', () => {
    const id = '929939800000001';
    expect(displayCandidate({ id, nickname: '小满' })).toBe(`小满 #${id}`);
    expect(displayCandidate({ id })).toBe(`新生 #${id}`);
    expect(displayCandidate({ id, nickname: null })).toBe(`新生 #${id}`);
    expect(displayCandidate({ id, nickname: '' })).toBe(`新生 #${id}`);
  });

  it('normalizes landlines and keeps the leading zero', () => {
    expect(phoneKey('（021） 5555-1234')).toBe('02155551234');
  });

  it('matches all unique valid guardian mobiles and keeps phone parameters separate', () => {
    const phones = guardianPhones([
      '13900000017',
      '12800000018',
      ' 13800000016 ',
      '13900000017',
    ]);
    expect(studentMatchParams(phones).getAll('phone')).toEqual([
      '13800000016',
      '13900000017',
    ]);
  });

  it('requires a deliberate selection when candidates exist', () => {
    expect(bookingDecision(undefined, true, true)).toBe('blocked');
    expect(bookingDecision('1028', true, true)).toBe('associate');
    expect(bookingDecision('skip', true, true)).toBe('standalone');
  });

  it('requires campus read and charge write together', () => {
    expect(hasChargeAccess(['billing:campus:read'])).toBe(false);
    expect(hasChargeAccess(['billing:charge:write'])).toBe(false);
    expect(
      hasChargeAccess(['billing:campus:read', 'billing:charge:write']),
    ).toBe(true);
  });

  it('preserves the display basis for a reported zero month and for years only', () => {
    expect(displayAge({ basis: 'ESTIMATED_MONTH', months: 0, years: 0 })).toBe(
      'admissions.age.ESTIMATED_MONTH.years',
    );
    expect(displayAge({ basis: 'ESTIMATED_YEAR', years: 2 })).toBe(
      'admissions.age.ESTIMATED_YEAR.years',
    );
  });

  it('distinguishes a reused command from an unknown submission result', () => {
    expect(
      admissionCommandReused({ response: { data: { code: 51_008 } } }),
    ).toBe(true);
    expect(
      admissionCommandReused({ response: { data: { code: 51_003 } } }),
    ).toBe(false);
    expect(admissionCommandReused(new Error('timeout'))).toBe(false);
  });

  it('allows correction after an explicit rejection and keeps the request on unknown results', () => {
    expect(admissionRejected({ response: { data: { code: 51_004 } } })).toBe(
      true,
    );
    expect(admissionRejected({ response: { status: 403 } })).toBe(true);
    expect(
      admissionRejected({ response: { status: 500, data: { code: 500 } } }),
    ).toBe(false);
    expect(admissionRejected(new Error('timeout'))).toBe(false);
  });

  it('does not fall back to standalone while lookup has an unknown result', () => {
    expect(bookingDecision('1028', false, true)).toBe('blocked');
    expect(bookingDecision(undefined, false, false)).toBe('blocked');
    expect(bookingDecision(undefined, true, false)).toBe('standalone');
  });
});
