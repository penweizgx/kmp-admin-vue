import type { MaybeRefOrGetter } from 'vue';

import type {
  AttendanceChangeRequest,
  AttendanceWriteAction,
} from '../../../api/attendance-types';

import { onScopeDispose, ref, shallowRef, toValue, watch } from 'vue';

import { ErrorCode } from '../../../api/types';
import { createLatestRequest } from '../../../utils/async-request';

/** 会让原提交必然失败、必须刷新名册后重开表单的业务码。 */
const STALE_CHANGE_CODES: ReadonlySet<number> = new Set([
  ErrorCode.ATTENDANCE_FACT_CONFLICT,
  ErrorCode.OPTIMISTIC_LOCK_CONFLICT,
]);

/** 该错误码是否意味着"表单里的版本/事实已过期"（弹窗此时应只让用户刷新重开）。 */
export function attendanceChangeStale(code: number | undefined): boolean {
  return code !== undefined && STALE_CHANGE_CODES.has(code);
}

export interface AttendanceChangeTarget {
  campusId: string;
  clazzId: string;
  date: string;
  expectedVersion: null | string;
  name: string;
  studentId: string;
}

export function useAttendanceChange(
  scopeKey: MaybeRefOrGetter<string | undefined>,
  commit: (
    target: AttendanceChangeTarget,
    body: AttendanceChangeRequest,
  ) => Promise<unknown>,
  onSaved: () => void,
  newCommandId: () => string = () => crypto.randomUUID(),
) {
  const request = createLatestRequest();
  const target = shallowRef<AttendanceChangeTarget>();
  const action = ref<AttendanceWriteAction>('SIGN_IN');
  const remark = ref('');
  const reason = ref('');
  const error = shallowRef<unknown>();
  const submitting = ref(false);
  let disposed = false;
  let previous: undefined | { commandId: string; fingerprint: string };

  function close() {
    request.invalidate();
    target.value = undefined;
    remark.value = '';
    reason.value = '';
    error.value = undefined;
    submitting.value = false;
    previous = undefined;
  }

  function open(
    value: AttendanceChangeTarget,
    nextAction: AttendanceWriteAction,
    currentRemark = '',
  ) {
    if (disposed || !toValue(scopeKey)) return;
    close();
    target.value = { ...value };
    action.value = nextAction;
    remark.value = currentRemark;
  }

  async function submit() {
    const current = target.value;
    if (!current || disposed || submitting.value || !toValue(scopeKey)) return;
    if (
      (action.value !== 'SIGN_IN' && !reason.value.trim()) ||
      remark.value.length > 1000 ||
      reason.value.length > 1000
    )
      return;
    const input = {
      action: action.value,
      campusId: current.campusId,
      expectedVersion: current.expectedVersion,
      reason: reason.value.trim() || null,
      remark: action.value === 'CANCEL' ? null : remark.value.trim() || null,
      studentId: current.studentId,
    };
    const fingerprint = JSON.stringify([current.clazzId, current.date, input]);
    const commandId =
      previous?.fingerprint === fingerprint
        ? previous.commandId
        : newCommandId();
    previous = { commandId, fingerprint };
    submitting.value = true;
    error.value = undefined;
    await request.run(() => commit(current, { ...input, commandId }), {
      onError: (cause) => {
        error.value = cause;
      },
      onResult: () => {
        close();
        onSaved();
      },
      onSettled: () => {
        submitting.value = false;
      },
    });
  }

  const stop = watch(() => toValue(scopeKey), close, { flush: 'sync' });
  onScopeDispose(() => {
    disposed = true;
    stop();
    request.invalidate();
  });
  return {
    action,
    close,
    error,
    open,
    reason,
    remark,
    submit,
    submitting,
    target,
  };
}
