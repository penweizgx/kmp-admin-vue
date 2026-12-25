<script lang="ts" setup>
import type { NationalDateRange } from './national-calendar';

import type { NationalCalendarYear } from '#/api/calendar-types';

import { computed, nextTick, onScopeDispose, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  DateRangePicker,
  Drawer,
  Input,
  Modal,
  Select,
  Tag,
} from 'antdv-next';

import {
  getNationalCalendarYear,
  replaceNationalCalendarDraft,
} from '#/api/calendar';
import { $t } from '#/locales';
import { createLatestRequest } from '#/utils/async-request';

import {
  describeNationalCalendarError,
  expandNationalDateRanges,
  groupNationalDays,
  mapDraftFieldErrors,
  NATIONAL_DAY_TYPES,
  rangeDayCount,
} from './national-calendar';

const props = defineProps<{ calendar: NationalCalendarYear; open: boolean }>();
const emit = defineEmits<{
  close: [];
  closed: [];
  refreshed: [calendar: NationalCalendarYear];
  saved: [calendar: NationalCalendarYear];
  unavailable: [reason: 'closed' | 'forbidden'];
}>();

interface EditorRow extends NationalDateRange {
  key: number;
}

type Field = keyof NationalDateRange;
type FieldErrors = Partial<Record<Field, string>>;

const request = createLatestRequest();
const dayTypeOptions = computed(() =>
  NATIONAL_DAY_TYPES.map((type) => ({
    label: $t(`page.platform.calendar.types.${type}`),
    value: type,
  })),
);
const rows = ref<EditorRow[]>([]);
const emptyConfirmed = ref(false);
const busy = ref<'refreshing' | 'saving'>();
const problem = ref<'fields' | 'request' | 'revision'>();
const fields = ref<Record<number, FieldErrors>>({});
const formErrors = ref<string[]>([]);
const discard = ref(false);
const latest = ref<NationalCalendarYear>();
const reloadFailed = ref(false);
let rowKey = 0;
let baseline = '';
let expectedRevision: NationalCalendarYear['revision'] = null;

function keyRow(range: NationalDateRange): EditorRow {
  return { ...range, key: ++rowKey };
}

function formSignature() {
  return JSON.stringify([rows.value, emptyConfirmed.value]);
}

function clearErrors() {
  fields.value = {};
  formErrors.value = [];
  if (problem.value !== 'revision') problem.value = undefined;
}

function setRangeDates(row: EditorRow, dates: [string, string] | null) {
  // 区间选择器选中一端时可能尚未触发 change，先将已填日期写入草稿。
  const from = dates?.[0] ?? '';
  const to = dates?.[1] ?? '';
  if (row.from === from && row.to === to) return;
  row.from = from;
  row.to = to;
  clearErrors();
}

function fieldId(row: number, field: Field) {
  return `national-draft-${row}-${field}`;
}

function focusField(row: number, field: Field) {
  void nextTick(() =>
    document.querySelector<HTMLElement>(`#${fieldId(row, field)}`)?.focus(),
  );
}

function focusErrors() {
  const first = Object.keys(fields.value)
    .map(Number)
    .toSorted((left, right) => left - right)[0];
  const field =
    first === undefined ? undefined : Object.keys(fields.value[first] ?? {})[0];
  const row = first === undefined ? undefined : rows.value[first];
  if (row && field) focusField(row.key, field as Field);
  else
    void nextTick(() =>
      document.querySelector<HTMLElement>('#national-draft-errors')?.focus(),
    );
}

function setFieldError(row: number, field: Field, message: string) {
  fields.value[row] ??= {};
  fields.value[row][field] ??= message;
}

function reset() {
  expectedRevision = props.calendar.revision;
  rows.value = groupNationalDays(props.calendar.days).map((range) =>
    keyRow(range),
  );
  emptyConfirmed.value = false;
  baseline = formSignature();
  problem.value = undefined;
  discard.value = false;
  latest.value = undefined;
  reloadFailed.value = false;
  clearErrors();
}

function onOpenChange(open: boolean) {
  if (open) {
    const first = rows.value[0];
    if (first) focusField(first.key, 'from');
    else document.querySelector<HTMLElement>('#national-draft-add')?.focus();
  } else {
    void nextTick(() => emit('closed'));
  }
}

function requestClose() {
  if (busy.value) return;
  if (baseline === formSignature()) emit('close');
  else discard.value = true;
}

function discardChanges() {
  discard.value = false;
  emit('close');
}

function addRange() {
  clearErrors();
  emptyConfirmed.value = false;
  const row = keyRow({
    from: '',
    holidayName: '',
    to: '',
    type: 'NATIONAL_HOLIDAY',
  });
  rows.value.push(row);
  focusField(row.key, 'from');
}

function removeRange(index: number) {
  clearErrors();
  rows.value.splice(index, 1);
  const nearest = rows.value[Math.min(index, rows.value.length - 1)];
  if (nearest) focusField(nearest.key, 'from');
  else
    void nextTick(() =>
      document.querySelector<HTMLElement>('#national-draft-add')?.focus(),
    );
}

function refreshDraft() {
  if (busy.value) return;
  busy.value = 'refreshing';
  reloadFailed.value = false;
  void request.run(() => getNationalCalendarYear(props.calendar.year), {
    onError: (error) => {
      if (describeNationalCalendarError(error).kind === 'forbidden')
        emit('unavailable', 'forbidden');
      else reloadFailed.value = true;
    },
    onResult: (response) => {
      if (!response.canMaintain) {
        emit('unavailable', 'closed');
        return;
      }
      latest.value = response;
      expectedRevision = response.revision;
      problem.value = undefined;
      emit('refreshed', response);
      void nextTick(() =>
        document
          .querySelector<HTMLElement>('#national-draft-comparison')
          ?.focus(),
      );
    },
    onSettled: () => (busy.value = undefined),
  });
}

function saveDraft() {
  if (
    busy.value ||
    !props.open ||
    discard.value ||
    problem.value === 'revision'
  )
    return;
  clearErrors();
  const year = props.calendar.year;
  const draft = expandNationalDateRanges(rows.value, year);
  if (rows.value.length === 0 && !emptyConfirmed.value) {
    formErrors.value = [$t('page.platform.calendar.editor.validation.empty')];
  }
  if (draft.issues.length > 0 || formErrors.value.length > 0) {
    for (const { date, field, kind, row } of draft.issues) {
      setFieldError(
        row,
        field,
        $t(`page.platform.calendar.editor.validation.${kind}`, { date, year }),
      );
    }
    problem.value = 'fields';
    focusErrors();
    return;
  }

  busy.value = 'saving';
  void request.run(
    () =>
      replaceNationalCalendarDraft(year, {
        days: draft.days.map(({ day }) => day),
        expectedRevision,
      }),
    {
      onError: (error) => {
        const detail = describeNationalCalendarError(error);
        if (detail.kind === 'closed' || detail.kind === 'forbidden') {
          emit('unavailable', detail.kind);
          return;
        }
        problem.value = detail.kind === 'preview' ? 'request' : detail.kind;
        if (detail.kind === 'fields') {
          const mapped = mapDraftFieldErrors(detail.fields, draft.days);
          formErrors.value = mapped.form;
          for (const { date, field, message, row } of mapped.rows) {
            const text =
              field === 'type'
                ? $t('page.platform.calendar.editor.validation.type')
                : message;
            setFieldError(row, field, `${date} · ${text}`);
          }
        }
        focusErrors();
      },
      onResult: (response) => emit('saved', response),
      onSettled: () => (busy.value = undefined),
    },
  );
}

watch(
  () => props.open,
  (open) => {
    if (open) reset();
    else {
      request.invalidate();
      busy.value = undefined;
      discard.value = false;
    }
  },
  { immediate: true },
);
onScopeDispose(request.invalidate);
</script>

<template>
  <Drawer
    :open="open"
    size="min(100vw, 680px)"
    :title="$t('page.platform.calendar.editor.title', { year: calendar.year })"
    :closable="!busy"
    :keyboard="!busy"
    :after-open-change="onOpenChange"
    :focusable="{ focusTriggerAfterClose: false }"
    @close="requestClose"
  >
    <p class="mb-4 text-sm text-muted-foreground">
      {{ $t('page.platform.calendar.editor.dateHint') }}
    </p>

    <Alert
      v-if="problem"
      id="national-draft-errors"
      tabindex="-1"
      class="mb-4"
      show-icon
      type="error"
      :message="$t(`page.platform.calendar.errors.${problem}`)"
    >
      <template v-if="formErrors.length || reloadFailed" #description>
        <p v-for="error in formErrors" :key="error" class="mb-0">{{ error }}</p>
        <p v-if="reloadFailed" class="mb-0">
          {{
            $t('page.platform.calendar.loadErrors.request', {
              year: calendar.year,
            })
          }}
        </p>
      </template>
      <template v-if="problem === 'revision'" #action>
        <Button
          size="small"
          :loading="busy === 'refreshing'"
          @click="refreshDraft"
        >
          {{ $t('page.platform.calendar.reload') }}
        </Button>
      </template>
    </Alert>

    <section
      v-if="latest"
      id="national-draft-comparison"
      tabindex="-1"
      class="mb-4 rounded-md border border-border p-3"
    >
      <h3 class="font-semibold">
        {{ $t('page.platform.calendar.editor.latest') }}
      </h3>
      <p class="text-sm text-muted-foreground">
        {{ $t('page.platform.calendar.editor.latestHint') }}
      </p>
      <ul
        v-if="latest.days.length"
        class="m-0 max-h-40 list-none overflow-y-auto p-0 text-sm"
      >
        <li v-for="day in latest.days" :key="day.date" class="break-words">
          {{ day.date }} ·
          {{ $t(`page.platform.calendar.types.${day.type}`) }} ·
          {{ day.holidayName }}
        </li>
      </ul>
      <p v-else class="m-0 text-sm">{{ $t('page.platform.calendar.empty') }}</p>
    </section>

    <form id="national-draft-form" novalidate @submit.prevent="saveDraft">
      <div class="grid gap-3">
        <fieldset
          v-for="(row, index) in rows"
          :key="row.key"
          :disabled="!!busy"
          class="m-0 min-w-0 rounded-lg border border-border px-3 pb-3"
        >
          <legend class="w-auto px-1 text-sm font-medium">
            {{
              $t('page.platform.calendar.editor.range', { number: index + 1 })
            }}
            <Tag
              v-if="rangeDayCount(row.from, row.to, calendar.year)"
              class="m-0 ml-1"
            >
              {{
                $t('page.platform.calendar.editor.days', {
                  count: rangeDayCount(row.from, row.to, calendar.year),
                })
              }}
            </Tag>
          </legend>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="grid min-w-0 gap-1 text-sm sm:col-span-2">
              <div class="grid grid-cols-2 gap-2">
                <label :for="fieldId(row.key, 'from')">
                  {{ $t('page.platform.calendar.editor.from') }}
                </label>
                <label :for="fieldId(row.key, 'to')">
                  {{ $t('page.platform.calendar.editor.to') }}
                </label>
              </div>
              <DateRangePicker
                :id="{
                  start: fieldId(row.key, 'from'),
                  end: fieldId(row.key, 'to'),
                }"
                class="w-full min-w-0"
                format="YYYY-MM-DD"
                value-format="YYYY-MM-DD"
                :allow-empty="[true, true]"
                :order="false"
                :placeholder="[
                  $t('page.platform.calendar.editor.from'),
                  $t('page.platform.calendar.editor.to'),
                ]"
                :value="
                  row.from || row.to ? [row.from || null, row.to || null] : null
                "
                :status="
                  fields[index]?.from || fields[index]?.to ? 'error' : undefined
                "
                :aria-invalid="!!(fields[index]?.from || fields[index]?.to)"
                :aria-describedby="
                  fields[index]?.from || fields[index]?.to
                    ? `national-draft-${row.key}-range-error`
                    : undefined
                "
                @calendar-change="(_dates, dates) => setRangeDates(row, dates)"
                @change="(_dates, dates) => setRangeDates(row, dates)"
              />
              <div
                v-if="fields[index]?.from || fields[index]?.to"
                :id="`national-draft-${row.key}-range-error`"
                class="grid gap-1 text-destructive"
              >
                <span v-if="fields[index]?.from">{{
                  fields[index]?.from
                }}</span>
                <span v-if="fields[index]?.to">{{ fields[index]?.to }}</span>
              </div>
            </div>
            <div class="grid min-w-0 gap-1 text-sm">
              <label :for="fieldId(row.key, 'type')">
                {{ $t('page.platform.calendar.columns.type') }}
              </label>
              <Select
                :id="fieldId(row.key, 'type')"
                v-model:value="row.type"
                :aria-invalid="!!fields[index]?.type"
                :aria-describedby="
                  fields[index]?.type
                    ? `${fieldId(row.key, 'type')}-error`
                    : undefined
                "
                :disabled="!!busy"
                :options="dayTypeOptions"
                :status="fields[index]?.type ? 'error' : undefined"
                class="w-full min-w-0"
                @change="clearErrors"
              />
              <span
                v-if="fields[index]?.type"
                :id="`${fieldId(row.key, 'type')}-error`"
                class="text-destructive"
                >{{ fields[index]?.type }}</span>
            </div>
            <div class="grid min-w-0 gap-1 text-sm">
              <label :for="fieldId(row.key, 'holidayName')">
                {{ $t('page.platform.calendar.columns.holidayName') }}
              </label>
              <Input
                :id="fieldId(row.key, 'holidayName')"
                v-model:value="row.holidayName"
                :aria-invalid="!!fields[index]?.holidayName"
                :aria-describedby="
                  fields[index]?.holidayName
                    ? `${fieldId(row.key, 'holidayName')}-error`
                    : undefined
                "
                :disabled="!!busy"
                :status="fields[index]?.holidayName ? 'error' : undefined"
                class="w-full min-w-0"
                @update:value="clearErrors"
              />
              <span
                v-if="fields[index]?.holidayName"
                :id="`${fieldId(row.key, 'holidayName')}-error`"
                class="text-destructive"
                >{{ fields[index]?.holidayName }}</span>
            </div>
          </div>

          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <Button size="small" type="text" danger @click="removeRange(index)">
              {{ $t('page.platform.calendar.remove') }}
            </Button>
          </div>
        </fieldset>
        <div class="flex flex-wrap items-center gap-3">
          <Button id="national-draft-add" :disabled="!!busy" @click="addRange">
            {{ $t('page.platform.calendar.add') }}
          </Button>
          <Checkbox
            v-if="!rows.length"
            v-model:checked="emptyConfirmed"
            :disabled="!!busy"
            @change="clearErrors"
          >
            {{ $t('page.platform.calendar.editor.empty') }}
          </Checkbox>
        </div>
      </div>
    </form>

    <template #footer>
      <div class="flex justify-end gap-2">
        <Button :disabled="!!busy" @click="requestClose">
          {{ $t('page.platform.calendar.editor.cancel') }}
        </Button>
        <Button
          form="national-draft-form"
          html-type="submit"
          type="primary"
          :disabled="busy === 'refreshing' || problem === 'revision'"
          :loading="busy === 'saving'"
        >
          {{ $t('page.platform.calendar.save') }}
        </Button>
      </div>
    </template>
  </Drawer>

  <Modal
    :open="discard"
    :title="$t('page.platform.calendar.confirm.discardTitle')"
    :cancel-text="$t('page.platform.calendar.confirm.continueEditing')"
    :ok-text="$t('page.platform.calendar.confirm.discard')"
    @cancel="discard = false"
    @ok="discardChanges"
  />
</template>
