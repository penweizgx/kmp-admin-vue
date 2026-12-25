<script setup lang="ts">
import type {
  AttendanceDayTarget,
  AttendanceMonthTarget,
} from '../context/attendance-context';
import type { LeaveConflictDay } from './model';

import { computed } from 'vue';

import { Alert, Button, Tag } from 'antdv-next';

import { toLeaveConflictRows } from './model';

const props = defineProps<{
  campusId: string;
  days: readonly LeaveConflictDay[];
}>();

const emit = defineEmits<{
  openArchive: [target: AttendanceMonthTarget];
  openDay: [target: AttendanceDayTarget];
}>();

const rows = computed(() => toLeaveConflictRows(props.days, props.campusId));
</script>

<template>
  <section v-if="rows.length" aria-label="请假申请冲突" class="space-y-3">
    <Alert
      description="处理冲突后返回原申请，重新校验整张请假单。"
      message="当前请假申请无法通过"
      show-icon
      type="warning"
    />
    <div class="overflow-x-auto rounded-md border">
      <table class="w-full text-left text-sm">
        <thead class="bg-muted">
          <tr>
            <th class="whitespace-nowrap px-3 py-2" scope="col">日期</th>
            <th class="whitespace-nowrap px-3 py-2" scope="col">当前考勤</th>
            <th class="whitespace-nowrap px-3 py-2" scope="col">冲突原因</th>
            <th class="whitespace-nowrap px-3 py-2" scope="col">处理入口</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.date" class="border-t align-top">
            <th class="whitespace-nowrap px-3 py-2 font-medium" scope="row">
              {{ row.date }}
            </th>
            <td class="px-3 py-2">
              <div class="whitespace-nowrap">
                {{ row.currentAttendance || '—' }}
              </div>
              <div
                v-if="row.hasActiveLeave || row.archiveLocked"
                class="mt-1 flex flex-wrap gap-1"
              >
                <Tag v-if="row.hasActiveLeave" color="orange">已有有效请假</Tag>
                <Tag v-if="row.archiveLocked" color="red">归档已锁定</Tag>
              </div>
            </td>
            <td class="px-3 py-2">
              <ul class="space-y-1">
                <li v-for="(reason, index) in row.reasons" :key="index">
                  {{ reason }}
                </li>
              </ul>
            </td>
            <td class="whitespace-nowrap px-3 py-2">
              <Button
                v-if="row.dayTarget"
                :aria-label="`${row.date}查看日考勤`"
                size="small"
                type="link"
                @click="emit('openDay', row.dayTarget)"
              >
                查看日考勤
              </Button>
              <Button
                v-if="row.archiveTarget"
                :aria-label="`${row.date}查看归档`"
                size="small"
                type="link"
                @click="emit('openArchive', row.archiveTarget)"
              >
                查看归档
              </Button>
              <span v-if="!row.dayTarget && !row.archiveTarget">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
