<script setup lang="ts">
import type {
  LeaveApplicationView,
  LeaveTypeView,
  LeaveWriteReceipt,
} from '#/api/attendance-leave-types';

import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';

import {
  Alert,
  Button,
  Descriptions,
  DescriptionsItem,
  Spin,
  Tag,
} from 'antdv-next';

import { getLeaveApplicationApi } from '#/api/attendance';
import {
  isDecidable,
  LEAVE_APPLICATION_STATUS_COLORS,
  parseLeaveConflict,
} from '#/api/attendance-leave-types';
import { ErrorCode, pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';
import { createLatestRequest } from '#/utils/async-request';

import { formatLeaveRange, formatLeaveTime, studentLabel } from '../model';
import LeaveConflictBlock from './LeaveConflictBlock.vue';
import LeaveDecideModal from './LeaveDecideModal.vue';

defineOptions({ name: 'LeaveApplicationDetailDrawer' });

const props = withDefaults(
  defineProps<{
    canDecide?: boolean;
    campusId?: string;
    names?: Readonly<Record<string, string>>;
    types?: readonly LeaveTypeView[];
  }>(),
  { canDecide: false, campusId: undefined, names: () => ({}), types: () => [] },
);
const emit = defineEmits<{
  decided: [receipt: LeaveWriteReceipt];
}>();
const router = useRouter();

const applicationId = ref<string>();
const detail = ref<LeaveApplicationView>();
const loading = ref(false);
const error = ref<unknown>();
const request = createLatestRequest();
const decide = ref<InstanceType<typeof LeaveDecideModal>>();

const [Drawer, drawerApi] = useVbenDrawer({
  footer: false,
  onOpenChange: (open) => {
    if (!open) applicationId.value = undefined;
  },
});

watch(applicationId, () => {
  detail.value = undefined;
  error.value = undefined;
  void reload();
});

async function reload() {
  const id = applicationId.value;
  const campusId = props.campusId;
  if (!id || !campusId) return;
  loading.value = true;
  error.value = undefined;
  await request.run(() => getLeaveApplicationApi(id, campusId), {
    onError: (cause) => {
      error.value = cause;
    },
    onResult: (value) => {
      detail.value = value;
    },
    onSettled: () => {
      loading.value = false;
    },
  });
}

const errorMessage = computed(() => {
  const response = pickApiResponse(error.value);
  return resolveErrorMessage(
    response?.code,
    response?.msg,
    $t('attendance.leave.detail.loadFailed'),
  );
});
const typeLabel = computed(() => {
  const code = detail.value?.type ?? '';
  const display = props.types.find((item) => item.code === code)?.displayName;
  return display || code;
});
const statusColor = computed(
  () => detail.value && LEAVE_APPLICATION_STATUS_COLORS[detail.value.status],
);
const studentName = computed(() =>
  detail.value ? studentLabel(detail.value.studentId, props.names) : '',
);
const pending = computed(
  () => Boolean(detail.value) && isDecidable(detail.value?.status),
);
const conflict = computed(() =>
  parseLeaveConflict(error.value, {
    campusId: props.campusId,
    studentId: detail.value?.studentId,
  }),
);
const stale = computed(
  () =>
    pickApiResponse(error.value)?.code === ErrorCode.OPTIMISTIC_LOCK_CONFLICT,
);

function openDecide(action: 'approve' | 'reject') {
  const current = detail.value;
  const campusId = props.campusId;
  if (!current || !campusId) return;
  decide.value?.open({
    action,
    applicationId: current.applicationId,
    campusId,
    expectedVersion: current.version,
    names: props.names,
    summary: `${studentName.value} · ${formatLeaveRange(current.fromDate, current.toDate)}`,
  });
}

/** 冲突明细里的日期跳转到日考勤页；新标签保留当前抽屉与浏览位置。 */
function openDay(target: {
  campusId: string;
  clazzId: string;
  date: string;
  studentId?: string;
}) {
  const href = router.resolve({
    name: 'AttendanceDaily',
    query: {
      campusId: target.campusId,
      clazzId: target.clazzId,
      date: target.date,
      ...(target.studentId ? { studentId: target.studentId } : {}),
    },
  }).href;
  window.open(href, '_blank', 'noopener');
}

function decided(receipt: LeaveWriteReceipt) {
  emit('decided', receipt);
  void reload();
}

defineExpose({
  open(target: { applicationId: string }) {
    if (!props.campusId) return;
    applicationId.value = target.applicationId;
    drawerApi.open();
  },
});
</script>

<template>
  <LeaveDecideModal ref="decide" @saved="decided" />
  <Drawer
    :title="$t('attendance.leave.applicationTitle')"
    class="w-full sm:w-[44rem]"
  >
    <div v-if="applicationId" class="space-y-4">
      <Spin v-if="loading" />
      <template v-else>
        <Alert
          v-if="error && !conflict"
          :title="errorMessage"
          show-icon
          type="error"
        >
          <template #action>
            <Button size="small" @click="reload()">
              {{ $t('attendance.leave.reload') }}
            </Button>
          </template>
        </Alert>
        <Alert
          v-if="stale"
          :title="$t('attendance.leave.staleVersion')"
          show-icon
          type="warning"
        />
        <LeaveConflictBlock
          v-if="conflict"
          :campus-id="campusId ?? ''"
          :conflict="conflict"
          :names="names"
          @open-day="openDay"
        />
        <template v-if="detail">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-base font-semibold">{{ studentName }}</span>
            <Tag :color="statusColor">
              {{ $t(`attendance.leave.applicationStatus.${detail.status}`) }}
            </Tag>
          </div>
          <p class="text-sm text-muted-foreground">
            {{
              pending
                ? $t('attendance.leave.detail.decidable')
                : $t('attendance.leave.detail.decided')
            }}
          </p>
          <Descriptions :column="1" bordered size="small">
            <DescriptionsItem :label="$t('attendance.leave.detail.studentId')">
              <span class="font-mono">{{ detail.studentId }}</span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.range')">
              {{ formatLeaveRange(detail.fromDate, detail.toDate) }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.type')">
              {{ typeLabel }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.reason')">
              <span class="whitespace-pre-wrap">{{ detail.reason }}</span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.status')">
              {{ $t(`attendance.leave.applicationStatus.${detail.status}`) }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.decidedAt')">
              {{ formatLeaveTime(detail.decidedAt) }}
            </DescriptionsItem>
            <DescriptionsItem
              v-if="detail.decisionReason"
              :label="$t('attendance.leave.detail.decisionReason')"
            >
              <span class="whitespace-pre-wrap">
                {{ detail.decisionReason }}
              </span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.version')">
              <span class="font-mono">{{ detail.version }}</span>
            </DescriptionsItem>
          </Descriptions>
          <div v-if="pending && canDecide" class="flex flex-wrap gap-2">
            <Button type="primary" @click="openDecide('approve')">
              {{ $t('attendance.leave.detail.approve') }}
            </Button>
            <Button danger @click="openDecide('reject')">
              {{ $t('attendance.leave.detail.reject') }}
            </Button>
          </div>
          <Alert
            v-else-if="pending"
            :title="$t('attendance.leave.decideNoPermission')"
            show-icon
            type="info"
          />
        </template>
      </template>
    </div>
  </Drawer>
</template>
