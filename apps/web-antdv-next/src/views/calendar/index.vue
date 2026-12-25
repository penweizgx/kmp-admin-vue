<script lang="ts" setup>
import type {
  CalendarDateFact,
  CalendarDateSource,
  CalendarDateState,
  CalendarDateType,
} from '#/api/calendar-types';
import type {
  CalendarCampus,
  CalendarChangeAction,
  CalendarChangeReceipt,
  CalendarDayDetail,
  CalendarNationalYear,
  CalendarRange,
} from '#/api/campus-calendar';

import {
  computed,
  nextTick,
  onActivated,
  onDeactivated,
  onScopeDispose,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { useAccessStore, useUserStore } from '@vben/stores';

import {
  Alert,
  Button,
  DateMonthPicker,
  DateRangePicker,
  DateYearPicker,
  Drawer,
  Empty,
  Input,
  Select,
  SpaceCompact,
  Spin,
  Tag,
} from 'antdv-next';

import {
  getCalendarDay,
  getCalendarNationalYear,
  getCalendarRange,
  listCalendarCampuses,
} from '#/api/campus-calendar';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';
import { createLatestRequest } from '#/utils/async-request';

import CalendarAuditPanel from './CalendarAuditPanel.vue';
import CalendarChangeDialog from './CalendarChangeDialog.vue';
import {
  CALENDAR_PERMISSIONS,
  CALENDAR_SOURCES,
  CALENDAR_STATES,
  calendarDayCount,
  calendarDefinitionText,
  calendarProblem,
  calendarWriteActions,
  chinaDate,
  DATE_TYPES,
  monthBounds,
  monthColumn,
  shiftCalendarMonth,
  uniqueDates,
  WEEKDAYS,
} from './model';

defineOptions({ name: 'CampusCalendarPage' });

const currentCampus = useCampusStore();

interface CalendarEditor {
  action?: CalendarChangeAction;
  dates: string[];
  day?: CalendarDayDetail;
  from: string;
  to: string;
}

const access = useAccessStore();
const user = useUserStore();
const hasSession = computed(() => !!access.accessToken);
const canReadNational = computed(() =>
  access.accessCodes.includes(CALENDAR_PERMISSIONS.read),
);
const canAccess = computed(() =>
  Object.values(CALENDAR_PERMISSIONS).some((code) =>
    access.accessCodes.includes(code),
  ),
);
const today = chinaDate();
const section = ref<'audit' | 'calendar' | 'national'>('calendar');
const mode = ref<'month' | 'range' | 'year'>('month');
const month = ref(today.slice(0, 7));
const rangeFrom = ref(monthBounds(month.value).from);
const rangeTo = ref(monthBounds(month.value).to);
const year = computed(() => Number(month.value.slice(0, 4)));
const nationalYear = ref(String(year.value));
const nationalData = ref<CalendarNationalYear>();
const rangeState = ref<CalendarDateState>();
const rangeSource = ref<CalendarDateSource>();
const rangeType = ref<CalendarDateType>();
const campusId = ref<string>();
const auditCampusId = ref<string>();
const campuses = ref<CalendarCampus[]>();
const range = ref<CalendarRange>();
const resultScope = ref('');
const loadingCampuses = ref(false);
const loadingRange = ref(false);
const loadingNational = ref(false);
const campusError = ref('');
const rangeError = ref('');
const nationalError = ref('');
const detailOpen = ref(false);
const detail = ref<CalendarDayDetail>();
const detailDate = ref('');
const detailError = ref('');
const detailLoading = ref(false);
let detailTrigger: HTMLElement | undefined;
const selectingDates = ref(false);
const selectedDates = ref<string[]>([]);
const editor = ref<CalendarEditor>();
const receipt = ref<CalendarChangeReceipt>();
const writeProblem = ref('');
const auditDate = ref<string>();
const auditBatch = ref<string>();
const auditRefresh = ref(0);

const tenantScope = shallowRef(new AbortController());
const campusScope = shallowRef(new AbortController());
const campusRequest = createLatestRequest();
const rangeRequest = createLatestRequest();
const nationalRequest = createLatestRequest();
const detailRequest = createLatestRequest();

const listed = computed(
  () =>
    campuses.value?.filter((campus) => campus.lifecycle !== 'DELETED') ?? [],
);
const auditCampuses = computed(
  () => campuses.value?.filter((campus) => campus.canReadLogs) ?? [],
);
const current = computed(() =>
  listed.value.find((campus) => campus.campusId === campusId.value),
);
const writeActions = computed(() =>
  calendarWriteActions(current.value, access.accessCodes, access.platformAdmin),
);
const selectableCalendar = computed(
  () => current.value?.canRead || writeActions.value.length > 0,
);
const showCampusAccess = computed(
  () => access.currentTenantId && canAccess.value,
);
const showAudit = computed(
  () =>
    auditCampuses.value.length > 0 ||
    access.accessCodes.includes(CALENDAR_PERMISSIONS.logs),
);
const daysByDate = computed(
  () => new Map(range.value?.days.map((fact) => [fact.date, fact])),
);
const calendarDays = computed(() => {
  const bounds = monthBounds(month.value);
  return Array.from(
    { length: calendarDayCount(bounds.from, bounds.to) },
    (_, index) => {
      const date = `${month.value}-${String(index + 1).padStart(2, '0')}`;
      return { date, day: index + 1, fact: daysByDate.value.get(date) };
    },
  );
});
const yearMonths = computed(() =>
  Array.from({ length: 12 }, (_, index) => {
    const key = `${year.value}-${String(index + 1).padStart(2, '0')}`;
    const days =
      range.value?.days.filter((day) => day.date.startsWith(key)) ?? [];
    return {
      key,
      normal: days.filter((day) => day.effective.state === 'NORMAL').length,
      rest: days.filter((day) => day.effective.state === 'REST').length,
    };
  }),
);
const rangeDaysShown = ref(30);

const stateOptions = computed(() =>
  CALENDAR_STATES.map((value) => ({
    label: $t(`campusCalendar.states.${value}`),
    value,
  })),
);
const typeOptions = computed(() =>
  DATE_TYPES.map((value) => ({
    label: $t(`campusCalendar.types.${value}`),
    value,
  })),
);
const sourceOptions = computed(() =>
  CALENDAR_SOURCES.map((value) => ({
    label: $t(`campusCalendar.sources.${value}`),
    value,
  })),
);

function campusLabel(campus: CalendarCampus) {
  return campus.lifecycle === 'ACTIVE'
    ? campus.name
    : `${campus.name} · ${$t(`campusCalendar.lifecycle.${campus.lifecycle}`)}`;
}

function reportProblem(error: unknown) {
  const kind = calendarProblem(error);
  return kind === 'uncertain' ? 'request' : kind;
}

function formatChinaDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(value));
}

function loadCampuses() {
  if (!showCampusAccess.value || !hasSession.value) return;
  const signal = tenantScope.value.signal;
  loadingCampuses.value = true;
  campusError.value = '';
  void campusRequest.run(() => listCalendarCampuses(signal), {
    onError: (error) => {
      campusError.value = reportProblem(error);
      campuses.value = undefined;
      campusId.value = undefined;
      auditCampusId.value = undefined;
    },
    onResult: (items) => {
      campuses.value = items.filter(
        (item) => item.campusId === currentCampus.campusId,
      );
      campusId.value = listed.value[0]?.campusId;
      auditCampusId.value = auditCampuses.value[0]?.campusId;
    },
    onSettled: () => (loadingCampuses.value = false),
  });
}

function visibleBounds() {
  if (mode.value === 'range')
    return { from: rangeFrom.value, to: rangeTo.value };
  if (mode.value === 'year') {
    return { from: `${year.value}-01-01`, to: `${year.value}-12-31` };
  }
  return monthBounds(month.value);
}

function loadRange() {
  rangeRequest.invalidate();
  range.value = undefined;
  rangeError.value = '';
  loadingRange.value = false;
  rangeDaysShown.value = 30;
  const campus = current.value;
  if (!campus?.canRead || section.value !== 'calendar') return;
  const rangeMode = mode.value === 'range';
  const bounds = visibleBounds();
  const count = calendarDayCount(bounds.from, bounds.to);
  if (count < 1 || count > 732) {
    rangeError.value = count > 732 ? 'rangeLimit' : 'invalidRange';
    return;
  }
  const signal = campusScope.value.signal;
  const query = {
    ...bounds,
    ...(rangeMode
      ? {
          source: rangeSource.value,
          state: rangeState.value,
          type: rangeType.value,
        }
      : {}),
  };
  loadingRange.value = true;
  void rangeRequest.run(
    () => getCalendarRange(campus.campusId, query, signal),
    {
      onError: (error) => (rangeError.value = reportProblem(error)),
      onResult: (value) => {
        resultScope.value = [
          campusLabel(campus),
          `${query.from} – ${query.to}`,
        ].join(' · ');
        range.value = value;
      },
      onSettled: () => (loadingRange.value = false),
    },
  );
}

function loadNational() {
  nationalRequest.invalidate();
  nationalData.value = undefined;
  nationalError.value = '';
  loadingNational.value = false;
  if (
    !showCampusAccess.value ||
    !canReadNational.value ||
    section.value !== 'national'
  )
    return;
  if (!/^[1-9]\d{3}$/.test(nationalYear.value)) {
    nationalError.value = 'invalidYear';
    return;
  }
  const target = Number(nationalYear.value);
  const signal = tenantScope.value.signal;
  loadingNational.value = true;
  void nationalRequest.run(() => getCalendarNationalYear(target, signal), {
    onError: (error) => (nationalError.value = reportProblem(error)),
    onResult: (value) => (nationalData.value = value),
    onSettled: () => (loadingNational.value = false),
  });
}

function showMonth(value: string) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)) return;
  month.value = value;
}

function showPickedPeriod(value: string | string[], yearOnly = false) {
  if (typeof value !== 'string') return;
  showMonth(yearOnly ? `${value}-01` : value);
}

function setRangeDates(dates: [string, string] | null) {
  rangeFrom.value = dates?.[0] ?? '';
  rangeTo.value = dates?.[1] ?? '';
}

function closeDetail() {
  detailRequest.invalidate();
  detail.value = undefined;
  detailOpen.value = false;
  detailLoading.value = false;
  detailError.value = '';
}

function restoreDetailFocus(open: boolean) {
  if (open || detailOpen.value) return;
  const trigger = detailTrigger;
  detailTrigger = undefined;
  if (trigger?.isConnected && !editor.value) {
    void nextTick(() => trigger.focus({ preventScroll: true }));
  }
}

function openDetail(date: string) {
  const campus = current.value;
  if (!campus?.canRead) return;
  const signal = campusScope.value.signal;
  detailOpen.value = true;
  detailDate.value = date;
  detail.value = undefined;
  detailError.value = '';
  detailLoading.value = true;
  void detailRequest.run(() => getCalendarDay(campus.campusId, date, signal), {
    onError: (error) => (detailError.value = reportProblem(error)),
    onResult: (value) => (detail.value = value),
    onSettled: () => (detailLoading.value = false),
  });
}

function selectDay(date: string, event: MouseEvent) {
  if (!selectingDates.value) {
    if (event.currentTarget instanceof HTMLElement) {
      detailTrigger = event.currentTarget;
    }
    openDetail(date);
    return;
  }
  if (selectedDates.value.includes(date)) {
    selectedDates.value = selectedDates.value.filter((item) => item !== date);
  } else if (selectedDates.value.length < 366) {
    selectedDates.value = uniqueDates([...selectedDates.value, date]);
  }
}

function calendarDayLabel(date: string, fact?: CalendarDateFact) {
  if (!fact) return date;
  const { source, state, type } = fact.effective;
  return [
    date,
    $t(`campusCalendar.states.${state}`),
    $t(`campusCalendar.types.${type}`),
    $t(`campusCalendar.sources.${source}`),
  ].join(' · ');
}

function openEditor(
  day?: CalendarDayDetail,
  action?: CalendarChangeAction,
  dates: string[] = [],
) {
  if (writeActions.value.length === 0) return;
  const bounds = visibleBounds();
  writeProblem.value = '';
  receipt.value = undefined;
  editor.value = { ...bounds, action, dates: [...dates], day };
  if (day) closeDetail();
}

function openSelectedDatesEditor() {
  if (selectedDates.value.length > 0) {
    openEditor(undefined, undefined, selectedDates.value);
  }
}

function refreshAfterWrite() {
  loadRange();
  auditRefresh.value += 1;
}

function onSaved(value: CalendarChangeReceipt) {
  editor.value = undefined;
  receipt.value = value;
  selectingDates.value = false;
  selectedDates.value = [];
  refreshAfterWrite();
}

function onInvalidated(problem: string) {
  writeProblem.value = problem;
  editor.value = undefined;
  loadCampuses();
  loadRange();
}

function openAudit(date?: string, batch?: string) {
  if (!current.value?.canReadLogs) return;
  auditDate.value = date;
  auditBatch.value = batch;
  auditCampusId.value = current.value.campusId;
  closeDetail();
  section.value = 'audit';
}

function resetCampus() {
  campusScope.value.abort();
  campusScope.value = new AbortController();
  rangeRequest.invalidate();
  editor.value = undefined;
  receipt.value = undefined;
  writeProblem.value = '';
  selectingDates.value = false;
  selectedDates.value = [];
  closeDetail();
}

function resetTenant() {
  tenantScope.value.abort();
  tenantScope.value = new AbortController();
  campusRequest.invalidate();
  nationalRequest.invalidate();
  resetCampus();
  campusId.value = undefined;
  auditCampusId.value = undefined;
  campuses.value = undefined;
  auditDate.value = undefined;
  auditBatch.value = undefined;
  loadingCampuses.value = false;
  loadingNational.value = false;
  campusError.value = '';
  nationalError.value = '';
  nationalData.value = undefined;
  section.value = 'calendar';
}

watch(
  () => [
    access.currentTenantId,
    user.userInfo?.userId,
    hasSession.value,
    access.platformAdmin,
    access.accessCodes.join(' '),
  ],
  () => {
    resetTenant();
    loadCampuses();
  },
  { flush: 'sync', immediate: true },
);
watch(campusId, resetCampus, { flush: 'sync' });
watch(
  [
    current,
    section,
    mode,
    month,
    rangeFrom,
    rangeTo,
    rangeState,
    rangeSource,
    rangeType,
  ],
  loadRange,
);
watch([section, nationalYear], loadNational);
watch(
  [section, month, mode, rangeFrom, rangeTo, rangeState, rangeType],
  closeDetail,
);
watch(section, () => {
  editor.value = undefined;
  selectingDates.value = false;
  selectedDates.value = [];
});

onActivated(() => {
  loadRange();
  loadNational();
});
onDeactivated(resetCampus);
onScopeDispose(() => {
  tenantScope.value.abort();
  campusScope.value.abort();
  for (const request of [
    campusRequest,
    rangeRequest,
    nationalRequest,
    detailRequest,
  ]) {
    request.invalidate();
  }
});
</script>

<template>
  <div class="kmp-calendar-page p-5">
    <KmpPageHeader
      :badge="showCampusAccess && current ? campusLabel(current) : undefined"
      :title="$t('campusCalendar.title')"
    >
      <template v-if="showCampusAccess && section === 'calendar'" #actions>
        <Button
          v-if="current"
          @click="
            loadCampuses();
            loadRange();
          "
        >
          {{ $t('campusCalendar.refresh') }}
        </Button>
        <Button
          v-if="writeActions.length"
          type="primary"
          @click="openEditor()"
        >
          {{ $t('campusCalendar.change.batch') }}
        </Button>
      </template>
    </KmpPageHeader>

    <Alert
      v-if="!showCampusAccess"
      show-icon
      type="warning"
      :message="
        $t(
          access.currentTenantId
            ? 'campusCalendar.errors.forbidden'
            : 'campusCalendar.errors.tenantRequired',
        )
      "
    />
    <div v-else class="kmp-calendar-shell">
      <nav
        class="kmp-calendar-nav mb-4 flex flex-wrap gap-1 pb-2"
        :aria-label="$t('campusCalendar.title')"
      >
        <Button
          size="small"
          :type="section === 'calendar' ? 'default' : 'text'"
          :aria-pressed="section === 'calendar'"
          @click="section = 'calendar'"
        >
          {{ $t('campusCalendar.calendar') }}
        </Button>
        <Button
          v-if="canReadNational"
          size="small"
          :type="section === 'national' ? 'default' : 'text'"
          :aria-pressed="section === 'national'"
          @click="section = 'national'"
        >
          {{ $t('campusCalendar.national') }}
        </Button>
        <Button
          v-if="showAudit"
          size="small"
          :type="section === 'audit' ? 'default' : 'text'"
          :aria-pressed="section === 'audit'"
          @click="
            section = 'audit';
            auditDate = undefined;
            auditBatch = undefined;
          "
        >
          {{ $t('campusCalendar.audit.title') }}
        </Button>
      </nav>

      <section v-if="section === 'national'" class="grid gap-4">
        <form
          class="kmp-control-bar flex flex-wrap items-end gap-2"
          @submit.prevent="loadNational"
        >
          <label class="grid max-w-36 gap-1">
            <span class="text-xs text-muted-foreground">{{
              $t('campusCalendar.year')
            }}</span>
            <Input
              v-model:value="nationalYear"
              class="kmp-tabular"
              type="number"
              min="1000"
              max="9999"
            />
          </label>
          <Button html-type="submit">{{ $t('campusCalendar.refresh') }}</Button>
        </form>
        <Spin v-if="loadingNational" />
        <Alert
          v-else-if="nationalError"
          show-icon
          type="error"
          :message="$t(`campusCalendar.errors.${nationalError}`)"
        />
        <template v-else-if="nationalData">
          <Alert
            show-icon
            :type="nationalData.published ? 'success' : 'info'"
            :message="
              $t(
                nationalData.published
                  ? 'campusCalendar.published'
                  : 'campusCalendar.unpublished',
                { year: nationalData.year },
              )
            "
            :description="
              nationalData.publishedAt
                ? $t('campusCalendar.publishedAt', {
                    time: formatChinaDateTime(nationalData.publishedAt),
                  })
                : undefined
            "
          />
          <Empty
            v-if="nationalData.published && !nationalData.days.length"
            :description="$t('campusCalendar.noNationalDays')"
          />
          <table
            v-else-if="nationalData.days.length"
            class="kmp-hairline-table w-full border-collapse text-left"
          >
            <thead class="bg-accent">
              <tr>
                <th class="px-3 py-2" scope="col">
                  {{ $t('campusCalendar.date') }}
                </th>
                <th class="px-3 py-2" scope="col">
                  {{ $t('campusCalendar.type') }}
                </th>
                <th class="px-3 py-2" scope="col">
                  {{ $t('campusCalendar.holidayName') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="day in nationalData.days"
                :key="day.date"
                class="border-b border-border"
              >
                <td class="kmp-tabular px-3 py-2">{{ day.date }}</td>
                <td class="px-3 py-2">
                  {{ $t(`campusCalendar.types.${day.type}`) }}
                </td>
                <td class="px-3 py-2">{{ day.holidayName }}</td>
              </tr>
            </tbody>
          </table>
        </template>
      </section>

      <Spin v-else-if="loadingCampuses && !campuses" />
      <Alert
        v-else-if="campusError"
        :message="$t(`campusCalendar.errors.${campusError}`)"
        show-icon
        type="error"
      >
        <template #action>
          <Button @click="loadCampuses">
            {{ $t('campusCalendar.refresh') }}
          </Button>
        </template>
      </Alert>

      <section v-else-if="section === 'audit'" class="grid gap-4">
        <CalendarAuditPanel
          v-if="auditCampusId"
          :key="`${auditCampusId}:${auditRefresh}`"
          :campus-id="auditCampusId"
          :initial-batch="auditBatch"
          :initial-date="auditDate"
          :signal="tenantScope.signal"
        />
        <Empty v-else :description="$t('campusCalendar.noAuditCampus')" />
      </section>

      <section v-else class="grid grid-cols-1 gap-3">
        <Empty v-if="!current" :description="$t('campusCalendar.noCampus')" />
        <template v-else>
          <Alert
            v-if="writeProblem"
            show-icon
            type="warning"
            :message="$t(`campusCalendar.errors.${writeProblem}`)"
          />
          <Alert
            v-if="current.lifecycle === 'INACTIVE'"
            show-icon
            type="info"
            :message="$t('campusCalendar.inactive')"
          />
          <Alert
            v-else-if="access.platformAdmin"
            show-icon
            type="info"
            :message="$t('campusCalendar.platformReadOnly')"
          />
          <Alert
            v-if="!current.canRead"
            show-icon
            type="warning"
            :message="$t('campusCalendar.errors.forbidden')"
          />

          <template v-if="current.canRead">
            <div
              class="kmp-control-bar flex flex-wrap items-center justify-between gap-3"
              data-testid="kmp-calendar-control-bar"
            >
              <nav
                class="flex flex-wrap gap-2"
                :aria-label="$t('campusCalendar.view')"
              >
                <Button
                  v-for="option in ['month', 'year', 'range'] as const"
                  :key="option"
                  size="small"
                  :type="mode === option ? 'default' : 'text'"
                  :aria-pressed="mode === option"
                  @click="mode = option"
                >
                  {{ $t(`campusCalendar.modes.${option}`) }}
                </Button>
              </nav>
              <div
                v-if="mode !== 'range'"
                class="min-w-0 max-w-full overflow-x-auto"
              >
                <SpaceCompact class="w-max">
                  <Button
                    @click="
                      showMonth(
                        shiftCalendarMonth(month, mode === 'year' ? -12 : -1),
                      )
                    "
                  >
                    {{ $t('campusCalendar.previousPeriod') }}
                  </Button>
                  <DateMonthPicker
                    v-if="mode === 'month'"
                    class="kmp-tabular w-36"
                    format="YYYY-MM"
                    value-format="YYYY-MM"
                    :allow-clear="false"
                    :value="month"
                    :aria-label="$t('campusCalendar.modes.month')"
                    @change="(_date, value) => showPickedPeriod(value)"
                  />
                  <DateYearPicker
                    v-else
                    class="kmp-tabular w-28"
                    format="YYYY"
                    value-format="YYYY"
                    :allow-clear="false"
                    :value="String(year)"
                    :aria-label="$t('campusCalendar.year')"
                    @change="(_date, value) => showPickedPeriod(value, true)"
                  />
                  <Button
                    @click="
                      showMonth(
                        shiftCalendarMonth(month, mode === 'year' ? 12 : 1),
                      )
                    "
                  >
                    {{ $t('campusCalendar.nextPeriod') }}
                  </Button>
                  <Button @click="showMonth(today.slice(0, 7))">
                    {{ $t('campusCalendar.today') }}
                  </Button>
                </SpaceCompact>
              </div>
            </div>

            <div
              v-if="mode === 'range'"
              class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
            >
              <div class="grid min-w-0 gap-1 sm:col-span-2">
                <div class="grid grid-cols-2 gap-2">
                  <label for="campus-calendar-range-from">
                    {{ $t('campusCalendar.from') }}
                  </label>
                  <label for="campus-calendar-range-to">
                    {{ $t('campusCalendar.to') }}
                  </label>
                </div>
                <DateRangePicker
                  :id="{
                    start: 'campus-calendar-range-from',
                    end: 'campus-calendar-range-to',
                  }"
                  class="w-full min-w-0"
                  format="YYYY-MM-DD"
                  value-format="YYYY-MM-DD"
                  :order="false"
                  :placeholder="[
                    $t('campusCalendar.from'),
                    $t('campusCalendar.to'),
                  ]"
                  :value="rangeFrom && rangeTo ? [rangeFrom, rangeTo] : null"
                  @change="(_dates, dates) => setRangeDates(dates)"
                />
              </div>
              <label class="grid gap-1"><span>{{ $t('campusCalendar.state') }}</span><Select
                  v-model:value="rangeState"
                  :options="stateOptions"
                  allow-clear
              /></label>
              <label class="grid gap-1"><span>{{ $t('campusCalendar.type') }}</span><Select
                  v-model:value="rangeType"
                  :options="typeOptions"
                  allow-clear
              /></label>
              <label class="grid gap-1"><span>{{ $t('campusCalendar.source') }}</span><Select
                  v-model:value="rangeSource"
                  :options="sourceOptions"
                  allow-clear
              /></label>
            </div>

            <div
              v-if="range"
              class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm"
            >
              <div
                class="kmp-tabular flex flex-wrap items-center gap-x-3 gap-y-1"
              >
                <strong class="font-medium">{{ resultScope }}</strong>
                <span>{{
                  $t('campusCalendar.summary.total', {
                    count: range.days.length,
                  })
                }}</span>
                <span
                  v-for="state in CALENDAR_STATES"
                  :key="state"
                  class="text-muted-foreground"
                >
                  {{
                    $t(`campusCalendar.summary.${state}`, {
                      count: range.summary.byState[state] ?? 0,
                    })
                  }}
                </span>
                <details v-if="Object.keys(range.summary.byType).length">
                  <summary class="cursor-pointer text-primary">
                    {{ $t('campusCalendar.summary.breakdown') }}
                  </summary>
                  <ul class="m-0 mt-2 flex list-none flex-wrap gap-1 p-0">
                    <li v-for="(count, key) in range.summary.byType" :key="key">
                      <Tag class="kmp-tabular">
                        {{ $t(`campusCalendar.types.${key}`) }} ·
                        {{ count }}
                      </Tag>
                    </li>
                  </ul>
                </details>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="publication in range.yearPublications"
                  :key="publication.year"
                  :title="
                    publication.publishedAt
                      ? $t('campusCalendar.publishedAt', {
                          time: formatChinaDateTime(publication.publishedAt),
                        })
                      : undefined
                  "
                >
                  <KmpStatusPill
                    :label="
                      $t(
                        publication.published
                          ? 'campusCalendar.published'
                          : 'campusCalendar.unpublished',
                        { year: publication.year },
                      )
                    "
                    :tone="publication.published ? 'success' : 'warning'"
                  />
                </span>
              </div>
            </div>

            <div
              v-if="writeActions.length && mode !== 'year'"
              class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
              :class="{
                'rounded-md border border-border px-3 py-2':
                  selectingDates || selectedDates.length > 0,
              }"
            >
              <Button
                size="small"
                type="text"
                :aria-pressed="selectingDates"
                @click="selectingDates = !selectingDates"
              >
                {{
                  $t(
                    selectingDates
                      ? 'campusCalendar.change.finishSelection'
                      : 'campusCalendar.change.selectDays',
                  )
                }}
              </Button>
              <span
                v-if="selectingDates || selectedDates.length"
                aria-live="polite"
              >
                {{
                  $t('campusCalendar.change.selected', {
                    count: selectedDates.length,
                  })
                }}
              </span>
              <template v-if="selectedDates.length">
                <details>
                  <summary class="cursor-pointer text-primary">
                    {{ $t('campusCalendar.change.reviewDates') }}
                  </summary>
                  <ul
                    class="m-0 mt-2 flex max-h-24 list-none flex-wrap gap-1 overflow-y-auto p-0"
                  >
                    <li v-for="date in selectedDates" :key="date">
                      <Tag>{{ date }}</Tag>
                    </li>
                  </ul>
                </details>
              </template>
              <template v-if="selectingDates || selectedDates.length">
                <Button
                  size="small"
                  type="text"
                  :disabled="!selectedDates.length"
                  @click="selectedDates = []"
                >
                  {{ $t('campusCalendar.change.clearDates') }}
                </Button>
                <Button
                  size="small"
                  :disabled="!selectedDates.length"
                  @click="openSelectedDatesEditor"
                >
                  {{ $t('campusCalendar.change.continue') }}
                </Button>
              </template>
            </div>

            <Spin v-if="loadingRange" />
            <Alert
              v-else-if="rangeError"
              show-icon
              type="error"
              :message="$t(`campusCalendar.errors.${rangeError}`)"
            />
            <template v-else-if="range">
              <div v-if="mode === 'month'" class="overflow-x-auto">
                <div class="grid min-w-[38rem] grid-cols-7 gap-1">
                  <span
                    v-for="weekday in WEEKDAYS"
                    :key="weekday"
                    class="px-2 py-1 text-center text-xs font-medium text-muted-foreground"
                    >{{ $t(`campusCalendar.weekdays.${weekday}`) }}</span>
                  <button
                    v-for="({ date, day, fact }, index) in calendarDays"
                    :key="date"
                    type="button"
                    class="min-h-14 rounded border border-border p-1.5 text-left align-top hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    :class="
                      selectedDates.includes(date)
                        ? 'bg-primary/10 ring-1 ring-primary'
                        : fact?.effective.state === 'REST'
                          ? 'bg-accent/60'
                          : 'bg-background'
                    "
                    :aria-label="calendarDayLabel(date, fact)"
                    :aria-pressed="
                      selectingDates ? selectedDates.includes(date) : undefined
                    "
                    :style="
                      index === 0
                        ? { gridColumnStart: monthColumn(month) }
                        : undefined
                    "
                    @click="selectDay(date, $event)"
                  >
                    <span
                      class="flex items-center gap-1 text-sm font-semibold tabular-nums"
                    >
                      {{ day }}
                      <Tag
                        v-if="fact?.effective.type === 'NATIONAL_HOLIDAY'"
                        class="m-0"
                        color="red"
                        variant="filled"
                        aria-hidden="true"
                        :title="$t('campusCalendar.types.NATIONAL_HOLIDAY')"
                      >
                        {{ $t('campusCalendar.markers.holiday') }}
                      </Tag>
                      <Tag
                        v-else-if="
                          fact?.effective.type === 'NATIONAL_MAKEUP_WORKDAY'
                        "
                        class="m-0"
                        color="green"
                        variant="filled"
                        aria-hidden="true"
                        :title="
                          $t('campusCalendar.types.NATIONAL_MAKEUP_WORKDAY')
                        "
                      >
                        {{ $t('campusCalendar.markers.makeup') }}
                      </Tag>
                      <span
                        v-if="selectedDates.includes(date)"
                        aria-hidden="true"
                        >✓</span>
                    </span>
                    <span
                      v-if="date === today"
                      class="block text-xs text-primary"
                    >
                      {{ $t('campusCalendar.today') }}
                    </span>
                    <template
                      v-if="fact && fact.effective.source !== 'NATURAL'"
                    >
                      <span class="block break-words text-xs">{{
                        $t(`campusCalendar.types.${fact.effective.type}`)
                      }}</span>
                      <span class="block break-words text-xs">{{
                        $t(`campusCalendar.sources.${fact.effective.source}`)
                      }}</span>
                    </template>
                  </button>
                </div>
              </div>

              <div
                v-else-if="mode === 'year'"
                class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              >
                <button
                  v-for="item in yearMonths"
                  :key="item.key"
                  type="button"
                  class="grid gap-1 rounded-md border border-border bg-background p-4 text-left hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  @click="
                    showMonth(item.key);
                    mode = 'month';
                  "
                >
                  <strong class="kmp-tabular">{{ item.key }}</strong>
                  <span class="kmp-tabular text-sm text-muted-foreground">{{ $t('campusCalendar.states.NORMAL') }} ·
                    {{ item.normal }}</span>
                  <span class="kmp-tabular text-sm text-muted-foreground">{{ $t('campusCalendar.states.REST') }} ·
                    {{ item.rest }}</span>
                </button>
              </div>

              <Empty
                v-else-if="!range.days.length"
                :description="$t('campusCalendar.noRangeDays')"
              />
              <div v-else class="overflow-x-auto">
                <table class="w-full min-w-[34rem] border-collapse text-left">
                  <thead class="bg-accent">
                    <tr>
                      <th class="px-3 py-2" scope="col">
                        {{ $t('campusCalendar.date') }}
                      </th>
                      <th class="px-3 py-2" scope="col">
                        {{ $t('campusCalendar.state') }}
                      </th>
                      <th class="px-3 py-2" scope="col">
                        {{ $t('campusCalendar.type') }}
                      </th>
                      <th class="px-3 py-2" scope="col">
                        {{ $t('campusCalendar.source') }}
                      </th>
                      <th class="px-3 py-2" scope="col">
                        {{ $t('campusCalendar.description') }}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="fact in range.days.slice(0, rangeDaysShown)"
                      :key="fact.date"
                      class="border-b border-border"
                    >
                      <th class="kmp-tabular px-3 py-2 font-normal" scope="row">
                        <Button
                          class="kmp-tabular"
                          type="link"
                          :aria-pressed="
                            selectingDates
                              ? selectedDates.includes(fact.date)
                              : undefined
                          "
                          @click="selectDay(fact.date, $event)"
                        >
                          {{ fact.date }}
                          {{
                            selectingDates && selectedDates.includes(fact.date)
                              ? '✓'
                              : ''
                          }}
                        </Button>
                      </th>
                      <td class="px-3 py-2">
                        {{
                          $t(`campusCalendar.states.${fact.effective.state}`)
                        }}
                      </td>
                      <td class="px-3 py-2">
                        {{ $t(`campusCalendar.types.${fact.effective.type}`) }}
                      </td>
                      <td class="px-3 py-2">
                        {{
                          $t(`campusCalendar.sources.${fact.effective.source}`)
                        }}
                      </td>
                      <td class="px-3 py-2">
                        {{ fact.effective.description ?? '—' }}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <Button
                  v-if="rangeDaysShown < range.days.length"
                  class="mt-3"
                  @click="rangeDaysShown += 30"
                >
                  {{ $t('campusCalendar.more') }}
                </Button>
              </div>
            </template>
          </template>

          <Alert
            v-if="receipt"
            show-icon
            :message="
              $t(
                receipt.changedCount
                  ? 'campusCalendar.change.receipt'
                  : 'campusCalendar.change.noChanges',
                {
                  changed: receipt.changedCount,
                  effective: receipt.effectiveChangedCount,
                  skipped: receipt.skippedCount,
                },
              )
            "
            :type="receipt.changedCount ? 'success' : 'info'"
          >
            <template v-if="receipt.batchId && current.canReadLogs" #action>
              <Button
                @click="openAudit(undefined, receipt.batchId ?? undefined)"
              >
                {{ $t('campusCalendar.audit.openBatch') }}
              </Button>
            </template>
          </Alert>
        </template>
      </section>
    </div>

    <Drawer
      :open="detailOpen"
      :title="$t('campusCalendar.dayDetail', { date: detailDate })"
      size="min(520px, 100vw)"
      :after-open-change="restoreDetailFocus"
      @close="closeDetail"
    >
      <Spin v-if="detailLoading" />
      <Alert
        v-else-if="detailError"
        show-icon
        type="error"
        :message="$t(`campusCalendar.errors.${detailError}`)"
      >
        <template #action>
          <Button @click="openDetail(detailDate)">
            {{ $t('campusCalendar.refresh') }}
          </Button>
        </template>
      </Alert>
      <div v-else-if="detail" class="grid gap-3">
        <section class="rounded-md border border-border p-3">
          <h3 class="mb-1 text-sm font-semibold">
            {{ $t('campusCalendar.layers.effective') }}
          </h3>
          <p class="m-0 text-lg font-semibold">
            {{ $t(`campusCalendar.states.${detail.fact.effective.state}`) }} ·
            {{ $t(`campusCalendar.types.${detail.fact.effective.type}`) }}
          </p>
          <p class="mb-0 mt-1 break-words text-sm text-muted-foreground">
            {{ $t('campusCalendar.source') }} ·
            {{ $t(`campusCalendar.sources.${detail.fact.effective.source}`) }}
            <template v-if="calendarDefinitionText(detail.fact.effective)">
              · {{ calendarDefinitionText(detail.fact.effective) }}
            </template>
          </p>
        </section>
        <div
          class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
        >
          <span>{{
            $t(`campusCalendar.weekdays.${detail.fact.weekday}`)
          }}</span>
          <KmpStatusPill
            :label="
              $t(
                detail.yearPublication.published
                  ? 'campusCalendar.published'
                  : 'campusCalendar.unpublished',
                { year: detail.yearPublication.year },
              )
            "
            :tone="detail.yearPublication.published ? 'success' : 'warning'"
          />
        </div>
        <dl class="m-0 divide-y divide-border">
          <div
            v-for="layer in ['natural', 'national', 'campus'] as const"
            :key="layer"
            class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-2 text-sm"
          >
            <dt class="font-medium">
              {{ $t(`campusCalendar.layers.${layer}`) }}
            </dt>
            <dd class="m-0 break-words text-muted-foreground">
              <template v-if="detail.fact[layer]">
                {{ $t(`campusCalendar.states.${detail.fact[layer]?.state}`) }} ·
                {{ $t(`campusCalendar.types.${detail.fact[layer]?.type}`) }}
                <template v-if="calendarDefinitionText(detail.fact[layer])">
                  · {{ calendarDefinitionText(detail.fact[layer]) }}
                </template>
              </template>
              <template v-else>
                {{ $t('campusCalendar.noDefinition') }}
              </template>
            </dd>
          </div>
        </dl>
      </div>
      <template v-if="detail" #footer>
        <div class="flex flex-wrap gap-2">
          <Button
            v-if="writeActions.includes('SET')"
            type="primary"
            @click="openEditor(detail, 'SET')"
          >
            {{
              $t(
                detail.fact.campus
                  ? 'campusCalendar.change.edit'
                  : 'campusCalendar.change.add',
              )
            }}
          </Button>
          <Button
            v-if="writeActions.includes('DELETE') && detail.fact.campus"
            danger
            @click="openEditor(detail, 'DELETE')"
          >
            {{ $t('campusCalendar.change.actions.DELETE') }}
          </Button>
          <Button v-if="current?.canReadLogs" @click="openAudit(detailDate)">
            {{ $t('campusCalendar.audit.openDay') }}
          </Button>
        </div>
      </template>
    </Drawer>

    <CalendarChangeDialog
      v-if="editor && current && selectableCalendar"
      :actions="writeActions"
      :campus-id="current.campusId"
      :campus-name="current.name"
      :initial-action="editor.action"
      :initial-dates="editor.dates"
      :initial-day="editor.day"
      :initial-from="editor.from"
      :initial-to="editor.to"
      :scope-signal="campusScope.signal"
      @close="editor = undefined"
      @invalidated="onInvalidated"
      @saved="onSaved"
      @verify="refreshAfterWrite"
    />
  </div>
</template>

<style scoped>
.kmp-calendar-nav {
  border-bottom: 1px solid var(--kmp-border);
}

.kmp-control-bar {
  padding: 10px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.kmp-hairline-table {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  overflow: hidden;
}
</style>
