<script lang="ts" setup>
import type {
  CalendarDateState,
  CampusCalendarDateType,
} from '#/api/calendar-types';
import type {
  CalendarChangeAction,
  CalendarChangePreview,
  CalendarChangeReceipt,
  CalendarChangeSelection,
  CalendarDayDetail,
  CalendarWeekday,
} from '#/api/campus-calendar';

import { computed, onScopeDispose, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Input,
  Modal,
  Select,
  Tag,
} from 'antdv-next';

import {
  confirmCalendarChange,
  getCalendarDay,
  previewCalendarChange,
} from '#/api/campus-calendar';
import { $t } from '#/locales';
import { createLatestRequest } from '#/utils/async-request';

import {
  CALENDAR_STATES,
  calendarDayCount,
  calendarDefinitionText,
  calendarFields,
  calendarProblem,
  CAMPUS_TYPES,
  createChangeDraft,
  fitsCalendarText,
  hasReason,
  isCalendarDate,
  needsRemark,
  uniqueDates,
  WEEKDAYS,
} from './model';

const props = defineProps<{
  actions: CalendarChangeAction[];
  campusId: string;
  campusName: string;
  initialAction?: CalendarChangeAction;
  initialDates: string[];
  initialDay?: CalendarDayDetail;
  initialFrom: string;
  initialTo: string;
  scopeSignal: AbortSignal;
}>();

const emit = defineEmits<{
  close: [];
  invalidated: [problem: string];
  saved: [receipt: CalendarChangeReceipt];
  verify: [];
}>();

const controller = new AbortController();
const signal = AbortSignal.any([controller.signal, props.scopeSignal]);
const request = createLatestRequest();

const action = ref<CalendarChangeAction>(
  props.initialAction ?? props.actions[0] ?? 'SET',
);
const dateMode = ref<'DATES' | 'RANGE'>(
  props.initialDates.length > 0 ? 'DATES' : 'RANGE',
);
const from = ref(props.initialFrom);
const to = ref(props.initialTo);
const dates = ref([...props.initialDates]);
const nextDate = ref('');
const weekdays = ref<CalendarWeekday[]>([]);
const effectiveStates = ref<CalendarDateState[]>([]);
const type = ref<CampusCalendarDateType>(
  (props.initialDay?.fact.campus?.type as CampusCalendarDateType | undefined) ??
    'WINTER_BREAK',
);
const remark = ref(props.initialDay?.fact.campus?.description ?? '');
const operationReason = ref('');
const preview = ref<CalendarChangePreview>();
const detail = ref(props.initialDay);
const previousDetail = ref<CalendarDayDetail>();
const acknowledged = ref(false);
const overwriteConfirmed = ref(false);
const historyConfirmed = ref(false);
const saving = ref(false);
const loading = ref(false);
const problemKey = ref('');
const fieldMessages = ref<string[]>([]);

const busy = computed(() => loading.value || saving.value);
const options = computed(() =>
  props.actions.map((value) => ({
    label: $t(`campusCalendar.change.actions.${value}`),
    value,
  })),
);
const weekdayOptions = computed(() =>
  WEEKDAYS.map((value) => ({
    label: $t(`campusCalendar.weekdays.${value}`),
    value,
  })),
);
const stateOptions = computed(() =>
  CALENDAR_STATES.map((value) => ({
    label: $t(`campusCalendar.states.${value}`),
    value,
  })),
);
const typeOptions = computed(() =>
  CAMPUS_TYPES.map((value) => ({
    label: $t(`campusCalendar.types.${value}`),
    value,
  })),
);

const validation = computed(() => {
  if (action.value === 'SET') {
    const definition = { remark: remark.value, type: type.value };
    if (needsRemark(definition) && !hasReason(remark.value))
      return 'remarkRequired';
    if (!fitsCalendarText(remark.value)) return 'textLimit';
  }
  if (detail.value) return '';
  if (dateMode.value === 'RANGE') {
    const count = calendarDayCount(from.value, to.value);
    if (!count) return 'invalidRange';
    if (count > 366) return 'tooManyDates';
  } else {
    if (dates.value.length === 0) return 'dateRequired';
    if (dates.value.length > 366) return 'tooManyDates';
  }
  return '';
});
const confirmAllowed = computed(() => {
  const next = preview.value;
  if (!next?.previewToken || next.changes.length === 0 || busy.value)
    return false;
  if (next.overwriteConfirmationRequired && !overwriteConfirmed.value)
    return false;
  return (
    !next.historyConfirmationRequired ||
    (historyConfirmed.value &&
      hasReason(operationReason.value) &&
      fitsCalendarText(operationReason.value))
  );
});

function clearPreview() {
  preview.value = undefined;
  acknowledged.value = false;
  historyConfirmed.value = false;
  overwriteConfirmed.value = false;
}

function addDate() {
  if (
    !isCalendarDate(nextDate.value) ||
    (dates.value.length >= 366 && !dates.value.includes(nextDate.value))
  )
    return;
  dates.value = uniqueDates([...dates.value, nextDate.value]);
  nextDate.value = '';
}

function changeSelection(): CalendarChangeSelection {
  if (detail.value) return { dates: [detail.value.fact.date] };
  const selected =
    dateMode.value === 'RANGE'
      ? { from: from.value, to: to.value }
      : { dates: dates.value };
  return {
    ...selected,
    ...(effectiveStates.value.length > 0
      ? { effectiveStates: effectiveStates.value }
      : {}),
    ...(weekdays.value.length > 0 ? { weekdays: weekdays.value } : {}),
  };
}

function describeProblem(error: unknown) {
  const problem = calendarProblem(error);
  problemKey.value = problem;
  fieldMessages.value = problem === 'invalid' ? calendarFields(error) : [];
  if (problem === 'forbidden' || problem === 'inactive')
    emit('invalidated', problem);
  return problem;
}

function refreshSingleDay() {
  const current = detail.value;
  if (!current) return;
  clearPreview();
  loading.value = true;
  void request.run(
    () => getCalendarDay(props.campusId, current.fact.date, signal),
    {
      onError: (error) => {
        if (!signal.aborted) describeProblem(error);
      },
      onResult: (updated) => {
        if (signal.aborted) return;
        previousDetail.value = current;
        detail.value = updated;
        problemKey.value = 'detailStale';
      },
      onSettled: () => (loading.value = false),
    },
  );
}

function runPreview() {
  if (busy.value || signal.aborted || !props.actions.includes(action.value))
    return;
  problemKey.value = validation.value;
  fieldMessages.value = [];
  clearPreview();
  if (validation.value) return;
  previousDetail.value = undefined;
  loading.value = true;
  const draft = createChangeDraft(
    action.value,
    changeSelection(),
    { remark: remark.value, type: type.value },
    detail.value?.definitionRevision,
  );
  void request.run(() => previewCalendarChange(props.campusId, draft, signal), {
    onError: (error) => {
      if (!signal.aborted && describeProblem(error) === 'detailStale')
        refreshSingleDay();
    },
    onResult: (value) => {
      if (!signal.aborted) preview.value = value;
    },
    onSettled: () => (loading.value = false),
  });
}

function confirm() {
  const token = preview.value?.previewToken;
  if (!token || !confirmAllowed.value || !acknowledged.value || signal.aborted)
    return;
  const historical = preview.value?.historyConfirmationRequired === true;
  saving.value = true;
  problemKey.value = '';
  fieldMessages.value = [];
  void request.run(
    () =>
      confirmCalendarChange(
        props.campusId,
        {
          historyConfirmed: historyConfirmed.value,
          ...(historical
            ? { operationReason: operationReason.value.trim() }
            : {}),
          overwriteConfirmed: overwriteConfirmed.value,
          previewToken: token,
        },
        signal,
      ),
    {
      onError: (error) => {
        if (signal.aborted) return;
        saving.value = false;
        const problem = describeProblem(error);
        if (
          problem === 'stale' ||
          problem === 'detailStale' ||
          problem === 'uncertain'
        ) {
          clearPreview();
          if (problem === 'uncertain') emit('verify');
          else if (detail.value) refreshSingleDay();
        }
      },
      onResult: (value) => {
        if (!signal.aborted) emit('saved', value);
      },
      onSettled: () => (saving.value = false),
    },
  );
}

watch(
  [action, dateMode, dates, from, to, weekdays, effectiveStates, type, remark],
  () => {
    clearPreview();
    problemKey.value = '';
    fieldMessages.value = [];
  },
);

onScopeDispose(() => {
  request.invalidate();
  controller.abort();
});
</script>

<template>
  <Modal
    :open="true"
    :title="$t('campusCalendar.change.title', { campus: campusName })"
    :width="880"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="!saving && emit('close')"
  >
    <Alert
      v-if="problemKey"
      class="mb-4"
      :message="$t(`campusCalendar.errors.${problemKey}`)"
      show-icon
      :type="problemKey === 'uncertain' ? 'warning' : 'error'"
    >
      <template v-if="fieldMessages.length" #description>
        <ul class="m-0 list-disc pl-5">
          <li v-for="(message, index) in fieldMessages" :key="index">
            {{ message }}
          </li>
        </ul>
      </template>
      <template v-else-if="previousDetail && detail" #description>
        <p class="m-0">
          {{ $t('campusCalendar.change.previous') }} ·
          {{
            $t(
              previousDetail.fact.campus
                ? `campusCalendar.types.${previousDetail.fact.campus.type}`
                : 'campusCalendar.noDefinition',
            )
          }}
          {{ calendarDefinitionText(previousDetail.fact.campus) }}
        </p>
        <p class="m-0">
          {{ $t('campusCalendar.change.current') }} ·
          {{
            $t(
              detail.fact.campus
                ? `campusCalendar.types.${detail.fact.campus.type}`
                : 'campusCalendar.noDefinition',
            )
          }}
          {{ calendarDefinitionText(detail.fact.campus) }}
        </p>
      </template>
    </Alert>

    <form v-if="!preview" class="grid gap-4" @submit.prevent="runPreview">
      <p v-if="detail" class="m-0 text-sm">
        {{ $t('campusCalendar.date') }} · {{ detail.fact.date }}
      </p>
      <div class="grid gap-4 md:grid-cols-2">
        <label class="grid gap-1">
          <span>{{ $t('campusCalendar.change.operation') }}</span>
          <Select v-model:value="action" :options="options" :disabled="busy" />
        </label>
        <label v-if="!detail" class="grid gap-1">
          <span>{{ $t('campusCalendar.change.selection') }}</span>
          <Select
            v-model:value="dateMode"
            :disabled="busy"
            :options="[
              { label: $t('campusCalendar.change.range'), value: 'RANGE' },
              { label: $t('campusCalendar.change.discrete'), value: 'DATES' },
            ]"
          />
        </label>
      </div>

      <div
        v-if="!detail && dateMode === 'RANGE'"
        class="grid gap-4 md:grid-cols-2"
      >
        <label class="grid gap-1">
          <span>{{ $t('campusCalendar.from') }}</span>
          <DatePicker
            :value="from || undefined"
            class="w-full"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            :disabled="busy"
            @update:value="
              (value) => (from = typeof value === 'string' ? value : '')
            "
          />
        </label>
        <label class="grid gap-1">
          <span>{{ $t('campusCalendar.to') }}</span>
          <DatePicker
            :value="to || undefined"
            class="w-full"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            :disabled="busy"
            @update:value="
              (value) => (to = typeof value === 'string' ? value : '')
            "
          />
        </label>
      </div>
      <div v-else-if="!detail" class="grid gap-2">
        <label class="grid max-w-64 gap-1">
          <span>{{ $t('campusCalendar.date') }}</span>
          <DatePicker
            :value="nextDate || undefined"
            class="w-full"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            :disabled="busy"
            @update:value="
              (value) => (nextDate = typeof value === 'string' ? value : '')
            "
          />
        </label>
        <Button
          class="w-fit"
          :disabled="busy || !isCalendarDate(nextDate)"
          @click="addDate"
        >
          {{ $t('campusCalendar.change.addDate') }}
        </Button>
        <div
          v-if="dates.length"
          class="flex max-h-36 flex-wrap gap-1 overflow-auto"
        >
          <Tag
            v-for="date in dates"
            :key="date"
            :closable="!busy"
            @close="dates = dates.filter((item) => item !== date)"
          >
            {{ date }}
          </Tag>
        </div>
      </div>

      <div v-if="!detail" class="grid gap-4 md:grid-cols-2">
        <label class="grid gap-1">
          <span>{{ $t('campusCalendar.weekday') }}</span>
          <Select
            v-model:value="weekdays"
            :options="weekdayOptions"
            mode="multiple"
            :disabled="busy"
          />
        </label>
        <label class="grid gap-1">
          <span>{{ $t('campusCalendar.change.beforeState') }}</span>
          <Select
            v-model:value="effectiveStates"
            :options="stateOptions"
            mode="multiple"
            :disabled="busy"
          />
        </label>
      </div>

      <template v-if="action === 'SET'">
        <label class="grid max-w-80 gap-1">
          <span>{{ $t('campusCalendar.type') }}</span>
          <Select
            v-model:value="type"
            :options="typeOptions"
            :disabled="busy"
          />
        </label>
        <label class="grid gap-1">
          <span>{{
            $t(
              needsRemark({ type })
                ? 'campusCalendar.change.requiredRemark'
                : 'campusCalendar.remark',
            )
          }}</span>
          <Input.TextArea v-model:value="remark" :rows="2" :disabled="busy" />
        </label>
      </template>
    </form>

    <div v-else class="grid gap-4">
      <Alert
        v-if="preview.selectedDates.length === 0"
        show-icon
        type="info"
        :message="$t('campusCalendar.change.noMatches')"
      />
      <Alert
        v-else-if="preview.changes.length === 0"
        show-icon
        type="info"
        :message="$t('campusCalendar.change.noChanges')"
      />
      <p v-else class="m-0">
        {{
          $t('campusCalendar.change.previewCount', {
            selected: preview.selectedDates.length,
            changed: preview.changes.length,
            skipped: preview.skippedDates.length,
            conflicts: preview.conflicts.length,
          })
        }}
      </p>

      <details v-if="preview.skippedDates.length">
        <summary>{{ $t('campusCalendar.change.skippedDates') }}</summary>
        <p class="my-2 text-sm">{{ preview.skippedDates.join(' · ') }}</p>
      </details>

      <div v-if="preview.changes.length" class="max-h-64 overflow-auto">
        <table class="w-full min-w-[34rem] border-collapse text-left text-sm">
          <thead class="sticky top-0 bg-accent">
            <tr>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.date') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.change.before') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.change.after') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="{ date, before, after } in preview.changes"
              :key="date"
              class="border-b border-border align-top"
            >
              <th class="whitespace-nowrap px-3 py-2 font-normal" scope="row">
                {{ date }}
                <Tag
                  v-if="preview.conflicts.includes(date)"
                  class="block w-fit"
                  color="orange"
                >
                  {{ $t('campusCalendar.change.conflict') }}
                </Tag>
              </th>
              <td
                v-for="(fact, index) in [before, after]"
                :key="index"
                class="px-3 py-2"
              >
                {{ $t(`campusCalendar.types.${fact.effective.type}`) }} ·
                {{ $t(`campusCalendar.sources.${fact.effective.source}`) }}
                <span
                  v-if="fact.effective.description"
                  class="block break-words text-muted-foreground"
                >
                  {{ fact.effective.description }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <Checkbox
        v-if="preview.overwriteConfirmationRequired"
        v-model:checked="overwriteConfirmed"
        :disabled="saving"
      >
        {{ $t('campusCalendar.change.overwrite') }}
      </Checkbox>
      <template v-if="preview.historyConfirmationRequired">
        <Alert
          show-icon
          type="warning"
          :message="
            $t('campusCalendar.change.historical', {
              today: preview.businessDate,
              count: preview.historicalDates.length,
            })
          "
        >
          <template #description>
            <details>
              <summary>
                {{ $t('campusCalendar.change.historicalDates') }}
              </summary>
              <p class="my-2">{{ preview.historicalDates.join(' · ') }}</p>
            </details>
          </template>
        </Alert>
        <label class="grid gap-1">
          <span>{{ $t('campusCalendar.change.reason') }}</span>
          <Input.TextArea
            v-model:value="operationReason"
            :rows="2"
            :disabled="saving"
          />
          <span
            v-if="!fitsCalendarText(operationReason)"
            class="text-destructive"
            >{{ $t('campusCalendar.errors.textLimit') }}</span>
        </label>
        <Checkbox v-model:checked="historyConfirmed" :disabled="saving">
          {{ $t('campusCalendar.change.historyConfirm') }}
        </Checkbox>
      </template>
      <Checkbox
        v-if="preview.changes.length"
        v-model:checked="acknowledged"
        :disabled="saving"
      >
        {{ $t('campusCalendar.change.confirmReview') }}
      </Checkbox>
    </div>

    <template #footer>
      <Button :disabled="saving" @click="emit('close')">
        {{ $t('campusCalendar.close') }}
      </Button>
      <Button v-if="preview" :disabled="saving" @click="clearPreview">
        {{ $t('campusCalendar.change.back') }}
      </Button>
      <Button
        v-if="preview?.changes.length"
        type="primary"
        :disabled="!confirmAllowed || !acknowledged"
        :loading="saving"
        @click="confirm"
      >
        {{ $t('campusCalendar.change.commit') }}
      </Button>
      <Button
        v-if="!preview"
        type="primary"
        :loading="loading"
        :disabled="!actions.includes(action)"
        @click="runPreview"
      >
        {{
          $t(
            previousDetail || problemKey === 'stale'
              ? 'campusCalendar.change.previewAgain'
              : 'campusCalendar.change.preview',
          )
        }}
      </Button>
    </template>
  </Modal>
</template>
