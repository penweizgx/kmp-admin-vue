import type { MaybeRefOrGetter } from 'vue';

import type { AttendanceScope } from '../context/attendance-context';
import type { StudentAttendanceMonthState } from './model';

import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';

import { createLatestRequest } from '../../../utils/async-request';
import {
  attendanceMonthOf,
  parseAttendanceDate,
  parseAttendanceMonth,
} from '../context/attendance-context';

export interface StudentAttendanceContext extends AttendanceScope {
  clazzId?: string;
  identityKey?: string;
  initialMonth?: string;
  studentId: string;
  today: string;
}

export interface StudentAttendanceQuery extends AttendanceScope {
  archiveVersion?: string;
  clazzId?: string;
  month: string;
  studentId: string;
}

export interface StudentAttendanceGateway {
  load(
    query: StudentAttendanceQuery,
  ): Promise<
    Exclude<StudentAttendanceMonthState, { kind: 'error' | 'loading' }>
  >;
}

/** 每个档案区或抽屉独立创建实例，查询失败与浏览月份不影响宿主或另一入口。 */
export function useStudentMonthAttendance(
  source: MaybeRefOrGetter<StudentAttendanceContext | undefined>,
  gateway: StudentAttendanceGateway,
) {
  const request = createLatestRequest();
  const month = ref('');
  const archiveVersion = ref<string>();
  const selectedDate = ref<string>();
  const state = shallowRef<StudentAttendanceMonthState>({ kind: 'empty' });
  let disposed = false;
  const contextKey = computed(() => {
    const context = toValue(source);
    return context
      ? JSON.stringify([
          context.identityKey,
          context.tenantId,
          context.campusId,
          context.studentId,
          context.clazzId,
          context.initialMonth,
        ])
      : undefined;
  });

  const refreshKey = computed(() =>
    JSON.stringify([contextKey.value, toValue(source)?.today]),
  );
  let previousContextKey: string | undefined;

  async function reload() {
    const context = toValue(source);
    if (!context || !parseAttendanceMonth(month.value) || disposed) return;
    const query: StudentAttendanceQuery = {
      archiveVersion: archiveVersion.value,
      campusId: context.campusId,
      clazzId: context.clazzId,
      month: month.value,
      studentId: context.studentId,
      tenantId: context.tenantId,
    };
    state.value = { kind: 'loading' };
    await request.run(() => gateway.load(query), {
      onError: (error) => {
        state.value = {
          kind: 'error',
          message: error instanceof Error ? error.message : undefined,
        };
      },
      onResult: (result) => {
        state.value = result;
      },
    });
  }

  function selectMonth(value: string) {
    const parsed = parseAttendanceMonth(value);
    if (!parsed || parsed === month.value || disposed || !toValue(source))
      return;
    request.invalidate();
    month.value = parsed;
    archiveVersion.value = undefined;
    selectedDate.value = undefined;
    void reload();
  }

  function selectVersion(value?: string) {
    const next = value && value !== 'LIVE' ? value : undefined;
    if (next === archiveVersion.value || disposed || !toValue(source)) return;
    request.invalidate();
    archiveVersion.value = next;
    void reload();
  }

  function selectDate(value: string) {
    if (
      !disposed &&
      parseAttendanceDate(value) &&
      attendanceMonthOf(value) === month.value
    )
      selectedDate.value = value;
  }

  const stop = watch(
    refreshKey,
    () => {
      request.invalidate();
      const context = toValue(source);
      if (contextKey.value !== previousContextKey) {
        month.value = context
          ? (parseAttendanceMonth(context.initialMonth) ??
            attendanceMonthOf(context.today) ??
            '')
          : '';
        archiveVersion.value = undefined;
        selectedDate.value = undefined;
        state.value = { kind: 'empty' };
      }
      previousContextKey = contextKey.value;
      void reload();
    },
    { flush: 'sync', immediate: true },
  );

  onScopeDispose(() => {
    disposed = true;
    stop();
    request.invalidate();
  });

  return {
    archiveVersion,
    month,
    reload,
    selectDate,
    selectMonth,
    selectVersion,
    selectedDate,
    state,
  };
}
