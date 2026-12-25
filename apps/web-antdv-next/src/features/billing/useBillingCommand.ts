import type { BillingReceipt } from '#/api/billing-types';

import { onScopeDispose, ref, shallowRef } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

import { billingApi } from '#/api/billing';

import { commandOutcome } from './command-outcome';
import { billingErrorStatus, billingErrorText } from './errors';
import { usePendingBillingReceipts } from './usePendingBillingReceipts';

export interface BillingConfirmation {
  title: string;
  details: string[];
  acceptText?: string;
  receiptAction?: string;
  submit: (commandId: string) => Promise<BillingReceipt>;
  onSuccess: (receipt: BillingReceipt) => void;
  onRejected?: (error: unknown) => void;
}

export function useBillingCommand(campusId: () => string) {
  const confirmation = shallowRef<BillingConfirmation>();
  const commandId = ref('');
  const busy = ref(false);
  const mode = ref<'confirm' | 'retry' | 'unknown'>('confirm');
  const notice = ref('');
  let disposed = false;
  let clearPending: (() => void) | undefined;
  const pending = usePendingBillingReceipts(campusId);
  onBeforeRouteLeave(() => !busy.value && mode.value === 'confirm');

  onScopeDispose(() => {
    disposed = true;
  });

  function prepare(action: BillingConfirmation) {
    if (confirmation.value) return;
    commandId.value = crypto.randomUUID();
    mode.value = 'confirm';
    notice.value = '';
    confirmation.value = action;
  }

  function close() {
    if (busy.value || mode.value !== 'confirm') return;
    confirmation.value = undefined;
    notice.value = '';
  }

  function finish(action: BillingConfirmation, receipt: BillingReceipt) {
    if (
      receipt.commandId !== commandId.value ||
      (action.receiptAction && receipt.action !== action.receiptAction) ||
      !receipt.entityId
    ) {
      mode.value = 'unknown';
      notice.value = '回执与本次登记不一致，请核对原编号，请勿再次收付款。';
      return;
    }
    clearPending?.();
    clearPending = undefined;
    if (disposed) return;
    confirmation.value = undefined;
    mode.value = 'confirm';
    notice.value = '';
    action.onSuccess(receipt);
  }

  async function submit() {
    const action = confirmation.value;
    if (!action || busy.value || mode.value === 'unknown') return;
    busy.value = true;
    notice.value = '';
    try {
      clearPending ??= pending.remember(commandId.value);
      finish(action, await action.submit(commandId.value));
    } catch (error) {
      if (commandOutcome(billingErrorStatus(error)) === 'unknown') {
        if (disposed) return;
        mode.value = 'unknown';
        notice.value = '登记结果待核实，请勿再次收付款。';
      } else {
        clearPending?.();
        clearPending = undefined;
        if (disposed) return;
        mode.value = 'confirm';
        confirmation.value = undefined;
        notice.value = billingErrorText(error);
        action.onRejected?.(error);
      }
    } finally {
      if (!disposed) busy.value = false;
    }
  }

  async function checkReceipt() {
    const action = confirmation.value;
    if (!action || busy.value || mode.value === 'confirm') return;
    busy.value = true;
    try {
      const receipt = await billingApi(campusId()).receipt(commandId.value);
      if (disposed) return;
      if (receipt) {
        finish(action, receipt);
      } else {
        mode.value = 'retry';
        notice.value =
          '暂未查到回执，请勿再次收付款。请先核对原流水，确认已收付后仅用原编号补登记。';
      }
    } catch {
      if (!disposed) {
        mode.value = 'unknown';
        notice.value = '暂时无法核对回执，请勿再次收付款。';
      }
    } finally {
      if (!disposed) busy.value = false;
    }
  }

  return {
    confirmation,
    commandId,
    busy,
    mode,
    error: notice,
    prepare,
    submit,
    checkReceipt,
    close,
  };
}

export type BillingCommand = ReturnType<typeof useBillingCommand>;
