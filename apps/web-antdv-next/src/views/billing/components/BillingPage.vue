<script setup lang="ts">
import type { BillingCampus } from '#/api/billing-types';
import type { BillingPage } from '#/features/billing/access';

import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { useAccessStore, useUserStore } from '@vben/stores';

import { Alert, Button, Empty, Spin } from 'antdv-next';

import { getBillingCampuses } from '#/api/billing';
import { hasChargeAccess } from '#/features/admissions/model';
import {
  canOpenBillingPage,
  currentBillingCampus,
} from '#/features/billing/access';
import { billingErrorStatus } from '#/features/billing/errors';
import { useBillingRead } from '#/features/billing/useBillingRead';
import { useCampusStore } from '#/store/campus';

import PendingReceipts from './PendingReceipts.vue';

import '../billing.css';

const props = defineProps<{ page: BillingPage; title: string }>();
defineSlots<{
  default(props: {
    campus: BillingCampus;
    scopeKey: string;
    onError: (error: unknown) => void;
  }): unknown;
}>();
const route = useRoute();
const router = useRouter();
const user = useUserStore();
const access = useAccessStore();
const currentCampus = useCampusStore();
const denied = ref(false);
const tenantScope = computed(() => {
  if (
    !currentCampus.campusId ||
    !access.currentTenantId ||
    !user.userInfo?.userId ||
    !canOpenBillingPage(props.page, access.accessCodes)
  )
    return undefined;
  return JSON.stringify([
    access.currentTenantId,
    currentCampus.campusId,
    user.userInfo.userId,
    access.accessCodes.toSorted(),
  ]);
});
const {
  value: campuses,
  loading,
  failed,
  refresh,
} = useBillingRead(tenantScope, getBillingCampuses);
const campus = computed(() =>
  currentBillingCampus(campuses.value, currentCampus.campusId, props.page),
);
const deepCampus = computed(() => {
  const id = route.query.campus;
  return route.name === props.page ? id : undefined;
});
const rejectedCampus = computed(
  () =>
    (deepCampus.value !== undefined &&
      deepCampus.value !== currentCampus.campusId) ||
    (route.name === props.page &&
      props.page === 'BillingCharge' &&
      typeof route.query.student === 'string' &&
      (!deepCampus.value ||
        (campus.value &&
          !(
            hasChargeAccess(access.accessCodes) &&
            hasChargeAccess(campus.value.permissions)
          )))),
);
const scopeKey = computed(() =>
  JSON.stringify([
    tenantScope.value,
    campus.value?.id,
    campus.value?.permissions,
  ]),
);
watch(
  tenantScope,
  () => {
    denied.value = false;
  },
  { flush: 'sync' },
);

function onError(error: unknown) {
  if (billingErrorStatus(error) === 403) denied.value = true;
}
</script>

<template>
  <Page :title="campus ? `${title} · ${campus.name}` : title">
    <div v-if="!tenantScope || rejectedCampus || denied" class="space-y-3">
      <Alert
        show-icon
        type="warning"
        message="当前校区与链接不符，或没有该收费操作权限。"
      />
      <Button @click="router.push('/')">返回工作台</Button>
      <Button
        v-if="denied"
        @click="
          denied = false;
          refresh();
        "
      >
        重新检查授权
      </Button>
    </div>
    <Spin v-else-if="loading" class="w-full py-10" />
    <div v-else-if="failed" class="space-y-3">
      <Alert show-icon type="error" message="读取授权校区失败。" />
      <Button @click="refresh">重试</Button>
    </div>
    <Empty v-else-if="!campus" description="当前校区没有此业务的办理权限" />
    <template v-else>
      <PendingReceipts :key="scopeKey" :campus="campus" />
      <slot :campus="campus" :scope-key="scopeKey" :on-error="onError"></slot>
    </template>
  </Page>
</template>
