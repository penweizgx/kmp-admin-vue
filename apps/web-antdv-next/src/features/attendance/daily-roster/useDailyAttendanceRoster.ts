import type { MaybeRefOrGetter } from 'vue';

import type { AttendanceScope } from '../context/attendance-context';
import type {
  DailyRosterBatchEntry,
  DailyRosterStudent,
  DailyRosterSummary,
} from './model';

import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';

import { createLatestRequest } from '../../../utils/async-request';
import {
  DAILY_ROSTER_BATCH_LIMIT,
  getDailyRosterCheckInSelection,
  sameBatch,
} from './model';

export interface DailyAttendanceQuery extends AttendanceScope {
  clazzId: string;
  date: string;
}

export interface DailyAttendanceData {
  attendanceDay: boolean;
  calendarLabel?: string;
  rows: DailyRosterStudent[];
  summary?: DailyRosterSummary;
}

export interface DailyAttendanceCheckInCommand {
  commandId: string;
  expectedVersion?: null | string;
  studentId: string;
}

// Gateway 交换展示模型，HTTP 契约发布后由接口适配层实现。
export interface DailyAttendanceGateway {
  checkIn(
    query: DailyAttendanceQuery,
    commands: readonly DailyAttendanceCheckInCommand[],
  ): Promise<DailyRosterBatchEntry[]>;
  load(
    query: DailyAttendanceQuery,
  ): Promise<
    { data: DailyAttendanceData; kind: 'ready' } | { kind: 'forbidden' }
  >;
}

export function useDailyAttendanceRoster(
  source: MaybeRefOrGetter<DailyAttendanceQuery | undefined>,
  gateway: DailyAttendanceGateway,
  newCommandId: () => string = () => crypto.randomUUID(),
) {
  const request = createLatestRequest();
  const mutation = createLatestRequest();
  const data = shallowRef<DailyAttendanceData>();
  const status = ref<'error' | 'forbidden' | 'idle' | 'loading' | 'ready'>(
    'idle',
  );
  const error = shallowRef<unknown>();
  const submissionError = shallowRef<unknown>();
  const unresolvedIds = shallowRef<string[]>([]);
  const submitting = ref(false);
  const selectedStudentIds = ref<string[]>([]);
  const batchResult = shallowRef<DailyRosterBatchEntry[]>([]);
  let disposed = false;
  const commandIds = new Map<string, DailyAttendanceCheckInCommand>();
  const queryKey = computed(() => {
    const query = toValue(source);
    return query
      ? JSON.stringify([
          query.tenantId,
          query.campusId,
          query.clazzId,
          query.date,
        ])
      : undefined;
  });

  async function reload() {
    const current = toValue(source);
    if (!current || disposed) return;
    const query = { ...current };
    status.value = 'loading';
    error.value = undefined;
    await request.run(() => gateway.load(query), {
      onError: (cause) => {
        data.value = undefined;
        error.value = cause;
        status.value = 'error';
        selectedStudentIds.value = [];
        batchResult.value = [];
      },
      onResult: (result) => {
        if (result.kind === 'forbidden') batchResult.value = [];
        submissionError.value = undefined;
        unresolvedIds.value = [];
        status.value = result.kind;
        data.value = result.kind === 'ready' ? result.data : undefined;
        selectedStudentIds.value = getDailyRosterCheckInSelection(
          data.value?.rows ?? [],
          selectedStudentIds.value,
        ).selected;
      },
    });
  }

  function selectStudents(studentIds: readonly string[]) {
    if (disposed) return;
    selectedStudentIds.value = getDailyRosterCheckInSelection(
      data.value?.rows ?? [],
      studentIds,
    ).selected;
  }

  async function checkIn(studentIds = selectedStudentIds.value, retry = false) {
    const current = toValue(source);
    if (!current || disposed || submitting.value || status.value !== 'ready')
      return;
    const ids = getDailyRosterCheckInSelection(
      data.value?.rows ?? [],
      studentIds,
    ).selected;
    if (ids.length === 0 || ids.length > DAILY_ROSTER_BATCH_LIMIT) return;
    if (unresolvedIds.value.length > 0) {
      if (!sameBatch(ids, unresolvedIds.value)) return;
      retry = true;
    }
    const query = { ...current };
    const names = new Map(
      data.value?.rows.map((row) => [row.studentId, row.name]),
    );
    const commands = ids.map((studentId) => {
      const expectedVersion = data.value?.rows.find(
        (row) => row.studentId === studentId,
      )?.recognitionVersion;
      const previous = commandIds.get(studentId);
      const command =
        previous?.expectedVersion === expectedVersion ? previous : undefined;
      const next = command ?? {
        commandId: newCommandId(),
        studentId,
        ...(expectedVersion === undefined ? {} : { expectedVersion }),
      };
      commandIds.set(studentId, next);
      return next;
    });
    submitting.value = true;
    submissionError.value = undefined;
    unresolvedIds.value = [];
    // 逐人重试后仍要保留同一批次其他人的冲突和成功回执。
    const retained = retry
      ? batchResult.value.filter((entry) => !ids.includes(entry.studentId))
      : [];
    batchResult.value = retained;
    await mutation.run(() => gateway.checkIn(query, commands), {
      onError: (cause) => {
        submissionError.value = cause;
        unresolvedIds.value = ids;
        selectedStudentIds.value = ids;
      },
      onResult: (entries) => {
        batchResult.value = [
          ...retained,
          ...entries.map((entry) => ({
            ...entry,
            name: names.get(entry.studentId) ?? entry.name,
          })),
        ];
        for (const entry of entries) {
          if (entry.outcome === 'success') commandIds.delete(entry.studentId);
        }
        selectedStudentIds.value = batchResult.value
          .filter((entry) => entry.outcome === 'failure' && entry.retryable)
          .map(({ studentId }) => studentId);
        void reload();
      },
      onSettled: () => {
        submitting.value = false;
      },
    });
  }

  const stop = watch(
    queryKey,
    () => {
      request.invalidate();
      mutation.invalidate();
      commandIds.clear();
      data.value = undefined;
      error.value = undefined;
      submissionError.value = undefined;
      unresolvedIds.value = [];
      batchResult.value = [];
      selectedStudentIds.value = [];
      submitting.value = false;
      status.value = 'idle';
      void reload();
    },
    { flush: 'sync', immediate: true },
  );

  onScopeDispose(() => {
    disposed = true;
    stop();
    request.invalidate();
    mutation.invalidate();
  });

  return {
    batchResult,
    checkIn,
    data,
    error,
    reload,
    selectedStudentIds,
    selectStudents,
    status,
    submissionError,
    submitting,
    unresolvedIds,
  };
}
