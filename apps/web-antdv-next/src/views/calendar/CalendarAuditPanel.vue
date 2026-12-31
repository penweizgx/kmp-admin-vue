<script lang="ts" setup>
import type {
  CalendarLogAction,
  CalendarLogPage,
  CalendarLogQuery,
} from '#/api/campus-calendar';

import { computed, onScopeDispose, reactive, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Select,
  Spin,
} from 'antdv-next';

import { getCalendarLogs } from '#/api/campus-calendar';
import { $t } from '#/locales';
import { createLatestRequest } from '#/utils/async-request';

import {
  calendarDefinitionText,
  calendarProblem,
  chinaTimeFilter,
} from './model';

const props = defineProps<{
  campusId: string;
  initialBatch?: string;
  initialDate?: string;
  signal: AbortSignal;
}>();

const request = createLatestRequest();
const pageSize = 20;
const result = ref<CalendarLogPage>();
const loading = ref(false);
const error = ref('');
const filters = reactive({
  action: undefined as CalendarLogAction | undefined,
  actorId: '',
  batchId: props.initialBatch ?? '',
  date: props.initialDate ?? '',
  occurredFrom: '',
  occurredTo: '',
});
const query = ref<CalendarLogQuery>({ page: 1, size: pageSize });
const actions = computed(() =>
  (['CREATE', 'UPDATE', 'DELETE'] as const).map((value) => ({
    label: $t(`campusCalendar.audit.actions.${value}`),
    value,
  })),
);
const hasNext = computed(() => {
  const current = result.value;
  return (
    !!current && BigInt(current.total) > BigInt(current.page * current.size)
  );
});

function timeLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(value));
}

function load(page: number) {
  if (props.signal.aborted) return;
  query.value = { ...query.value, page };
  loading.value = true;
  result.value = undefined;
  error.value = '';
  const input = query.value;
  void request.run(() => getCalendarLogs(props.campusId, input, props.signal), {
    onError: (failure) => {
      const problem = calendarProblem(failure);
      error.value = problem === 'uncertain' ? 'request' : problem;
    },
    onResult: (value) => (result.value = value),
    onSettled: () => (loading.value = false),
  });
}

function applyFilters() {
  const actor = filters.actorId.trim();
  if (
    (actor && !/^[1-9]\d*$/.test(actor)) ||
    (filters.occurredFrom &&
      filters.occurredTo &&
      filters.occurredFrom > filters.occurredTo)
  ) {
    request.invalidate();
    loading.value = false;
    result.value = undefined;
    error.value = 'invalidAudit';
    return;
  }
  query.value = {
    action: filters.action,
    actorId: actor || undefined,
    batchId: filters.batchId.trim() || undefined,
    date: filters.date || undefined,
    occurredFrom: chinaTimeFilter(filters.occurredFrom),
    occurredTo: chinaTimeFilter(filters.occurredTo),
    page: 1,
    size: pageSize,
  };
  load(1);
}

function resetFilters() {
  Object.assign(filters, {
    action: undefined,
    actorId: '',
    batchId: '',
    date: '',
    occurredFrom: '',
    occurredTo: '',
  });
  applyFilters();
}

watch(
  () => [props.campusId, props.signal, props.initialBatch, props.initialDate],
  () => {
    filters.batchId = props.initialBatch ?? '';
    filters.date = props.initialDate ?? '';
    applyFilters();
  },
  { immediate: true },
);
onScopeDispose(request.invalidate);
</script>

<template>
  <section class="grid gap-4">
    <form
      class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
      @submit.prevent="applyFilters"
    >
      <label class="grid gap-1">
        <span>{{ $t('campusCalendar.date') }}</span>
        <DatePicker
          :value="filters.date || undefined"
          class="w-full"
          format="YYYY-MM-DD"
          value-format="YYYY-MM-DD"
          @update:value="
            (value) => (filters.date = typeof value === 'string' ? value : '')
          "
        />
      </label>
      <label class="grid gap-1">
        <span>{{ $t('campusCalendar.audit.batch') }}</span>
        <Input v-model:value="filters.batchId" />
      </label>
      <label class="grid gap-1">
        <span>{{ $t('campusCalendar.audit.actor') }}</span>
        <Input v-model:value="filters.actorId" inputmode="numeric" />
      </label>
      <label class="grid gap-1">
        <span>{{ $t('campusCalendar.audit.occurredFrom') }}</span>
        <Input v-model:value="filters.occurredFrom" type="datetime-local" />
      </label>
      <label class="grid gap-1">
        <span>{{ $t('campusCalendar.audit.occurredTo') }}</span>
        <Input v-model:value="filters.occurredTo" type="datetime-local" />
      </label>
      <label class="grid gap-1">
        <span>{{ $t('campusCalendar.change.operation') }}</span>
        <Select v-model:value="filters.action" allow-clear :options="actions" />
      </label>
      <div class="flex gap-2 sm:col-span-2 xl:col-span-3">
        <Button type="primary" html-type="submit">
          {{ $t('campusCalendar.search') }}
        </Button>
        <Button @click="resetFilters">{{ $t('campusCalendar.reset') }}</Button>
      </div>
    </form>

    <Spin v-if="loading" />
    <Alert
      v-else-if="error"
      show-icon
      type="error"
      :message="$t(`campusCalendar.errors.${error}`)"
    />
    <Empty
      v-else-if="!result?.items.length"
      :description="$t('campusCalendar.audit.empty')"
    />
    <template v-else>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[64rem] border-collapse text-left text-sm">
          <thead class="bg-accent">
            <tr>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.date') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.change.operation') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.change.before') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.change.after') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.change.reason') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.audit.actor') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.audit.occurredAt') }}
              </th>
              <th class="px-3 py-2" scope="col">
                {{ $t('campusCalendar.audit.batch') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in result.items"
              :key="item.id"
              class="border-b border-border align-top"
            >
              <th class="whitespace-nowrap px-3 py-2 font-normal" scope="row">
                {{ item.date }}
                <span class="block text-xs text-muted-foreground">{{
                  item.campusName
                }}</span>
              </th>
              <td class="px-3 py-2">
                {{ $t(`campusCalendar.audit.actions.${item.action}`) }}
              </td>
              <td
                v-for="(definition, index) in [item.before, item.after]"
                :key="index"
                class="min-w-32 px-3 py-2"
              >
                {{
                  $t(
                    definition
                      ? `campusCalendar.types.${definition.type}`
                      : 'campusCalendar.noDefinition',
                  )
                }}
                <span
                  v-if="calendarDefinitionText(definition)"
                  class="block break-words text-muted-foreground"
                >
                  {{ calendarDefinitionText(definition) }}
                </span>
              </td>
              <td class="max-w-48 break-words px-3 py-2">
                {{ item.operationReason || '—' }}
              </td>
              <td class="px-3 py-2">{{ item.actorId }}</td>
              <td class="whitespace-nowrap px-3 py-2">
                {{ timeLabel(item.occurredAt) }}
              </td>
              <td class="px-3 py-2">
                <Button
                  type="link"
                  size="small"
                  @click="
                    filters.batchId = item.batchId;
                    applyFilters();
                  "
                >
                  {{ item.batchId }}
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <nav
        class="flex items-center justify-end gap-3"
        :aria-label="$t('campusCalendar.audit.pagination')"
      >
        <Button :disabled="result.page === 1" @click="load(result.page - 1)">
          {{ $t('campusCalendar.previous') }}
        </Button>
        <span>{{
          $t('campusCalendar.audit.page', {
            page: result.page,
            total: result.total,
          })
        }}</span>
        <Button :disabled="!hasNext" @click="load(result.page + 1)">
          {{ $t('campusCalendar.next') }}
        </Button>
      </nav>
    </template>
  </section>
</template>
