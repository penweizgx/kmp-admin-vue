<script setup lang="ts">
import type {
  EffectiveLeaveView,
  LeaveTypeView,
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

import { getEffectiveLeaveApi } from '#/api/attendance';
import {
  EFFECTIVE_LEAVE_STATUS_COLORS,
  isMaintainable,
} from '#/api/attendance-leave-types';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';
import { createLatestRequest } from '#/utils/async-request';

import {
  formatCoveredDates,
  formatLeaveRange,
  formatLeaveTime,
  studentLabel,
} from '../model';

defineOptions({ name: 'LeaveRecordDetailDrawer' });

const props = withDefaults(
  defineProps<{
    campusId?: string;
    clazzByStudent?: Readonly<Record<string, string>>;
    names?: Readonly<Record<string, string>>;
    types?: readonly LeaveTypeView[];
  }>(),
  {
    campusId: undefined,
    clazzByStudent: () => ({}),
    names: () => ({}),
    types: () => [],
  },
);
const router = useRouter();
const recordId = ref<string>();
const detail = ref<EffectiveLeaveView>();
const loading = ref(false);
const error = ref<unknown>();
const request = createLatestRequest();

const [Drawer, drawerApi] = useVbenDrawer({
  footer: false,
  onOpenChange: (open) => {
    if (!open) recordId.value = undefined;
  },
});

watch(recordId, () => {
  detail.value = undefined;
  error.value = undefined;
  void reload();
});

async function reload() {
  const id = recordId.value;
  const campusId = props.campusId;
  if (!id || !campusId) return;
  loading.value = true;
  error.value = undefined;
  await request.run(() => getEffectiveLeaveApi(id, campusId), {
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
  () => detail.value && EFFECTIVE_LEAVE_STATUS_COLORS[detail.value.status],
);
const studentName = computed(() =>
  detail.value ? studentLabel(detail.value.studentId, props.names) : '',
);
const coveredPreview = computed(() =>
  formatCoveredDates(detail.value?.coveredDates ?? []),
);

/**
 * 覆盖日在日页的定位：班级取该学生当前主班（名册），日页按对象范围重新鉴权；
 * 拿不到主班（跨校区、已离班、缺名册读权）时不给链接，只显示日期。
 */
function openDay(date: string) {
  const current = detail.value;
  const clazzId = current ? props.clazzByStudent[current.studentId] : undefined;
  if (!current || !clazzId) return;
  const href = router.resolve({
    name: 'AttendanceDaily',
    query: {
      campusId: current.campusId,
      clazzId,
      date,
    },
  }).href;
  window.open(href, '_blank', 'noopener');
}

defineExpose({
  open(target: { recordId: string }) {
    if (!props.campusId) return;
    recordId.value = target.recordId;
    drawerApi.open();
  },
});
</script>

<template>
  <Drawer
    :title="$t('attendance.leave.recordTitle')"
    class="w-full sm:w-[44rem]"
  >
    <div v-if="recordId" class="space-y-4">
      <Spin v-if="loading" />
      <template v-else>
        <Alert v-if="error" :title="errorMessage" show-icon type="error">
          <template #action>
            <Button size="small" @click="reload()">
              {{ $t('attendance.leave.reload') }}
            </Button>
          </template>
        </Alert>
        <template v-if="detail">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-base font-semibold">{{ studentName }}</span>
            <Tag :color="statusColor">
              {{ $t(`attendance.leave.recordStatus.${detail.status}`) }}
            </Tag>
            <Tag>
              {{ $t(`attendance.leave.source.${detail.sourceType}`) }}
            </Tag>
          </div>
          <Descriptions :column="1" bordered size="small">
            <DescriptionsItem :label="$t('attendance.leave.detail.range')">
              {{ formatLeaveRange(detail.fromDate, detail.toDate) }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.type')">
              {{ typeLabel }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('attendance.leave.detail.coveredDates')"
            >
              {{ coveredPreview }}
              <div class="mt-1 flex flex-wrap gap-1">
                <Button
                  v-for="date in detail.coveredDates.slice(0, 12)"
                  :key="date"
                  size="small"
                  type="link"
                  @click="openDay(date)"
                >
                  {{ date }}
                </Button>
              </div>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.status')">
              {{ $t(`attendance.leave.recordStatus.${detail.status}`) }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.source')">
              {{ $t(`attendance.leave.source.${detail.sourceType}`) }}
            </DescriptionsItem>
            <DescriptionsItem
              v-if="detail.sourceApplicationId"
              :label="$t('attendance.leave.detail.sourceApplication')"
            >
              <span class="font-mono">{{ detail.sourceApplicationId }}</span>
            </DescriptionsItem>
            <DescriptionsItem
              v-if="detail.parentRecordId"
              :label="$t('attendance.leave.detail.parentRecord')"
            >
              <span class="font-mono">{{ detail.parentRecordId }}</span>
            </DescriptionsItem>
            <DescriptionsItem
              v-if="detail.endedOn"
              :label="$t('attendance.leave.detail.endedOn')"
            >
              {{ formatLeaveTime(detail.endedOn) }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('attendance.leave.detail.version')">
              <span class="font-mono">{{ detail.version }}</span>
            </DescriptionsItem>
          </Descriptions>
          <Alert
            v-if="isMaintainable(detail.status)"
            :title="$t('attendance.leave.detail.maintainPending')"
            show-icon
            type="info"
          />
        </template>
      </template>
    </div>
  </Drawer>
</template>
