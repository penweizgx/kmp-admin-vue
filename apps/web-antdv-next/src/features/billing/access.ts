import type { BillingCampus } from '#/api/billing-types';

export const BILLING_ACCESS = {
  campusRead: 'billing:campus:read',
  charge: 'billing:charge:write',
  adjust: 'billing:charge:adjust',
  settings: 'billing:settings:write',
  plan: 'billing:plan:write',
  refund: 'billing:refund:write',
  transfer: 'billing:fund:transfer',
  retain: 'billing:deposit:retain',
  approve: 'billing:deposit:approve',
  month: 'billing:month:write',
  reconcile: 'billing:month:reconcile',
  clearance: 'billing:clearance:write',
  record: 'billing:record:read',
  export: 'billing:record:export',
  status: 'billing:status:read',
} as const;

export type BillingPermission =
  (typeof BILLING_ACCESS)[keyof typeof BILLING_ACCESS];

const pageAccess = {
  BillingCharge: [BILLING_ACCESS.charge],
  BillingBatch: [BILLING_ACCESS.charge],
  BillingStudents: [BILLING_ACCESS.campusRead, BILLING_ACCESS.status],
  BillingDeposits: [BILLING_ACCESS.campusRead],
  BillingMonthly: [
    BILLING_ACCESS.campusRead,
    BILLING_ACCESS.month,
    BILLING_ACCESS.reconcile,
  ],
  BillingRecords: [BILLING_ACCESS.record],
  BillingSettings: [BILLING_ACCESS.settings],
} satisfies Record<string, BillingPermission[]>;

export type BillingPage = keyof typeof pageAccess;

export function canOpenBillingPage(
  page: BillingPage,
  permissions: readonly string[],
) {
  return pageAccess[page].some((permission) =>
    permissions.includes(permission),
  );
}

export function isBillingPage(name: unknown): name is BillingPage {
  return typeof name === 'string' && Object.hasOwn(pageAccess, name);
}

export function currentBillingCampus(
  choices: readonly BillingCampus[] | undefined,
  campusId: string,
  page?: BillingPage,
) {
  if (!campusId) return undefined;
  return choices?.find(
    (item) =>
      item.id === campusId &&
      (!page || canOpenBillingPage(page, item.permissions)),
  );
}
