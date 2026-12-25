<script lang="ts" setup>
import type { AttendanceDayTarget } from '../context/attendance-context';
import type { AttendanceDayStatus } from '../day-status';
import type {
  DailyRosterAction,
  DailyRosterBatchEntry,
  DailyRosterStudent,
  DailyRosterSummary,
} from './model';
import type { KmpStatusTone } from '#/ui2/components';

import { computed } from 'vue';

import { Alert, Button, Empty, Spin, Tooltip } from 'antdv-next';

import { $t } from '#/locales';
import { KmpStatusPill } from '#/ui2/components';

import {
  batchFeedback,
  DAILY_ROSTER_BATCH_LIMIT,
  getDailyRosterCheckInSelection,
  isDailyRosterWriteAction,
  rosterProgress,
  sameBatch,
} from './model';

const props = defineProps<{
  attendanceDay?: boolean;
  filter: string;
  searched: boolean;
  unresolvedIds: readonly string[];
  batchResult?: readonly DailyRosterBatchEntry[];
  calendarLabel?: string;
  date: string;
  errorMessage?: string;
  rows: readonly DailyRosterStudent[];
  selectedStudentIds: readonly string[];
  status: 'error' | 'forbidden' | 'loading' | 'ready';
  submitting?: boolean;
  summary?: DailyRosterSummary;
}>();

const emit = defineEmits<{
  filter: [value: 'all' | 'pending' | 'unprocessedAbsence'];
  batchCheckIn: [studentIds: string[]];
  openBlockedDate: [target: AttendanceDayTarget];
  retry: [];
  retryBatch: [studentIds: string[]];
  rowAction: [action: DailyRosterAction, studentId: string];
  selectionChange: [studentIds: string[]];
}>();

const selection = computed(() =>
  getDailyRosterCheckInSelection(props.rows, props.selectedStudentIds),
);
const checkedStudentIds = computed(() => new Set(selection.value.selected));
const eligibleStudentIds = computed(() => new Set(selection.value.eligible));
const batchSummary = computed(() =>
  props.batchResult
    ? batchFeedback(props.batchResult, selection.value.eligible)
    : undefined,
);
const DAY_STATUS_TONE: Record<AttendanceDayStatus, KmpStatusTone> = {
  leave: 'info',
  nonAttendance: 'neutral',
  notEnrolled: 'neutral',
  notStarted: 'neutral',
  pending: 'warning',
  present: 'success',
  suspension: 'info',
  unprocessedAbsence: 'danger',
};

const progress = computed(() =>
  rosterProgress(props.summary, props.attendanceDay),
);
const progressPercent = computed(() => {
  if (!progress.value || progress.value.total <= 0) return 0;
  return Math.min(
    100,
    Math.round((progress.value.confirmed / progress.value.total) * 100),
  );
});
const isProgressComplete = computed(() => progressPercent.value >= 100);
const shortcuts = computed(
  () =>
    [
      { value: 'all', key: 'all', count: undefined },
      { value: 'pending', key: 'pending', count: props.summary?.pendingCount },
      {
        value: 'unprocessedAbsence',
        key: 'absence',
        count: props.summary?.unprocessedAbsenceCount,
      },
    ] as const,
);
const metrics = computed(() => {
  const data = props.summary;
  return data
    ? [
        { key: 'expected', value: data.expectedCount, tone: 'default' },
        { key: 'present', value: data.presentCount, tone: 'success' },
        { key: 'leave', value: data.leaveCount, tone: 'info' },
        { key: 'pending', value: data.pendingCount, tone: 'warning' },
        {
          key: 'unprocessedAbsence',
          value: data.unprocessedAbsenceCount,
          tone: data.unprocessedAbsenceCount > 0 ? 'danger' : 'default',
        },
      ]
    : [];
});

function toggleAll() {
  emit(
    'selectionChange',
    selection.value.allSelected ? [] : selection.value.eligible,
  );
}

function toggleStudent(studentId: string) {
  if (checkedStudentIds.value.has(studentId)) {
    emit(
      'selectionChange',
      selection.value.selected.filter((id) => id !== studentId),
    );
    return;
  }
  emit('selectionChange', [...selection.value.selected, studentId]);
}
</script>

<template>
  <section :aria-label="$t('attendance.dailyRoster.title')" class="space-y-4">
    <div class="flex flex-wrap items-center gap-2.5">
      <h2 class="m-0 text-[15px] font-semibold text-[var(--kmp-text-primary)]">
        {{ $t('attendance.dailyRoster.title') }}
      </h2>
      <time
        :datetime="date"
        class="kmp-tabular text-[13px] font-medium text-[var(--kmp-text-secondary)]"
      >
        {{ date }}
      </time>
      <KmpStatusPill
        v-if="calendarLabel"
        :label="calendarLabel"
        :tone="attendanceDay === false ? 'neutral' : 'info'"
      />
      <KmpStatusPill
        v-if="attendanceDay === false"
        :label="$t('attendance.dayStatus.nonAttendance')"
        tone="neutral"
      />
    </div>

    <div
      v-if="status === 'loading'"
      class="grid min-h-32 place-items-center"
      role="status"
    >
      <Spin />
      <span class="sr-only">{{ $t('attendance.dailyRoster.loading') }}</span>
    </div>
    <Alert
      v-else-if="status === 'forbidden'"
      :title="$t('attendance.dailyRoster.forbidden')"
      show-icon
      type="warning"
    />
    <Alert
      v-else-if="status === 'error'"
      :description="errorMessage"
      :title="$t('attendance.dailyRoster.loadError')"
      show-icon
      type="error"
    >
      <template #action>
        <Button size="small" @click="emit('retry')">
          {{ $t('attendance.dailyRoster.retry') }}
        </Button>
      </template>
    </Alert>
    <template v-else>
      <div class="kmp-roster-summary space-y-3.5">
        <Alert
          v-if="attendanceDay === false"
          type="info"
          show-icon
          :title="$t('attendance.dailyRoster.quick.rest')"
        />
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div v-if="progress" class="min-w-52 flex-1">
            <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <strong
                class="kmp-tabular text-[15px] font-semibold text-[var(--kmp-text-primary)]"
              >
                {{
                  $t('attendance.dailyRoster.quick.confirmed', { ...progress })
                }}
              </strong>
              <span
                class="kmp-tabular text-[13px] font-semibold"
                :class="
                  isProgressComplete
                    ? 'text-[var(--kmp-status-success-fg)]'
                    : 'text-[var(--kmp-primary-text)]'
                "
              >
                · {{ progressPercent }}%
              </span>
              <span class="text-xs text-[var(--kmp-text-muted)]">{{
                $t('attendance.dailyRoster.quick.basis')
              }}</span>
            </div>
            <div
              role="progressbar"
              class="kmp-progress-track mt-2"
              :aria-valuemin="0"
              :aria-valuenow="progress.confirmed"
              :aria-valuemax="progress.total"
              :aria-label="`${$t('attendance.dailyRoster.quick.confirmed', { ...progress })} · ${progressPercent}%`"
            >
              <div
                class="kmp-progress-fill"
                :class="{ 'is-complete': isProgressComplete }"
                :style="{ width: `${progressPercent}%` }"
              ></div>
            </div>
          </div>
          <span
            v-else-if="attendanceDay && summary?.expectedCount === 0"
            class="text-[13px] text-[var(--kmp-text-muted)]"
          >
            {{ $t('attendance.dailyRoster.quick.zero') }}
          </span>
          <div class="kmp-seg-group" role="group">
            <button
              v-for="shortcut in shortcuts"
              :key="shortcut.value"
              type="button"
              :disabled="submitting"
              :aria-pressed="!searched && filter === shortcut.value"
              class="kmp-seg-btn"
              :class="{
                'is-active': !searched && filter === shortcut.value,
              }"
              @click="emit('filter', shortcut.value)"
            >
              <span>{{
                $t(`attendance.dailyRoster.quick.${shortcut.key}`)
              }}</span>
              <span
                v-if="shortcut.count !== undefined"
                class="kmp-seg-count kmp-tabular"
              >
                {{ shortcut.count }}
              </span>
            </button>
          </div>
        </div>
        <dl
          v-if="metrics.length"
          class="kmp-metric-grid grid grid-cols-6 gap-px overflow-hidden rounded-lg sm:grid-cols-5"
        >
          <div
            v-for="metric in metrics"
            :key="metric.key"
            class="kmp-metric-cell space-y-0.5 px-3 py-2 sm:!col-span-1"
            :class="
              metric.key === 'pending' || metric.key === 'unprocessedAbsence'
                ? 'col-span-3'
                : 'col-span-2'
            "
          >
            <dt class="text-[12px] text-[var(--kmp-text-muted)]">
              {{ $t(`attendance.dailyRoster.metric.${metric.key}`) }}
            </dt>
            <dd
              class="kmp-tabular m-0 text-[18px] font-semibold leading-tight"
              :class="`kmp-metric-value--${metric.tone}`"
            >
              {{ metric.value }}
            </dd>
          </div>
        </dl>
      </div>

      <div
        v-if="batchResult?.length && batchSummary"
        class="space-y-2"
        role="status"
      >
        <Alert
          :title="
            $t('attendance.dailyRoster.batchResult', {
              successful: batchSummary.successfulCount,
              failed: batchSummary.failedCount,
            })
          "
          :type="batchSummary.failedCount ? 'warning' : 'success'"
          show-icon
        >
          <template
            v-if="
              batchSummary.retryStudentIds.length > 1 && !unresolvedIds.length
            "
            #action
          >
            <Button
              :disabled="submitting"
              size="small"
              @click="emit('retryBatch', batchSummary.retryStudentIds)"
            >
              {{
                $t('attendance.dailyRoster.quick.retryVisible', {
                  count: batchSummary.retryStudentIds.length,
                })
              }}
            </Button>
          </template>
        </Alert>
        <details
          :open="batchSummary.failedCount > 0"
          class="rounded-md border px-3 py-2 text-sm"
        >
          <summary class="cursor-pointer font-medium">
            {{ $t('attendance.dailyRoster.batchDetails') }}
          </summary>
          <ul class="mt-1 divide-y">
            <li
              v-for="entry in batchSummary.ordered"
              :key="entry.studentId"
              class="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5"
            >
              <span class="font-medium">{{ entry.name }} · {{ entry.studentId }}</span>
              <span
                v-if="entry.outcome === 'success'"
                class="text-muted-foreground"
              >
                {{ $t('attendance.dailyRoster.checkedIn') }}
              </span>
              <template v-else>
                <span class="text-muted-foreground">{{ entry.reason }}</span>
                <Button
                  v-if="
                    !unresolvedIds.length &&
                    batchSummary.retryStudentIds.includes(entry.studentId)
                  "
                  :disabled="submitting"
                  size="small"
                  @click="emit('retryBatch', [entry.studentId])"
                >
                  {{ $t('attendance.dailyRoster.quick.retryOne') }}
                </Button>
                <Button
                  v-if="entry.target"
                  size="small"
                  type="link"
                  @click="emit('openBlockedDate', entry.target)"
                >
                  {{ entry.target.date }} ·
                  {{ $t('attendance.dailyRoster.openDate') }}
                </Button>
              </template>
            </li>
          </ul>
        </details>
      </div>

      <Empty
        v-if="rows.length === 0"
        :description="
          !searched &&
          filter === 'pending' &&
          summary?.pendingCount === 0 &&
          attendanceDay
            ? $t('workspace.noPending')
            : $t(
                searched || filter !== 'all'
                  ? 'attendance.dailyRoster.empty'
                  : 'attendance.dailyRoster.quick.emptyClass',
              )
        "
      >
        <Button
          v-if="searched || filter !== 'all'"
          @click="emit('filter', 'all')"
        >
          {{ $t('attendance.dailyRoster.quick.reset') }}
        </Button>
      </Empty>
      <template v-else>
        <div
          v-if="selection.eligible.length"
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-subtle)] px-3.5 py-2"
        >
          <label
            class="kmp-tabular flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[var(--kmp-text-primary)]"
          >
            <input
              :checked="selection.allSelected"
              :disabled="submitting"
              :indeterminate.prop="selection.partiallySelected"
              class="size-4 accent-[var(--kmp-primary)]"
              type="checkbox"
              @change="toggleAll"
            />
            {{
              $t('attendance.dailyRoster.quick.choose', {
                count: selection.eligible.length,
              })
            }}
          </label>
          <Button
            :disabled="
              (unresolvedIds.length > 0 &&
                !sameBatch(selection.selected, unresolvedIds)) ||
              !selection.selected.length ||
              selection.selected.length > DAILY_ROSTER_BATCH_LIMIT ||
              submitting
            "
            size="small"
            type="primary"
            @click="emit('batchCheckIn', selection.selected)"
          >
            {{
              $t(
                unresolvedIds.length
                  ? 'attendance.dailyRoster.quick.replay'
                  : 'attendance.dailyRoster.batchCheckIn',
                {
                  count: selection.selected.length,
                },
              )
            }}
          </Button>
        </div>
        <Alert
          v-if="selection.selected.length > DAILY_ROSTER_BATCH_LIMIT"
          :title="
            $t('attendance.page.batchLimit', {
              count: DAILY_ROSTER_BATCH_LIMIT,
            })
          "
          show-icon
          type="warning"
        />
        <div
          class="kmp-roster-table-wrap overflow-x-auto rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-canvas)]"
        >
          <table
            class="roster w-full border-collapse text-left text-[13.5px] md:min-w-[43rem]"
          >
            <caption class="sr-only">
              {{
                $t('attendance.dailyRoster.title')
              }}
            </caption>
            <thead
              class="border-b border-[var(--kmp-border)] bg-[var(--kmp-bg-subtle)] text-[12px] font-medium text-[var(--kmp-text-muted)]"
            >
              <tr class="h-[38px]">
                <th
                  v-if="selection.eligible.length"
                  class="w-10 px-3.5 py-2 font-medium"
                  scope="col"
                >
                  <span class="sr-only">{{
                    $t('attendance.dailyRoster.selectAll')
                  }}</span>
                </th>
                <th class="px-3.5 py-2 font-medium" scope="col">
                  {{ $t('attendance.dailyRoster.student') }}
                </th>
                <th class="px-3.5 py-2 font-medium" scope="col">
                  {{ $t('attendance.dailyRoster.attendance') }}
                </th>
                <th class="px-3.5 py-2 font-medium" scope="col">
                  {{ $t('attendance.dailyRoster.note') }}
                </th>
                <th class="px-3.5 py-2 text-right font-medium" scope="col">
                  {{ $t('attendance.dailyRoster.actions') }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--kmp-border-subtle)]">
              <tr
                v-for="row in rows"
                :key="row.studentId"
                class="kmp-roster-row transition-colors duration-100 hover:bg-[var(--kmp-bg-hover)]"
                :class="{
                  'bg-[var(--kmp-bg-active-row)]': checkedStudentIds.has(
                    row.studentId,
                  ),
                }"
              >
                <td v-if="selection.eligible.length" class="px-3.5 py-2">
                  <input
                    v-if="eligibleStudentIds.has(row.studentId)"
                    :aria-label="
                      $t('attendance.dailyRoster.selectStudent', {
                        name: `${row.name} · ${row.studentId}`,
                      })
                    "
                    :checked="checkedStudentIds.has(row.studentId)"
                    :disabled="submitting"
                    class="size-4 accent-[var(--kmp-primary)]"
                    type="checkbox"
                    @change="toggleStudent(row.studentId)"
                  />
                </td>
                <th
                  class="min-w-28 break-all px-3.5 py-2 font-medium text-[var(--kmp-text-primary)]"
                  scope="row"
                >
                  <div class="leading-tight">{{ row.name }}</div>
                  <div
                    v-if="row.clazzName"
                    class="kmp-tabular mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] font-normal text-[var(--kmp-text-muted)]"
                  >
                    <span>{{ row.clazzName }}</span>
                  </div>
                </th>
                <td class="px-3.5 py-2">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <KmpStatusPill
                      :label="$t(`attendance.dayStatus.${row.status}`)"
                      :tone="DAY_STATUS_TONE[row.status]"
                    />
                    <KmpStatusPill
                      v-if="row.historicalStatus"
                      :label="
                        $t('attendance.historicalStatus', {
                          status: $t(
                            `attendance.dayStatus.${row.historicalStatus}`,
                          ),
                        })
                      "
                      tone="neutral"
                    />
                    <KmpStatusPill
                      v-if="row.effectiveLeave"
                      :label="row.effectiveLeave"
                      tone="info"
                    />
                    <KmpStatusPill
                      v-if="row.pendingLeave"
                      :label="$t('attendance.dailyRoster.pendingLeave')"
                      tone="warning"
                    />
                    <KmpStatusPill
                      v-if="row.archived"
                      :label="$t('attendance.dailyRoster.archived')"
                      tone="neutral"
                    />
                  </div>
                </td>
                <td
                  :class="{ 'max-md:hidden': !row.note }"
                  class="whitespace-pre-wrap break-words px-3.5 py-2 text-[13px] text-[var(--kmp-text-secondary)] md:max-w-52"
                >
                  <span v-if="row.note">{{ row.note }}</span>
                  <span v-else class="text-[var(--kmp-text-muted)]">—</span>
                </td>
                <td class="px-3.5 py-2">
                  <div
                    class="kmp-row-actions flex flex-wrap items-center justify-end gap-1"
                  >
                    <Tooltip
                      v-for="capability in row.actions"
                      :key="capability.action"
                      :title="capability.disabledReason"
                    >
                      <span class="inline-flex">
                        <button
                          type="button"
                          :disabled="
                            !capability.allowed ||
                            (submitting &&
                              isDailyRosterWriteAction(capability.action))
                          "
                          class="kmp-row-action-btn"
                          :class="{
                            'kmp-row-action-btn--primary':
                              capability.action === 'checkIn' &&
                              capability.allowed,
                            'kmp-row-action-btn--write':
                              isDailyRosterWriteAction(capability.action) &&
                              capability.action !== 'checkIn',
                          }"
                          @click="
                            emit('rowAction', capability.action, row.studentId)
                          "
                        >
                          {{
                            $t(
                              `attendance.dailyRoster.action.${capability.action}`,
                            )
                          }}
                        </button>
                      </span>
                    </Tooltip>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.kmp-roster-summary {
  padding: 14px 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
}

.kmp-progress-track {
  height: 6px;
  overflow: hidden;
  border-radius: 9999px;
  background: var(--kmp-bg-hover);
}

.kmp-progress-fill {
  height: 100%;
  border-radius: 9999px;
  background: var(--kmp-primary);
  transition:
    width 220ms ease,
    background-color 220ms ease;
}

.kmp-progress-fill.is-complete {
  background: var(--kmp-status-success-dot);
}

.kmp-seg-group {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--kmp-border);
  border-radius: 7px;
  background: var(--kmp-bg-subtle);
}

.kmp-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--kmp-text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color 120ms ease,
    color 120ms ease,
    border-color 120ms ease,
    box-shadow 120ms ease;
}

.kmp-seg-btn:hover:not(:disabled) {
  color: var(--kmp-text-primary);
  background: var(--kmp-bg-hover);
}

.kmp-seg-btn.is-active {
  border-color: var(--kmp-border);
  background: var(--kmp-bg-canvas);
  color: var(--kmp-primary-text);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}

.kmp-seg-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.kmp-seg-count {
  font-size: 11.5px;
  color: var(--kmp-text-muted);
}

.kmp-seg-btn.is-active .kmp-seg-count {
  color: var(--kmp-primary-text);
}

.kmp-metric-grid {
  border: 1px solid var(--kmp-border);
  background: var(--kmp-border);
}

.kmp-metric-cell {
  background: var(--kmp-bg-subtle);
}

.kmp-metric-value--default {
  color: var(--kmp-text-primary);
}

.kmp-metric-value--success {
  color: var(--kmp-status-success-fg);
}

.kmp-metric-value--info {
  color: var(--kmp-status-info-fg);
}

.kmp-metric-value--warning {
  color: var(--kmp-status-warning-fg);
}

.kmp-metric-value--danger {
  color: var(--kmp-status-danger-fg);
}

.kmp-roster-row {
  height: var(--kmp-row-h, 48px);
}

.kmp-roster-row > td,
.kmp-roster-row > th {
  vertical-align: middle;
}

.kmp-row-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--kmp-border);
  border-radius: 6px;
  background: var(--kmp-bg-canvas);
  color: var(--kmp-text-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.kmp-row-action-btn:hover:not(:disabled) {
  border-color: var(--kmp-border-strong);
  background: var(--kmp-bg-hover);
  color: var(--kmp-text-primary);
}

.kmp-row-action-btn--primary {
  border-color: var(--kmp-primary);
  background: var(--kmp-primary-soft);
  color: var(--kmp-primary-text);
}

.kmp-row-action-btn--primary:hover:not(:disabled) {
  border-color: var(--kmp-primary);
  background: var(--kmp-primary);
  color: #ffffff;
}

.kmp-row-action-btn--write {
  color: var(--kmp-text-primary);
}

.kmp-row-action-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (width < 768px) {
  .roster,
  .roster tbody {
    display: block;
  }

  .roster thead {
    display: none;
  }

  .kmp-roster-row {
    height: auto;
  }

  .roster tr {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
    padding: 12px;
  }

  .roster td,
  .roster th {
    padding: 0;
  }

  .roster th {
    grid-column: 2;
  }

  .roster td:nth-last-child(3) {
    grid-column: 3;
    max-width: 8rem;
  }

  .roster td:nth-last-child(-n + 2) {
    grid-column: 1/-1;
    overflow-wrap: anywhere;
  }

  .kmp-row-actions {
    justify-content: flex-start;
  }

  .kmp-row-action-btn {
    min-height: 30px;
  }
}
</style>
