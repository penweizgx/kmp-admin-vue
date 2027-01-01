import type { MaybeRefOrGetter } from 'vue';

import type { DailyAttendanceQuery } from '../daily-roster/useDailyAttendanceRoster';
import type { StudentAttendanceContext } from '../student-month/useStudentMonthAttendance';

import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';

import { createLatestRequest } from '../../../utils/async-request';
import {
  parseAttendanceDate,
  parseAttendanceDayQuery,
  parseAttendanceMonth,
} from './attendance-context';

export interface AttendanceScopeContext {
  campusId?: string;
  identityKey: string;
  tenantId: string;
}

export interface AttendanceClazzOption {
  clazzId: string;
  closed: boolean;
  displayName: string;
}

export interface AttendanceScopeData {
  campusId: string;
  clazzes: AttendanceClazzOption[];
  scope: 'CAMPUS' | 'CLAZZ';
  today: string;
}

export interface AttendanceScopeGateway {
  load(scope: {
    campusId?: string;
    tenantId: string;
  }): Promise<
    { data: AttendanceScopeData; kind: 'ready' } | { kind: 'forbidden' }
  >;
}

/** 仅消费服务端对象范围；选择校区和功能权限码不构成数据授权。 */
export function useAttendanceScope(
  source: MaybeRefOrGetter<AttendanceScopeContext | undefined>,
  gateway: AttendanceScopeGateway,
) {
  const request = createLatestRequest();
  const data = shallowRef<AttendanceScopeData>();
  const status = ref<
    'error' | 'forbidden' | 'loading' | 'ready' | 'unresolved'
  >('unresolved');
  const error = shallowRef<unknown>();
  const clazzId = ref<string>();
  const date = ref<string>();
  const studentId = ref<string>();
  let disposed = false;

  const scopeKey = computed(() => {
    const scope = toValue(source);
    return scope
      ? JSON.stringify([scope.identityKey, scope.tenantId, scope.campusId])
      : undefined;
  });
  const clazzOptions = computed(() => data.value?.clazzes ?? []);
  const selectedClazz = computed(() =>
    clazzOptions.value.find((clazz) => clazz.clazzId === clazzId.value),
  );
  const readyScope = computed(() =>
    status.value === 'ready' && data.value && toValue(source)
      ? {
          campusId: data.value.campusId,
          tenantId: toValue(source)?.tenantId ?? '',
        }
      : undefined,
  );
  const dailyQuery = computed<DailyAttendanceQuery | undefined>(() => {
    const scope = readyScope.value;
    const clazz = selectedClazz.value;
    const selectedDate = parseAttendanceDate(date.value);
    return scope && clazz && selectedDate
      ? {
          campusId: scope.campusId,
          tenantId: scope.tenantId,
          clazzId: clazz.clazzId,
          date: selectedDate,
        }
      : undefined;
  });
  const studentContext = computed<StudentAttendanceContext | undefined>(() => {
    const scope = readyScope.value;
    const clazz = selectedClazz.value;
    return scope &&
      clazz &&
      studentId.value &&
      parseAttendanceDate(date.value) &&
      data.value
      ? {
          campusId: scope.campusId,
          tenantId: scope.tenantId,
          clazzId: clazz.clazzId,
          initialMonth: parseAttendanceMonth(date.value?.slice(0, 7)),
          studentId: studentId.value,
          today: data.value.today,
        }
      : undefined;
  });

  function clearSelection() {
    clazzId.value = undefined;
    date.value = undefined;
    studentId.value = undefined;
  }

  async function reload() {
    const current = toValue(source);
    if (!current || disposed) return;
    const scope = { campusId: current.campusId, tenantId: current.tenantId };
    // 刷新期间不能继续使用旧授权发起日/月查询或提交。
    status.value = 'loading';
    data.value = undefined;
    error.value = undefined;
    clearSelection();
    await request.run(() => gateway.load(scope), {
      onError: (cause) => {
        error.value = cause;
        status.value = 'error';
      },
      onResult: (result) => {
        if (result.kind === 'forbidden') {
          status.value = 'forbidden';
          return;
        }
        if (
          (scope.campusId !== undefined &&
            result.data.campusId !== scope.campusId) ||
          !parseAttendanceDate(result.data.today)
        ) {
          error.value = new Error('考勤范围与当前校区不一致或当地日期无效');
          status.value = 'error';
          return;
        }
        data.value = result.data;
        date.value = result.data.today;
        status.value = 'ready';
      },
    });
  }

  function selectClazz(value: string | undefined) {
    if (disposed) return;
    const next =
      status.value === 'ready'
        ? clazzOptions.value.find((clazz) => clazz.clazzId === value)?.clazzId
        : undefined;
    if (next !== clazzId.value || !next) studentId.value = undefined;
    clazzId.value = next;
  }

  function selectDate(value: string) {
    if (disposed) return;
    studentId.value = undefined;
    date.value =
      status.value === 'ready' ? parseAttendanceDate(value) : undefined;
  }

  function selectLocation(query: Readonly<Record<string, unknown>>): boolean {
    const campusId = readyScope.value?.campusId;
    const parsed = campusId
      ? parseAttendanceDayQuery(query, campusId)
      : undefined;
    if (disposed) return false;
    if (
      !parsed ||
      parsed.status !== 'valid' ||
      !clazzOptions.value.some(
        (clazz) => clazz.clazzId === parsed.target.clazzId,
      )
    ) {
      clearSelection();
      return false;
    }
    studentId.value = undefined;
    date.value = undefined;
    clazzId.value = parsed.target.clazzId;
    date.value = parsed.target.date;
    return true;
  }

  function openStudent(value: string) {
    if (
      disposed ||
      !readyScope.value ||
      !selectedClazz.value ||
      !parseAttendanceDate(date.value) ||
      !value
    )
      return;
    studentId.value = value;
  }

  function closeStudent() {
    if (!disposed) studentId.value = undefined;
  }

  const stop = watch(
    scopeKey,
    () => {
      request.invalidate();
      data.value = undefined;
      error.value = undefined;
      status.value = 'unresolved';
      clearSelection();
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
    campusId: computed(() => readyScope.value?.campusId),
    today: computed(() => data.value?.today),
    readyScope,
    scopeType: computed(() => data.value?.scope),
    clazzId,
    clazzOptions,
    closeStudent,
    dailyQuery,
    date,
    error,
    openStudent,
    reload,
    selectClazz,
    selectDate,
    selectLocation,
    status,
    studentContext,
    studentId,
  };
}
