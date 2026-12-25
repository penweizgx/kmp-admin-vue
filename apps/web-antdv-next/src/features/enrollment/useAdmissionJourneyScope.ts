import { computed } from 'vue';

import { useAccessStore, useUserStore } from '@vben/stores';

import { useCampusStore } from '#/store/campus';
export function useAdmissionJourneyScope() {
  const campus = useCampusStore();
  const access = useAccessStore();
  const user = useUserStore();
  return computed(() => {
    const tenantId = access.currentTenantId;
    const accountId = user.userInfo?.userId;
    const employeeId = access.getWorkspace(tenantId ?? '')?.employeeId;
    const campusId = campus.campusId;
    if (!campusId || !tenantId || !accountId || !employeeId) return;
    return { accountId, campusId, employeeId, tenantId };
  });
}
