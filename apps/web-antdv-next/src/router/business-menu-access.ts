import { ACCESS_LOG_PERMISSIONS } from '../api/access-log-utils';
import { ATTENDANCE_ACCESS_CODES } from '../features/attendance/context/attendance-access';
import { canOpenBillingPage } from '../features/billing/access';
import { CAMPUS_ACCESS_CODES } from '../features/campus/useCampusAccess';
import { CLAZZ_ACCESS_CODES } from '../features/clazz/useClazzAccess';
import { ROLE_ACCESS_CODES } from '../features/permission/useRoleAccess';
import { EMPLOYEE_ACCESS_CODES } from '../features/staffing/useEmployeeAccess';
import { CALENDAR_PERMISSIONS } from '../views/calendar/model';
import { ENROLLMENT_ACCESS_CODES } from '../views/enrollment/composables/useEnrollmentAccess';
import { NATIONAL_CALENDAR_PERMISSIONS } from '../views/platform/calendar/national-calendar';
import { PLATFORM_ACCESS_CODES } from '../views/platform/tenants/composables/usePlatformAccess';

export interface BusinessMenuAccess {
  accessCodes: string[];
  currentTenantId: null | string;
  platformAccessCodes: string[];
  platformAdmin: boolean;
}

export function availableBusinessPaths(access: BusinessMenuAccess) {
  const tenantCodes = access.currentTenantId ? access.accessCodes : [];
  const platformCodes = access.platformAdmin ? access.platformAccessCodes : [];
  // 菜单按角色注册，部分页面另有读取权限。
  return {
    platform: [
      platformCodes.includes(PLATFORM_ACCESS_CODES.listTenants) &&
        '/platform/tenants',
      access.platformAdmin && '/platform/resources',
      access.platformAdmin && '/platform/role-templates',
      platformCodes.includes(NATIONAL_CALENDAR_PERMISSIONS.read) &&
        '/platform/calendar',
      platformCodes.includes('platform:dict:read') && '/platform/dictionaries',
      platformCodes.includes(ACCESS_LOG_PERMISSIONS.PLATFORM_READ) &&
        '/platform/access-logs',
      platformCodes.includes(ACCESS_LOG_PERMISSIONS.PLATFORM_READ) &&
        '/platform/issues',
    ],
    teaching: [
      tenantCodes.includes(ENROLLMENT_ACCESS_CODES.readAdmission) &&
        '/enrollment/admissions',
      tenantCodes.includes(ENROLLMENT_ACCESS_CODES.readStudent) &&
        '/enrollment/student',
      tenantCodes.includes(ENROLLMENT_ACCESS_CODES.readGuardian) &&
        '/enrollment/guardian',
      tenantCodes.includes(ATTENDANCE_ACCESS_CODES.daily) &&
        '/attendance/daily',
      tenantCodes.includes(ATTENDANCE_ACCESS_CODES.leaveRead) &&
        '/attendance/leave',
      tenantCodes.includes(ATTENDANCE_ACCESS_CODES.monthRead) &&
        '/attendance/monthly',
      tenantCodes.includes(CLAZZ_ACCESS_CODES.readClazz) && '/clazz/list',
      tenantCodes.includes(CLAZZ_ACCESS_CODES.readTerm) && '/clazz/term',
      Object.values(CALENDAR_PERMISSIONS).some((code) =>
        tenantCodes.includes(code),
      ) && '/org/calendar',
    ],
    billing: [
      canOpenBillingPage('BillingCharge', tenantCodes) && '/billing/charge',
      canOpenBillingPage('BillingStudents', tenantCodes) && '/billing/students',
      canOpenBillingPage('BillingDeposits', tenantCodes) && '/billing/deposits',
      canOpenBillingPage('BillingMonthly', tenantCodes) && '/billing/monthly',
      canOpenBillingPage('BillingRecords', tenantCodes) && '/billing/records',
    ],
    administration: [
      tenantCodes.includes(CAMPUS_ACCESS_CODES.readCampus) && '/org/campus',
      tenantCodes.includes(EMPLOYEE_ACCESS_CODES.list) && '/staffing/employee',
      tenantCodes.includes(ROLE_ACCESS_CODES.readRole) && '/permission/roles',
      canOpenBillingPage('BillingSettings', tenantCodes) && '/billing/settings',
      tenantCodes.includes('tenant:dict:read') && '/system/dictionaries',
      tenantCodes.includes(ACCESS_LOG_PERMISSIONS.TENANT_RECORD_READ) &&
        '/permission/access-logs',
    ],
  };
}
