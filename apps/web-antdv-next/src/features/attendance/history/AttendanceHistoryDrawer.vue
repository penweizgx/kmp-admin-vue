<script setup lang="ts">
import type { AttendanceHistoryTarget } from './useAttendanceHistory';

import type { AttendanceFact } from '#/api/attendance';

import { computed, shallowRef, watch } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Alert, Button, Empty, Spin } from 'antdv-next';

import { getAttendanceHistoryApi } from '#/api/attendance';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';

import { useAttendanceHistory } from './useAttendanceHistory';

const props = defineProps<{ scopeKey?: string }>();
const target = shallowRef<AttendanceHistoryTarget>();
const history = useAttendanceHistory(target, (current, page) =>
  getAttendanceHistoryApi(current.studentId, {
    campusId: current.campusId,
    clazzId: current.clazzId,
    fromDate: current.date,
    page,
    toDate: current.date,
  }),
);
const [Drawer, drawerApi] = useVbenDrawer({
  footer: false,
  onOpenChange: (open) => {
    if (!open) target.value = undefined;
  },
});
const errorMessage = computed(() => {
  const response = pickApiResponse(history.error.value);
  return resolveErrorMessage(
    response?.code,
    response?.msg,
    $t('attendance.history.failed'),
  );
});
watch(
  () => props.scopeKey,
  () => {
    target.value = undefined;
    void drawerApi.close();
  },
  { flush: 'sync' },
);
function factLabel(fact: AttendanceFact | null) {
  if (!fact) return $t('attendance.history.cleared');
  return $t(
    `attendance.dayStatus.${fact.result === 'PRESENT' ? 'present' : 'leave'}`,
  );
}
defineExpose({
  open: (value: AttendanceHistoryTarget) => {
    if (props.scopeKey) {
      target.value = { ...value };
      drawerApi.open();
    }
  },
});
</script>

<template>
  <Drawer :title="$t('attendance.history.title')" class="w-full sm:w-[38rem]">
    <div v-if="target" class="space-y-4">
      <p class="font-medium">{{ target.name }} · {{ target.date }}</p>
      <Spin v-if="history.loading.value" />
      <Alert
        v-else-if="history.error.value"
        :title="errorMessage"
        show-icon
        type="error"
      >
        <template #action>
          <Button size="small" @click="history.reload()">
            {{ $t('attendance.dailyRoster.retry') }}
          </Button>
        </template>
      </Alert>
      <Empty
        v-else-if="!history.data.value?.items.length"
        :description="$t('attendance.history.empty')"
      />
      <ol v-else class="space-y-3">
        <li
          v-for="item in history.data.value.items"
          :key="item.eventId"
          class="space-y-2 rounded-md border p-3 text-sm"
        >
          <p class="flex flex-wrap justify-between gap-2">
            <strong>{{ $t(`attendance.change.action.${item.action}`) }}</strong>
            <time>{{ item.occurredAt }}</time>
          </p>
          <p>{{ item.actorName || item.actorId }}</p>
          <p>{{ factLabel(item.before) }} → {{ factLabel(item.after) }}</p>
          <p
            v-if="item.before?.remark"
            class="whitespace-pre-wrap text-muted-foreground"
          >
            {{ $t('attendance.history.previousRemark') }}：{{
              item.before.remark
            }}
          </p>
          <p v-if="item.after?.remark" class="whitespace-pre-wrap">
            {{ $t('attendance.change.remark') }}：{{ item.after.remark }}
          </p>
          <p v-if="item.reason" class="whitespace-pre-wrap">
            {{ $t('attendance.change.reason') }}：{{ item.reason }}
          </p>
        </li>
      </ol>
      <div
        v-if="history.data.value && history.data.value.totalPages > 1"
        class="flex items-center justify-end gap-3"
      >
        <Button
          :disabled="history.loading.value || history.page.value <= 1"
          @click="history.reload(history.page.value - 1)"
        >
          {{ $t('attendance.history.previous') }}
        </Button>
        <span>
          {{ history.page.value }} / {{ history.data.value.totalPages }}
        </span>
        <Button
          :disabled="
            history.loading.value ||
            history.page.value >= history.data.value.totalPages
          "
          @click="history.reload(history.page.value + 1)"
        >
          {{ $t('attendance.history.next') }}
        </Button>
      </div>
    </div>
  </Drawer>
</template>
