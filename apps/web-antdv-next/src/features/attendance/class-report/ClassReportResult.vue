<script setup lang="ts">
import type {
  ClassReportGenerationAction,
  ClassReportGenerationRequest,
  ClassReportInput,
} from './model';

import { Button, Tag } from 'antdv-next';

import {
  CLASS_REPORT_STATUS,
  classReportGenerationRequest,
  formatClassReportRate,
} from './model';

const props = defineProps<{
  action?: ClassReportGenerationAction;
  report: ClassReportInput;
}>();

const emit = defineEmits<{
  requestGeneration: [request: ClassReportGenerationRequest];
}>();

function requestGeneration() {
  const request = classReportGenerationRequest(props.report, props.action);
  if (request) {
    emit('requestGeneration', request);
  }
}
</script>

<template>
  <section class="space-y-4" aria-label="班级归档报表">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="font-medium">{{ report.clazzName }} {{ report.month }}</h2>
        <Tag class="mt-1" :color="CLASS_REPORT_STATUS[report.status].color">
          {{ CLASS_REPORT_STATUS[report.status].label }}
        </Tag>
      </div>

      <div v-if="action" class="text-right">
        <Button
          type="primary"
          :disabled="!action.enabled"
          :loading="action.enabled && action.submitting"
          @click="requestGeneration"
        >
          {{ report.status === 'pending' ? '生成报表' : '重新生成' }}
        </Button>
        <p v-if="!action.enabled" class="text-muted-foreground mt-1 text-sm">
          {{ action.reason }}
        </p>
      </div>
    </div>

    <p
      v-if="report.status === 'stale'"
      class="border-l-2 border-orange-500 pl-3 text-sm"
    >
      当前显示上一次成功生成的结果。完成相关数据修正后可重新生成。
    </p>

    <template v-if="report.status !== 'pending'">
      <dl
        class="grid grid-cols-2 gap-x-4 gap-y-3 rounded-md border p-4 sm:grid-cols-4"
      >
        <div class="col-span-2">
          <dt class="text-muted-foreground text-sm">生成时间</dt>
          <dd>
            <time :datetime="report.result.generatedAt">{{
              report.result.generatedAtLabel
            }}</time>
          </dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">版本</dt>
          <dd>{{ report.result.version }}</dd>
        </div>
        <div class="col-span-2 sm:col-span-4">
          <dt class="text-muted-foreground text-sm">校历口径</dt>
          <dd>{{ report.result.calendarBasis }}</dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">应考勤天数</dt>
          <dd>{{ report.result.totals.expectedDays }}</dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">到校天数</dt>
          <dd>{{ report.result.totals.presentDays }}</dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">请假天数</dt>
          <dd>{{ report.result.totals.leaveDays }}</dd>
        </div>
        <div>
          <dt class="text-muted-foreground text-sm">班级出勤率</dt>
          <dd>{{ formatClassReportRate(report.result.totals) }}</dd>
        </div>
      </dl>

      <div
        v-if="report.result.students.length"
        class="overflow-x-auto rounded-md border"
      >
        <table class="w-full text-sm">
          <caption class="sr-only">
            本班学生归档报表明细
          </caption>
          <thead class="bg-muted text-left">
            <tr>
              <th scope="col" class="px-3 py-2">学生</th>
              <th scope="col" class="px-3 py-2">应考勤</th>
              <th scope="col" class="px-3 py-2">到校</th>
              <th scope="col" class="px-3 py-2">请假</th>
              <th scope="col" class="px-3 py-2">出勤率</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="student in report.result.students"
              :key="student.id"
              class="border-t"
            >
              <th scope="row" class="px-3 py-2 text-left font-medium">
                {{ student.name }}
              </th>
              <td class="px-3 py-2">{{ student.expectedDays }}</td>
              <td class="px-3 py-2">{{ student.presentDays }}</td>
              <td class="px-3 py-2">{{ student.leaveDays }}</td>
              <td class="px-3 py-2">{{ formatClassReportRate(student) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="text-muted-foreground text-sm">本报表无学生明细</p>
    </template>
  </section>
</template>
