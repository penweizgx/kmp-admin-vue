// 调班提交的生命周期：关闭、换源关系或改目标/生效日都会作废在途请求，只有当前代次能回填结果。
import type { TransferBlockedDates } from '../components/transfer-block';

import { onScopeDispose, reactive, ref, shallowRef } from 'vue';

import { createLatestRequestGate } from '../../../../utils/async-request';

export interface TransferRequest {
  effectiveFrom: string;
  reason: string;
  sourceClazzId: string;
  studentId: string;
  toClazzId: string;
}

export interface TransferSubmissionHandlers<TResult> {
  onBlocked?(error: unknown): void;
  onFailed?(error: unknown): void;
  onSubmitted(result: TResult): void;
  resolveBlock(
    error: unknown,
    request: TransferRequest,
  ): TransferBlockedDates | undefined;
}

/** 提交代次与草稿的持有者；组件只负责把它接到 UI 与请求函数。 */
export function useTransferSubmission() {
  const gate = createLatestRequestGate();
  const draft = reactive({
    effectiveFrom: null as null | string,
    reason: '',
    toClazzId: null as null | string,
  });
  const block = shallowRef<TransferBlockedDates>();
  const submitting = ref(false);
  let studentId = '';
  let sourceClazzId = '';

  /** 打开即换代次：即使旧请求随后失败，也不会把阻塞明细写到新弹窗。 */
  function open(next: {
    effectiveFrom: null | string;
    sourceClazzId: string;
    studentId: string;
  }) {
    gate.begin();
    block.value = undefined;
    submitting.value = false;
    studentId = next.studentId;
    sourceClazzId = next.sourceClazzId;
    draft.effectiveFrom = next.effectiveFrom;
    draft.reason = '';
    draft.toClazzId = null;
  }

  /** 关闭或换源关系：在途请求的成功、失败和收尾一律丢弃，旧阻塞明细同时失效。 */
  function invalidate() {
    gate.begin();
    block.value = undefined;
    submitting.value = false;
  }

  function close() {
    invalidate();
    studentId = '';
    sourceClazzId = '';
  }

  // 组件卸载或宿主整体销毁后，旧请求不得再写回、提示或触发保存事件。
  onScopeDispose(close);

  /** 目标班或生效日变了，上一份阻塞明细对应的是别的调班请求，不能继续展示；原因变化不影响。 */
  function update(patch: Partial<typeof draft>) {
    if (
      (patch.toClazzId !== undefined && patch.toClazzId !== draft.toClazzId) ||
      (patch.effectiveFrom !== undefined &&
        patch.effectiveFrom !== draft.effectiveFrom)
    ) {
      invalidate();
    }
    if (patch.toClazzId !== undefined) draft.toClazzId = patch.toClazzId;
    if (patch.effectiveFrom !== undefined)
      draft.effectiveFrom = patch.effectiveFrom;
    if (patch.reason !== undefined) draft.reason = patch.reason;
  }

  async function submit<TResult>(
    commit: (request: TransferRequest) => Promise<TResult>,
    handlers: TransferSubmissionHandlers<TResult>,
  ): Promise<void> {
    const { effectiveFrom, toClazzId } = draft;
    if (
      !studentId ||
      !sourceClazzId ||
      !effectiveFrom ||
      !toClazzId ||
      submitting.value
    )
      return;
    const request: TransferRequest = {
      effectiveFrom,
      reason: draft.reason.trim(),
      sourceClazzId,
      studentId,
      toClazzId,
    };
    const token = gate.begin();
    submitting.value = true;
    block.value = undefined;
    try {
      const result = await commit(request);
      if (gate.isLatest(token)) handlers.onSubmitted(result);
    } catch (error) {
      if (!gate.isLatest(token)) return;
      const blocked = handlers.resolveBlock(error, request);
      if (blocked) {
        block.value = blocked;
        handlers.onBlocked?.(error);
      } else handlers.onFailed?.(error);
    } finally {
      if (gate.isLatest(token)) submitting.value = false;
    }
  }

  return { block, close, draft, invalidate, open, submit, submitting, update };
}
