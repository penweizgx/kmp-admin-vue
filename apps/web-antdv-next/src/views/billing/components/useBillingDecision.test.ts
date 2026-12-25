import { effectScope } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { useBillingDecision } from './useBillingDecision';

vi.mock('antdv-next', () => ({ Modal: { name: 'Modal' } }));

function mountDecision() {
  const scope = effectScope();
  const decision = scope.run(useBillingDecision);
  if (!decision) throw new Error('确认框未初始化');
  const { BillingDecision } = decision;
  function controls() {
    return BillingDecision()?.props as {
      cancelText: string;
      okText: string;
      onCancel: () => void;
      onOk: () => Promise<void>;
    };
  }
  return { ...decision, controls, scope };
}

describe('财务二次确认', () => {
  it('保留明确按钮，继续录入不会丢弃草稿', () => {
    const { ask, controls, BillingDecision, scope } = mountDecision();
    const onCancel = vi.fn();
    const onOk = vi.fn();
    ask({
      title: '放弃本次录入？',
      okText: '放弃录入',
      cancelText: '继续录入',
      onCancel,
      onOk,
    });
    expect(controls()).toMatchObject({
      okText: '放弃录入',
      cancelText: '继续录入',
    });
    controls().onCancel();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onOk).not.toHaveBeenCalled();
    expect(BillingDecision()).toBeNull();
    scope.stop();
  });

  it('重复导航及卸载时结清待确认的路由守卫', () => {
    const { ask, scope } = mountDecision();
    const first = vi.fn();
    const next = vi.fn();
    ask({ title: '离开', onCancel: first, onOk: vi.fn() });
    ask({ title: '切换', onCancel: next, onOk: vi.fn() });
    expect(next).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
    scope.stop();
    expect(first).toHaveBeenCalledOnce();
  });

  it('等待原操作期间双击确认只执行一次', async () => {
    const { ask, controls, scope } = mountDecision();
    const onOk = vi.fn().mockResolvedValue(undefined);
    ask({ title: '重试原登记', onOk });
    const button = controls();
    await Promise.all([button.onOk(), button.onOk()]);
    expect(onOk).toHaveBeenCalledOnce();
    scope.stop();
  });
});
