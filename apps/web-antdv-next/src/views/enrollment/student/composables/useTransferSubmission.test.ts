import { effectScope, nextTick } from 'vue';

import { describe, expect, it } from 'vitest';

import { useTransferSubmission } from './useTransferSubmission';

const BLOCK = {
  campusId: '200',
  clazzId: '300',
  dates: ['2026-11-01'],
  months: [],
  studentId: '100',
};

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, reject, resolve };
};

const respond = (resolveBlock = true) => ({
  onBlocked: () => {},
  onFailed: () => {},
  onSubmitted: () => {},
  resolveBlock: () =>
    resolveBlock ? { ...BLOCK, dates: [...BLOCK.dates] } : undefined,
});

const setup = () => {
  const scope = effectScope();
  const submission = scope.run(() => useTransferSubmission());
  if (!submission) throw new Error('作用域未创建');
  submission.open({
    effectiveFrom: '2026-11-05',
    sourceClazzId: '300',
    studentId: '100',
  });
  submission.update({ reason: '家长申请', toClazzId: '400' });
  return { scope, submission };
};

describe('调班提交生命周期', () => {
  it('60001 后保留目标班/生效日/原因草稿并显示阻塞日期', async () => {
    const { submission } = setup();
    const failure = deferred<never>();
    const calls: string[] = [];
    const running = submission.submit(() => failure.promise, {
      ...respond(),
      onBlocked: () => calls.push('blocked'),
      onFailed: () => calls.push('failed'),
    });
    failure.reject(new Error('boom'));
    await running;
    expect(calls).toEqual(['blocked']);
    expect(submission.block.value?.dates).toEqual(['2026-11-01']);
    expect(submission.draft).toEqual({
      effectiveFrom: '2026-11-05',
      reason: '家长申请',
      toClazzId: '400',
    });
    expect(submission.submitting.value).toBe(false);
  });

  it('关闭后旧请求的失败不回填、不提示，重开也不继承旧阻塞', async () => {
    const { submission } = setup();
    const failure = deferred<never>();
    const calls: string[] = [];
    const running = submission.submit(() => failure.promise, {
      ...respond(),
      onBlocked: () => calls.push('blocked'),
      onFailed: () => calls.push('failed'),
    });
    submission.close();
    // 重开到另一源关系（新代次）
    submission.open({
      effectiveFrom: '2026-12-01',
      sourceClazzId: '301',
      studentId: '100',
    });
    failure.reject(new Error('late'));
    await running;
    await nextTick();
    expect(calls).toEqual([]);
    expect(submission.block.value).toBeUndefined();
    expect(submission.submitting.value).toBe(false);
  });

  it('改目标班或生效日会作废旧阻塞明细，仅改原因不会', async () => {
    const { submission } = setup();
    const failure = deferred<never>();
    const running = submission.submit(() => failure.promise, respond());
    failure.reject(new Error('boom'));
    await running;
    expect(submission.block.value).toBeDefined();

    submission.update({ reason: '补充说明' });
    expect(submission.block.value).toBeDefined();

    submission.update({ toClazzId: '500' });
    expect(submission.block.value).toBeUndefined();

    // 用旧的 60001 响应再提交并改生效日：同样失效。
    const second = deferred<never>();
    const again = submission.submit(() => second.promise, respond());
    second.reject(new Error('boom'));
    await again;
    expect(submission.block.value).toBeDefined();
    submission.update({ effectiveFrom: '2026-11-06' });
    expect(submission.block.value).toBeUndefined();
  });

  it('换学生（重开另一学生）后旧请求成功不得触发保存', async () => {
    const { submission } = setup();
    const success = deferred<{ targetValidFrom: string }>();
    const calls: string[] = [];
    const running = submission.submit(() => success.promise, {
      ...respond(),
      onSubmitted: () => calls.push('saved'),
    });
    submission.open({
      effectiveFrom: '2026-12-01',
      sourceClazzId: '300',
      studentId: '101',
    });
    success.resolve({ targetValidFrom: '2026-11-05' });
    await running;
    expect(calls).toEqual([]);
    expect(submission.submitting.value).toBe(false);
  });

  it('作用域销毁后旧请求不回填、不触发提示', async () => {
    const { scope, submission } = setup();
    const success = deferred<{ targetValidFrom: string }>();
    const calls: string[] = [];
    const running = submission.submit(() => success.promise, {
      ...respond(),
      onSubmitted: () => calls.push('saved'),
    });
    scope.stop();
    success.resolve({ targetValidFrom: '2026-11-05' });
    await running;
    expect(calls).toEqual([]);
    expect(submission.block.value).toBeUndefined();
    expect(submission.submitting.value).toBe(false);
  });

  it('缺少目标班或学生时不会发请求', async () => {
    const scope = effectScope();
    const submission = scope.run(() => useTransferSubmission());
    if (!submission) throw new Error('作用域未创建');
    submission.open({
      effectiveFrom: '2026-11-05',
      sourceClazzId: '300',
      studentId: '',
    });
    submission.update({ toClazzId: '400' });
    let called = 0;
    await submission.submit(async () => {
      called += 1;
      return {};
    }, respond());
    expect(called).toBe(0);
    scope.stop();
  });
});
