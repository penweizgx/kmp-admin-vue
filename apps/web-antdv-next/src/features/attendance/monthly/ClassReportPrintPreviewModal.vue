<script setup lang="ts">
import type {
  ReportPrintColorMode,
  ReportPrintDateMode,
} from './report-print-model';

import type { ClassReportDetail } from '#/api/attendance-types';

import { computed, ref } from 'vue';

import { Alert, Button, message, Modal, Segmented } from 'antdv-next';

import { $t } from '#/locales';

import {
  canPrintClassReport,
  cellStyleForReportDay,
  computePrintColumnWidths,
  exportClassReportPng,
} from './report-print-model';

const props = defineProps<{
  open: boolean;
  report: ClassReportDetail | null;
}>();
const emit = defineEmits<{ 'update:open': [value: boolean] }>();

const dateMode = ref<ReportPrintDateMode>('attendance');
const colorMode = ref<ReportPrintColorMode>('color');

const printable = computed(() => canPrintClassReport(props.report));

const symbols = computed(() => ({
  other: $t('attendance.report.symbol.other'),
  personal: $t('attendance.report.symbol.personal'),
  sick: $t('attendance.report.symbol.sick'),
  suspension: $t('attendance.report.symbol.suspension'),
}));

const weekdays = computed(() => [
  $t('attendance.report.shortWeekday.sun'),
  $t('attendance.report.shortWeekday.mon'),
  $t('attendance.report.shortWeekday.tue'),
  $t('attendance.report.shortWeekday.wed'),
  $t('attendance.report.shortWeekday.thu'),
  $t('attendance.report.shortWeekday.fri'),
  $t('attendance.report.shortWeekday.sat'),
]);

const visibleDays = computed(() => {
  const payload = props.report?.payload;
  if (!payload) return [];
  return dateMode.value === 'full'
    ? payload.calendarDays
    : payload.calendarDays.filter((d) => d.attendanceDay);
});

const widths = computed(() =>
  computePrintColumnWidths(dateMode.value, visibleDays.value.length, 1000),
);

const dailyTotals = computed(() => {
  const present = new Map<string, number>();
  const leave = new Map<string, number>();
  const payload = props.report?.payload;
  if (!payload) return { leave, present };
  visibleDays.value.forEach((d) => {
    present.set(d.date, 0);
    leave.set(d.date, 0);
  });
  payload.students.forEach((s) => {
    s.days.forEach((day) => {
      if (!day.attendanceDay || !day.inClazz) return;
      if (day.status === 'PRESENT') {
        present.set(day.date, (present.get(day.date) ?? 0) + 1);
      } else if (day.status === 'ON_LEAVE') {
        leave.set(day.date, (leave.get(day.date) ?? 0) + 1);
      }
    });
  });
  return { leave, present };
});

const calendarScopeText = computed(() => {
  const payload = props.report?.payload;
  if (!payload) return '';
  return dateMode.value === 'full'
    ? $t('attendance.report.print.scopeFull', {
        att: payload.attendanceDates.length,
        total: payload.calendarDays.length,
      })
    : $t('attendance.report.print.scopeAtt', {
        att: payload.attendanceDates.length,
      });
});

function dayCell(studentId: string, date: string) {
  const s = props.report?.payload?.students.find(
    (i) => i.studentId === studentId,
  );
  return cellStyleForReportDay(
    s?.days.find((d) => d.date === date),
    symbols.value,
  );
}

function shortWeekday(date: string, attendanceDay: boolean) {
  if (!attendanceDay) return $t('attendance.report.print.restMark');
  const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weekdays.value[wd] ?? '';
}

function doPrint() {
  if (!printable.value) return;
  window.print();
}

function doExportPng() {
  const report = props.report;
  if (!report || !printable.value) return;
  const ver = report.reportVersion ?? '1';
  const fileName = `${report.campusName}-${report.clazzDisplayName}-${report.month}-V${ver}.png`;
  const legendText =
    dateMode.value === 'full'
      ? $t('attendance.report.print.legendFull')
      : $t('attendance.report.print.legendAtt');
  const ok = exportClassReportPng(report, {
    colorMode: colorMode.value,
    dateMode: dateMode.value,
    fileName,
    text: {
      archiveDate: `${$t('attendance.report.print.archiveDate')}：`,
      archiver: `${$t('attendance.report.print.archiver')}：`,
      calendarScope: calendarScopeText.value,
      campus: `${$t('attendance.report.print.campus')}：`,
      clazzGrade: `${$t('attendance.report.print.clazzGrade')}：`,
      colLeave: $t('attendance.report.print.colLeave'),
      colName: $t('attendance.report.print.colName'),
      colPresent: $t('attendance.report.print.colPresent'),
      colRequired: $t('attendance.report.print.colRequired'),
      dailyLeave: $t('attendance.report.print.dailyLeave'),
      dailyPresent: $t('attendance.report.print.dailyPresent'),
      footerAudit: $t('attendance.report.print.footerAudit', {
        at: report.generatedAt?.slice(0, 16).replace('T', ' ') ?? '-',
        code: `KMP-RPT-${report.month.replace('-', '')}-V${ver}`,
      }),
      footerHint: $t('attendance.report.print.footerHint'),
      legendText,
      monthLabel: `${$t('attendance.report.print.month')}：`,
      noteLine: $t('attendance.report.print.noteLine'),
      other: symbols.value.other,
      pageLabel: $t('attendance.report.print.pageLabel'),
      personal: symbols.value.personal,
      reportTitle: $t('attendance.report.print.title', {
        campus: report.campusName,
        clazz: report.clazzDisplayName,
        month: report.month,
      }),
      restMark: $t('attendance.report.print.restMark'),
      sick: symbols.value.sick,
      signAcademic: $t('attendance.report.print.signAcademic'),
      signDate: $t('attendance.report.print.signDate'),
      signPrincipal: $t('attendance.report.print.signPrincipal'),
      signTeacher: $t('attendance.report.print.signTeacher'),
      statusBadge: $t('attendance.report.print.statusBadge', { v: ver }),
      subtitle: $t('attendance.report.print.subtitle'),
      suspension: symbols.value.suspension,
      term: `${$t('attendance.report.print.term')}：`,
      totalStudents: $t('attendance.report.print.totalStudents', {
        count: report.payload?.studentCount ?? 0,
      }),
      version: `${$t('attendance.report.print.version')}：`,
      weekdays: weekdays.value,
    },
  });
  if (ok) {
    message.success($t('attendance.report.print.pngExported'));
  }
}
</script>

<template>
  <Modal
    :footer="null"
    :open="open"
    :title="$t('attendance.report.print.modalTitle')"
    width="1120px"
    wrap-class-name="kmp-report-print-modal"
    @cancel="emit('update:open', false)"
  >
    <div class="space-y-3">
      <div
        class="rpt-no-print flex flex-wrap items-center justify-between gap-3 border-b pb-3"
      >
        <div class="flex flex-wrap items-center gap-3 text-xs">
          <Segmented
            v-model:value="dateMode"
            :options="[
              {
                label: $t('attendance.report.print.modeAttendance'),
                value: 'attendance',
              },
              { label: $t('attendance.report.print.modeFull'), value: 'full' },
            ]"
          />
          <Segmented
            v-model:value="colorMode"
            :options="[
              {
                label: $t('attendance.report.print.colorScreen'),
                value: 'color',
              },
              { label: $t('attendance.report.print.colorBw'), value: 'bw' },
            ]"
          />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button :disabled="!printable" type="primary" @click="doPrint">
            {{ $t('attendance.report.print.printPdf') }}
          </Button>
          <Button :disabled="!printable" @click="doExportPng">
            {{ $t('attendance.report.print.exportPng') }}
          </Button>
        </div>
      </div>

      <Alert
        v-if="!printable"
        :title="$t('attendance.report.print.staleBlocked')"
        show-icon
        type="warning"
      />

      <div v-else-if="report && report.payload" class="overflow-x-auto pb-2">
        <article
          :class="{ 'is-bw': colorMode === 'bw' }"
          class="rpt-paper-sheet mx-auto bg-white text-[#1e293b]"
        >
          <div
            class="flex items-start justify-between gap-4 border-b-2 border-[#0f172a] pb-2.5"
          >
            <div class="space-y-0.5">
              <h2 class="text-lg font-bold tracking-wide text-[#0f172a]">
                {{
                  $t('attendance.report.print.title', {
                    campus: report.campusName,
                    clazz: report.clazzDisplayName,
                    month: report.month,
                  })
                }}
              </h2>
              <p class="text-xs text-[#475569]">
                {{ $t('attendance.report.print.subtitle') }}
              </p>
            </div>
            <div class="shrink-0 text-right">
              <span
                class="inline-flex items-center rounded border border-[#047857] bg-[#ecfdf5] px-2 py-0.5 text-xs font-semibold text-[#047857]"
              >
                {{
                  $t('attendance.report.print.statusBadge', {
                    v: report.reportVersion,
                  })
                }}
              </span>
              <div class="mt-1 text-xs text-[#64748b]">
                {{ $t('attendance.report.print.pageLabel') }}
              </div>
            </div>
          </div>

          <div
            class="mb-3 grid grid-cols-4 border-x border-b border-[#cbd5e1] bg-[#f8fafc] text-xs"
          >
            <div class="truncate border-b border-r border-[#cbd5e1] px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.campus') }}：</span>
              <span class="font-medium text-[#0f172a]">{{
                report.campusName
              }}</span>
            </div>
            <div class="truncate border-b border-r border-[#cbd5e1] px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.clazzGrade') }}：</span>
              <span class="font-medium text-[#0f172a]">
                {{ report.clazzDisplayName }}
                <template v-if="report.gradeLevel">（{{ report.gradeLevel }}）</template>
              </span>
            </div>
            <div class="truncate border-b border-r border-[#cbd5e1] px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.term') }}：</span>
              <span class="font-medium text-[#0f172a]">{{
                report.termName || '—'
              }}</span>
            </div>
            <div class="truncate border-b border-[#cbd5e1] px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.month') }}：</span>
              <span class="font-medium tabular-nums text-[#0f172a]">{{
                report.month
              }}</span>
            </div>
            <div class="truncate border-r border-[#cbd5e1] px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.version') }}：</span>
              <span class="font-medium tabular-nums text-[#0f172a]">V{{ report.reportVersion }}</span>
            </div>
            <div class="truncate border-r border-[#cbd5e1] px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.archiveDate') }}：</span>
              <span class="font-medium tabular-nums text-[#0f172a]">
                {{
                  report.generatedAt
                    ? report.generatedAt.slice(0, 16).replace('T', ' ')
                    : '—'
                }}
              </span>
            </div>
            <div class="truncate border-r border-[#cbd5e1] px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.archiver') }}：</span>
              <span class="font-medium text-[#0f172a]">
                {{ report.generatedByName || report.generatedBy || '—' }}
              </span>
            </div>
            <div class="truncate px-2 py-1">
              <span class="text-[#64748b]">{{ $t('attendance.report.print.calendarScope') }}：</span>
              <span class="font-medium text-[#0f172a]">{{
                calendarScopeText
              }}</span>
            </div>
          </div>

          <table class="rpt-matrix-table">
            <colgroup>
              <col :style="{ width: `${widths.nameWidth}px` }" />
              <col v-for="day in visibleDays" :key="day.date" />
              <col :style="{ width: `${widths.requiredWidth}px` }" />
              <col :style="{ width: `${widths.presentWidth}px` }" />
              <col :style="{ width: `${widths.leaveWidth}px` }" />
            </colgroup>
            <thead>
              <tr>
                <th class="!text-left !px-1.5">
                  {{ $t('attendance.report.print.colName') }}
                </th>
                <th
                  v-for="day in visibleDays"
                  :key="day.date"
                  :class="{ 'rpt-col-weekend': !day.attendanceDay }"
                >
                  <div class="leading-tight tabular-nums">
                    {{ day.date.slice(8, 10) }}
                  </div>
                  <div class="leading-tight font-normal text-[#64748b]">
                    {{ shortWeekday(day.date, day.attendanceDay) }}
                  </div>
                </th>
                <th>{{ $t('attendance.report.print.colRequired') }}</th>
                <th>{{ $t('attendance.report.print.colPresent') }}</th>
                <th>{{ $t('attendance.report.print.colLeave') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="student in report.payload.students"
                :key="student.studentId"
              >
                <td class="rpt-cell-name">{{ student.studentName }}</td>
                <td
                  v-for="day in visibleDays"
                  :key="day.date"
                  :class="dayCell(student.studentId, day.date).cssClass"
                >
                  {{ dayCell(student.studentId, day.date).symbol }}
                </td>
                <td class="rpt-cell-summary tabular-nums">
                  {{ student.requiredDays }}
                </td>
                <td class="rpt-cell-summary tabular-nums">
                  {{ student.presentDays }}
                </td>
                <td class="rpt-cell-summary tabular-nums">
                  {{ student.leaveDays }}
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td class="!text-left !px-1.5 whitespace-nowrap">
                  {{ $t('attendance.report.print.dailyPresent') }}
                </td>
                <td
                  v-for="day in visibleDays"
                  :key="day.date"
                  :class="
                    day.attendanceDay ? 'text-[#047857]' : 'rpt-cell-weekend'
                  "
                  class="tabular-nums"
                >
                  {{
                    day.attendanceDay
                      ? (dailyTotals.present.get(day.date) ?? 0)
                      : '—'
                  }}
                </td>
                <td class="tabular-nums">
                  {{ report.payload.totals.requiredDays }}
                </td>
                <td class="tabular-nums text-[#047857]">
                  {{ report.payload.totals.presentDays }}
                </td>
                <td class="tabular-nums text-[#c2410c]">
                  {{ report.payload.totals.leaveDays }}
                </td>
              </tr>
              <tr>
                <td class="!text-left !px-1.5 whitespace-nowrap">
                  {{ $t('attendance.report.print.dailyLeave') }}
                </td>
                <td
                  v-for="day in visibleDays"
                  :key="day.date"
                  :class="
                    !day.attendanceDay
                      ? 'rpt-cell-weekend'
                      : (dailyTotals.leave.get(day.date) ?? 0) > 0
                        ? 'text-[#c2410c]'
                        : 'text-[#64748b]'
                  "
                  class="tabular-nums"
                >
                  {{
                    day.attendanceDay
                      ? (dailyTotals.leave.get(day.date) ?? 0)
                      : '—'
                  }}
                </td>
                <td
                  colspan="3"
                  class="whitespace-nowrap font-normal text-[#64748b]"
                >
                  {{
                    $t('attendance.report.print.totalStudents', {
                      count: report.payload.studentCount,
                    })
                  }}
                </td>
              </tr>
            </tfoot>
          </table>

          <div
            class="mt-3 space-y-1 border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-2 text-xs text-[#334155]"
          >
            <div>
              {{
                dateMode === 'full'
                  ? $t('attendance.report.print.legendFull')
                  : $t('attendance.report.print.legendAtt')
              }}
            </div>
            <div class="text-[#475569]">
              {{ $t('attendance.report.print.noteLine') }}
            </div>
          </div>

          <footer
            class="rpt-sign-footer mt-4 space-y-2.5 border-t border-[#94a3b8] pt-3 text-xs"
          >
            <div class="grid grid-cols-4 gap-3 text-[#0f172a]">
              <div class="flex items-end gap-1 whitespace-nowrap">
                <span class="shrink-0 font-medium">{{
                  $t('attendance.report.print.signTeacher')
                }}</span>
                <span
                  class="inline-block h-5 min-w-[56px] flex-1 border-b border-[#334155]"
                ></span>
              </div>
              <div class="flex items-end gap-1 whitespace-nowrap">
                <span class="shrink-0 font-medium">{{
                  $t('attendance.report.print.signAcademic')
                }}</span>
                <span
                  class="inline-block h-5 min-w-[56px] flex-1 border-b border-[#334155]"
                ></span>
              </div>
              <div class="flex items-end gap-1 whitespace-nowrap">
                <span class="shrink-0 font-medium">{{
                  $t('attendance.report.print.signPrincipal')
                }}</span>
                <span
                  class="inline-block h-5 min-w-[56px] flex-1 border-b border-[#334155]"
                ></span>
              </div>
              <div class="flex items-end gap-1 whitespace-nowrap">
                <span class="tabular-nums text-[#475569]">{{
                  $t('attendance.report.print.signDate')
                }}</span>
              </div>
            </div>
            <div
              class="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#cbd5e1] pt-2 text-xs text-[#64748b]"
            >
              <span class="tabular-nums">
                {{
                  $t('attendance.report.print.footerAudit', {
                    at:
                      report.generatedAt?.slice(0, 16).replace('T', ' ') ?? '-',
                    code: `KMP-RPT-${report.month.replace('-', '')}-V${report.reportVersion}`,
                  })
                }}
              </span>
              <span>{{ $t('attendance.report.print.footerHint') }}</span>
            </div>
          </footer>
        </article>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.rpt-paper-sheet {
  box-sizing: border-box;
  width: 1040px;
  max-width: 1040px;
  padding: 20px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
}

.rpt-paper-sheet.is-bw {
  filter: grayscale(100%) contrast(1.08);
}

.rpt-matrix-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}

.rpt-matrix-table th,
.rpt-matrix-table td {
  padding: 4px 1px;
  overflow: hidden;
  font-size: 12px;
  vertical-align: middle;
  text-align: center;
  border: 1px solid #cbd5e1;
}

.rpt-matrix-table thead th {
  font-weight: 600;
  color: #334155;
  white-space: nowrap;
  background-color: #f8fafc;
}

.rpt-matrix-table thead th.rpt-col-weekend {
  color: #64748b;
  background-color: #f1f5f9;
}

.rpt-cell-name {
  padding: 4px 5px !important;
  font-weight: 500;
  color: #0f172a;
  text-align: left !important;
  white-space: nowrap;
}

.rpt-cell-weekend {
  color: #94a3b8;
  background-color: #f1f5f9;
}

.rpt-cell-present {
  font-weight: 600;
  color: #047857;
  background-color: #ecfdf5;
}

.rpt-cell-sick {
  font-weight: 600;
  color: #b45309;
  background-color: #fffbeb;
}

.rpt-cell-personal {
  font-weight: 600;
  color: #c2410c;
  background-color: #fff7ed;
}

.rpt-cell-suspension {
  font-weight: 600;
  color: #6d28d9;
  background-color: #f5f3ff;
}

.rpt-cell-other {
  font-weight: 600;
  color: #0369a1;
  background-color: #f0f9ff;
}

.rpt-cell-outside {
  color: #94a3b8;
  background-color: #fff;
}

.rpt-cell-summary {
  padding: 4px 2px !important;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  background-color: #f8fafc;
}

.rpt-matrix-table tfoot td {
  font-weight: 600;
  color: #334155;
  background-color: #f8fafc;
}
</style>

<style>
@page {
  size: a4 landscape;
  margin: 6mm;
}

@media print {
  body * {
    visibility: hidden;
  }

  .kmp-report-print-modal,
  .kmp-report-print-modal .rpt-paper-sheet,
  .kmp-report-print-modal .rpt-paper-sheet * {
    visibility: visible !important;
  }

  .kmp-report-print-modal .rpt-no-print,
  .kmp-report-print-modal .ant-modal-header,
  .kmp-report-print-modal .ant-modal-close {
    display: none !important;
  }

  .kmp-report-print-modal {
    position: absolute !important;
    inset: 0 !important;
    width: 100% !important;
    max-width: none !important;
    padding: 0 !important;
    margin: 0 !important;
  }

  .kmp-report-print-modal .ant-modal,
  .kmp-report-print-modal .ant-modal-content,
  .kmp-report-print-modal .ant-modal-body {
    width: 100% !important;
    max-width: none !important;
    padding: 0 !important;
    margin: 0 !important;
    box-shadow: none !important;
  }

  .kmp-report-print-modal .rpt-paper-sheet {
    width: 100% !important;
    min-width: 0 !important;
    max-width: none !important;
    padding: 0 !important;
    margin: 0 !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    border: none !important;
  }

  .kmp-report-print-modal .rpt-matrix-table thead {
    display: table-header-group;
  }

  .kmp-report-print-modal .rpt-matrix-table tr,
  .kmp-report-print-modal .rpt-sign-footer {
    break-inside: avoid;
  }
}
</style>
