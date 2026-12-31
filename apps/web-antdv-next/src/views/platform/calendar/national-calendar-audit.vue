<script lang="ts" setup>
import type {
  NationalCalendarAuditAction,
  NationalCalendarAuditPage,
  NationalCalendarAuditQuery,
} from '#/api/calendar-types';

import { computed, onScopeDispose, ref, watch } from 'vue';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Modal,
  Select,
  Spin,
} from 'antdv-next';

import { getNationalCalendarAudit } from '#/api/calendar';
import { $t } from '#/locales';
import { createLatestRequest } from '#/utils/async-request';

const props = defineProps<{ open: boolean; refresh: number; year: number }>();
const emit = defineEmits<{ close: [] }>();
const request = createLatestRequest();
const date = ref('');
const actorId = ref('');
const occurredFrom = ref('');
const occurredTo = ref('');
const action = ref<NationalCalendarAuditAction>();
const results = ref<NationalCalendarAuditPage>();
const loading = ref(false);
const failed = ref(false);
let appliedFilters: Omit<NationalCalendarAuditQuery, 'page'> | undefined;

const actionOptions = computed(() =>
  (['IMPORT', 'REIMPORT', 'PUBLISH'] as const).map((value) => ({
    label: $t(`page.platform.calendar.audit.actions.${value}`),
    value,
  })),
);

function search() {
  const from = occurredFrom.value
    ? new Date(occurredFrom.value).toISOString()
    : undefined;
  const to = occurredTo.value
    ? new Date(occurredTo.value).toISOString()
    : undefined;
  appliedFilters = {
    action: action.value,
    actorId: actorId.value.trim() || undefined,
    date: date.value || undefined,
    occurredFrom: from,
    occurredTo: to,
    size: 20,
    year: props.year,
  };
  load(1);
}

function load(page: number) {
  if (!appliedFilters) return;
  const params = { ...appliedFilters, page };
  failed.value = false;
  loading.value = true;
  void request.run(() => getNationalCalendarAudit(params), {
    onError: () => {
      results.value = undefined;
      failed.value = true;
    },
    onResult: (page) => (results.value = page),
    onSettled: () => (loading.value = false),
  });
}

watch(
  () => [props.open, props.year] as const,
  ([open]) => {
    if (open) {
      date.value = '';
      actorId.value = '';
      occurredFrom.value = '';
      occurredTo.value = '';
      action.value = undefined;
      results.value = undefined;
      search();
    } else {
      request.invalidate();
      loading.value = false;
    }
  },
);
watch(
  () => props.refresh,
  () => {
    if (props.open) load(results.value?.page ?? 1);
  },
);
onScopeDispose(request.invalidate);
</script>

<template>
  <Modal
    :open="open"
    :title="`${year} · ${$t('page.platform.calendar.audit.title')}`"
    :width="950"
    :footer="null"
    @cancel="emit('close')"
  >
    <form class="mb-4 flex flex-wrap items-end gap-3" @submit.prevent="search">
      <label class="flex flex-col gap-1">
        {{ $t('page.platform.calendar.columns.date') }}
        <DatePicker
          :value="date || undefined"
          class="w-40"
          format="YYYY-MM-DD"
          value-format="YYYY-MM-DD"
          @update:value="
            (value) => (date = typeof value === 'string' ? value : '')
          "
        />
      </label>
      <label class="flex flex-col gap-1">
        {{ $t('page.platform.calendar.audit.actor') }}
        <input
          v-model="actorId"
          type="text"
          inputmode="numeric"
          pattern="[1-9][0-9]*"
          class="w-36 rounded border border-border bg-background p-1.5"
        />
      </label>
      <label class="flex flex-col gap-1">
        {{ $t('page.platform.calendar.audit.from') }}
        <input
          v-model="occurredFrom"
          type="datetime-local"
          class="rounded border border-border bg-background p-1.5"
        />
      </label>
      <label class="flex flex-col gap-1">
        {{ $t('page.platform.calendar.audit.to') }}
        <input
          v-model="occurredTo"
          type="datetime-local"
          :min="occurredFrom"
          class="rounded border border-border bg-background p-1.5"
        />
      </label>
      <label class="flex flex-col gap-1">
        {{ $t('page.platform.calendar.audit.action') }}
        <Select
          v-model:value="action"
          allow-clear
          class="min-w-28"
          :options="actionOptions"
        />
      </label>
      <Button html-type="submit" :loading="loading">
        {{ $t('page.platform.calendar.audit.search') }}
      </Button>
    </form>
    <Spin v-if="loading" />
    <Alert
      v-else-if="failed"
      show-icon
      type="error"
      :message="$t('page.platform.calendar.audit.error')"
    />
    <template v-else-if="results?.items.length">
      <div class="max-h-[55vh] overflow-auto">
        <article
          v-for="entry in results.items"
          :key="entry.id"
          class="border-b border-border py-3"
        >
          <div class="flex flex-wrap items-baseline gap-x-3">
            <strong>{{
              $t(`page.platform.calendar.audit.actions.${entry.action}`)
            }}</strong>
            <time :datetime="entry.occurredAt">{{
              new Date(entry.occurredAt).toLocaleString()
            }}</time>
            <div>
              {{ $t('page.platform.calendar.audit.actor') }} {{ entry.actorId }}
            </div>
          </div>
          <details class="mt-2">
            <summary class="cursor-pointer">
              {{ $t('page.platform.calendar.audit.detail') }}
            </summary>
            <div class="mt-2 grid gap-3 sm:grid-cols-2">
              <section
                v-for="{ days, label } in [
                  {
                    days: entry.daysBefore,
                    label: $t('page.platform.calendar.audit.before'),
                  },
                  {
                    days: entry.daysAfter,
                    label: $t('page.platform.calendar.audit.after'),
                  },
                ]"
                :key="label"
              >
                <h4>{{ label }}</h4>
                <p v-if="!days?.length">
                  {{ $t('page.platform.calendar.empty') }}
                </p>
                <ul v-else class="m-0 list-none space-y-1 p-0">
                  <li v-for="day in days" :key="day.date" class="break-words">
                    {{ day.date }} ·
                    {{ $t(`page.platform.calendar.types.${day.type}`) }} ·
                    {{ day.holidayName }}
                  </li>
                </ul>
              </section>
            </div>
          </details>
        </article>
      </div>
      <div class="mt-3 flex items-center justify-end gap-3">
        <Button :disabled="results.page <= 1" @click="load(results.page - 1)">
          {{ $t('page.platform.calendar.audit.previous') }}
        </Button>
        <span>{{ results.page }} / {{ results.totalPages }}</span>
        <Button
          :disabled="results.page >= results.totalPages"
          @click="load(results.page + 1)"
        >
          {{ $t('page.platform.calendar.audit.next') }}
        </Button>
      </div>
    </template>
    <Empty
      v-else-if="results"
      :description="$t('page.platform.calendar.audit.empty')"
    />
  </Modal>
</template>
