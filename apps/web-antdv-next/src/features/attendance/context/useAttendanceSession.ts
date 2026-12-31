import { computed } from 'vue';

import { useAccessStore, useUserStore } from '@vben/stores';

import { useCampusStore } from '#/store/campus';

import {
  ATTENDANCE_ACCESS_CODES,
  attendanceSessionContext,
} from './attendance-access';

export function useAttendanceSession() {
  const campus = useCampusStore();
  const accessStore = useAccessStore();
  const userStore = useUserStore();
  const codes = computed(() =>
    Array.isArray(accessStore.accessCodes) ? accessStore.accessCodes : [],
  );
  const context = computed(() =>
    accessStore.accessToken
      ? attendanceSessionContext({
          accessCodes: codes.value,
          campusId: campus.campusId,
          accountId: userStore.userInfo?.userId,
          employeeId: accessStore.getWorkspace(
            accessStore.currentTenantId ?? '',
          )?.employeeId,
          tenantId: accessStore.currentTenantId,
        })
      : undefined,
  );
  return {
    context,
    canReadDaily: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.daily),
    ),
    canReadStudent: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.student),
    ),
    /** D3 只读：类型、申请列表/详情、有效记录列表/详情。 */
    canReadLeave: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.leaveRead),
    ),
    /** D3 审批：通过 / 驳回。 */
    canDecideLeave: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.leaveDecide),
    ),
    /** D3 管理：直接登记（调整/销假/拆分/作废本批 UI 不开放）。 */
    canManageLeave: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.leaveManage),
    ),
    canReadMonth: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.monthRead),
    ),
    canArchiveMonth: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.monthArchive),
    ),
    canRequestUnlock: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.monthRequestUnlock),
    ),
    canDecideUnlock: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.monthDecideUnlock),
    ),
    canReadReport: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.reportRead),
    ),
    canGenerateReport: computed(() =>
      codes.value.includes(ATTENDANCE_ACCESS_CODES.reportGenerate),
    ),
    denied: computed(
      () =>
        Boolean(accessStore.currentTenantId) &&
        !codes.value.includes(ATTENDANCE_ACCESS_CODES.scope),
    ),
  };
}
