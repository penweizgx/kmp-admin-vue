import { h, onScopeDispose, ref, shallowRef } from 'vue';

import { Modal } from 'antdv-next';

interface Decision {
  cancelText?: string;
  content?: string;
  okText?: string;
  onCancel?: () => void;
  onOk: () => Promise<void> | void;
  title: string;
}

// 在当前页面内渲染确认框。重复导航不能替换前一次等待确认的操作。
export function useBillingDecision() {
  const active = shallowRef<Decision>();
  const busy = ref(false);

  function ask(options: Decision) {
    if (active.value) {
      options.onCancel?.();
      return;
    }
    active.value = options;
  }

  function cancel() {
    if (busy.value) return;
    const pending = active.value;
    active.value = undefined;
    pending?.onCancel?.();
  }

  async function accept() {
    const pending = active.value;
    if (!pending || busy.value) return;
    busy.value = true;
    try {
      await pending.onOk();
    } finally {
      active.value = undefined;
      busy.value = false;
    }
  }

  onScopeDispose(cancel);
  function BillingDecision() {
    const options = active.value;
    if (!options) return null;
    return h(
      Modal,
      {
        open: true,
        title: options.title,
        okText: options.okText ?? '确定',
        cancelText: options.cancelText ?? '取消',
        confirmLoading: busy.value,
        closable: !busy.value,
        keyboard: !busy.value,
        maskClosable: false,
        onOk: accept,
        onCancel: cancel,
      },
      () => options.content,
    );
  }

  return { ask, BillingDecision };
}
