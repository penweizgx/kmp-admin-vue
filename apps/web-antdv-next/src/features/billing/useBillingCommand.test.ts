import type { BillingReceipt } from '../../api/billing-types';

import { effectScope } from 'vue';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useBillingCommand } from './useBillingCommand';

const { billingApi, fetchReceipt, forget, remember } = vi.hoisted(() => {
  const fetchReceipt = vi.fn();
  const forget = vi.fn();
  const remember = vi.fn(() => forget);
  const billingApi = vi.fn(() => ({ receipt: fetchReceipt }));
  return { billingApi, fetchReceipt, forget, remember };
});

vi.mock('#/api/billing', () => ({ billingApi }));
vi.mock('#/api/types', async () => import('../../api/types'));
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn() }));
vi.mock('./usePendingBillingReceipts', () => ({
  usePendingBillingReceipts: () => ({ remember }),
}));

const campusId = '12345000000000999';
let scope = effectScope();

beforeEach(() => {
  scope = effectScope();
  vi.clearAllMocks();
});

afterEach(() => {
  scope.stop();
});

function startCommand() {
  const command = scope.run(() => useBillingCommand(() => campusId));
  if (!command) throw new Error('无法启动收费命令作用域');
  const submit = vi.fn<(id: string) => Promise<BillingReceipt>>();
  const onSuccess = vi.fn();
  submit.mockRejectedValueOnce(new Error('请求超时'));
  command.prepare({ title: '确认收费', details: [], submit, onSuccess });
  const receipt: BillingReceipt = {
    commandId: command.commandId.value,
    action: 'RECORD_CHARGE',
    entityId: '90071992547409931',
    version: '0',
    committedAt: '2026-12-15T09:00:00Z',
  };
  return { command, receipt, submit, onSuccess };
}

it('超时后冻结提交并查询当前校区的原回执，查到即完成', async () => {
  const { command, onSuccess, receipt, submit } = startCommand();
  fetchReceipt.mockResolvedValueOnce(receipt);

  await command.submit();
  expect(command.mode.value).toBe('unknown');
  expect(remember).toHaveBeenCalledWith(receipt.commandId);
  expect(forget).not.toHaveBeenCalled();
  command.close();
  await command.submit();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(command.confirmation.value).toBeDefined();

  await command.checkReceipt();
  expect(billingApi).toHaveBeenCalledWith(campusId);
  expect(fetchReceipt).toHaveBeenCalledWith(receipt.commandId);
  expect(onSuccess).toHaveBeenCalledExactlyOnceWith(receipt);
  expect(forget).toHaveBeenCalledTimes(1);
  expect(command.confirmation.value).toBeUndefined();
});

it('查无回执后沿用原编号重试，原操作只清理一次', async () => {
  const { command, onSuccess, receipt, submit } = startCommand();
  fetchReceipt.mockResolvedValueOnce(null);
  submit.mockResolvedValueOnce(receipt);

  await command.submit();
  await command.checkReceipt();
  expect(command.mode.value).toBe('retry');
  expect(onSuccess).not.toHaveBeenCalled();
  expect(forget).not.toHaveBeenCalled();

  await command.submit();
  expect(submit.mock.calls).toEqual([[receipt.commandId], [receipt.commandId]]);
  expect(remember).toHaveBeenCalledExactlyOnceWith(receipt.commandId);
  expect(onSuccess).toHaveBeenCalledExactlyOnceWith(receipt);
  expect(forget).toHaveBeenCalledTimes(1);
  expect(command.confirmation.value).toBeUndefined();
});

it('错号回执不可清除，查无结果允许再查且不产生新写入', async () => {
  const { command, receipt, submit, onSuccess } = startCommand();
  fetchReceipt
    .mockResolvedValueOnce({ ...receipt, commandId: 'wrong' })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(receipt);
  await command.submit();
  await command.checkReceipt();
  expect(command.mode.value).toBe('unknown');
  expect(forget).not.toHaveBeenCalled();
  await command.checkReceipt();
  expect(command.mode.value).toBe('retry');
  await command.checkReceipt();
  expect(onSuccess).toHaveBeenCalledWith(receipt);
  expect(submit).toHaveBeenCalledTimes(1);
});
