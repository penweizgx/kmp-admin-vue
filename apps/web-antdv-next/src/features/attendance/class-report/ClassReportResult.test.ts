import type { App, FunctionalComponent } from 'vue';

import type {
  ClassReportGenerationAction,
  ClassReportGenerationRequest,
  ClassReportInput,
  ClassReportSnapshot,
} from './model';

import { createApp, h, nextTick, shallowRef } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import ClassReportResult from './ClassReportResult.vue';

vi.mock('antdv-next', async () => {
  const { h } = await import('vue');
  function asElement(tag: 'button' | 'span') {
    const component: FunctionalComponent = (_props, { attrs, slots }) =>
      h(tag, attrs, slots.default?.());
    component.inheritAttrs = false;
    return component;
  }
  return { Button: asElement('button'), Tag: asElement('span') };
});

const current = {
  campusId: '1',
  clazzId: '9223372036854775807',
  clazzName: 'B 班',
  month: '2026-11',
};
const result: ClassReportSnapshot = {
  calendarBasis: '校历 A',
  generatedAt: '2026-12-02T00:00:00Z',
  generatedAtLabel: '2026-12-02 08:00',
  students: [
    {
      expectedDays: 4,
      id: '1',
      leaveDays: 2,
      name: '学生甲',
      presentDays: 2,
      rate: 50,
    },
    {
      expectedDays: 1,
      id: '2',
      leaveDays: 0,
      name: '学生乙',
      presentDays: 1,
      rate: 100,
    },
  ],
  totals: { expectedDays: 5, leaveDays: 2, presentDays: 3, rate: 75 },
  version: '1',
};

let app: App | undefined;
let host: HTMLElement | undefined;

function mount(
  input: ClassReportInput,
  capability?: ClassReportGenerationAction,
) {
  const element = document.createElement('div');
  document.body.append(element);
  host = element;

  const report = shallowRef(input);
  const action = shallowRef(capability);
  const onRequestGeneration =
    vi.fn<(request: ClassReportGenerationRequest) => void>();
  app = createApp({
    render: () =>
      h(ClassReportResult, {
        action: action.value,
        onRequestGeneration,
        report: report.value,
      }),
  });
  app.mount(element);

  return { action, element, onRequestGeneration, report };
}

afterEach(() => {
  app?.unmount();
  host?.remove();
});

describe('班级归档报表结果', () => {
  it('待生成时只展示状态和获授权的操作，确认目标跟随抽屉当前班月', async () => {
    const { element, onRequestGeneration, report } = mount(
      {
        ...current,
        clazzId: '2',
        clazzName: 'A 班',
        month: '2026-10',
        status: 'pending',
      },
      { enabled: true },
    );
    report.value = { ...current, status: 'pending' };
    await nextTick();

    expect(element.textContent).toContain('B 班 2026-11');
    expect(element.textContent).toContain('待生成');
    expect(element.querySelector('table, dl')).toBeNull();

    element.querySelector('button')?.click();
    expect(onRequestGeneration).toHaveBeenCalledExactlyOnceWith({
      ...current,
      mode: 'generate',
    });
  });

  it('待更新时展示旧成功版本，重生成请求不会清掉旧结果', async () => {
    const { action, element, onRequestGeneration } = mount(
      { ...current, result, status: 'stale' },
      { enabled: true },
    );

    expect(element.textContent).toContain('待更新');
    expect(element.textContent).toContain('上一次成功生成的结果');
    expect(element.textContent).toContain('校历 A');
    expect(element.textContent).toContain('2026-12-02 08:00');
    expect(element.textContent).toContain('75%');
    expect(element.textContent).not.toContain('60%');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);

    element.querySelector('button')?.click();
    expect(onRequestGeneration).toHaveBeenCalledExactlyOnceWith({
      ...current,
      mode: 'regenerate',
    });

    action.value = { enabled: true, submitting: true };
    await nextTick();
    element.querySelector('button')?.click();
    expect(onRequestGeneration).toHaveBeenCalledTimes(1);
    expect(element.textContent).toContain('待更新');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('成功的零考勤报表保留零天数据及学生行，出勤率不适用', () => {
    const zeroDays = {
      expectedDays: 0,
      leaveDays: 0,
      presentDays: 0,
      rate: null,
    };
    const { element } = mount({
      ...current,
      result: {
        ...result,
        students: [{ ...zeroDays, id: '1', name: '学生丙' }],
        totals: zeroDays,
      },
      status: 'generated',
    });

    expect(element.textContent).toContain('已生成');
    expect(element.querySelector('button')).toBeNull();
    expect(element.textContent?.match(/不适用/g)).toHaveLength(2);
    expect(
      Array.from(
        element.querySelectorAll('tbody td'),
        (cell) => cell.textContent,
      ),
    ).toEqual(['0', '0', '0', '不适用']);
  });

  it('无学生的成功报表显示不适用，禁用操作附原因且不能提交', () => {
    const zeroDays = {
      expectedDays: 0,
      leaveDays: 0,
      presentDays: 0,
      rate: null,
    };
    const { element, onRequestGeneration } = mount(
      {
        ...current,
        result: { ...result, students: [], totals: zeroDays },
        status: 'generated',
      },
      { enabled: false, reason: '当前不可重新生成' },
    );

    expect(element.textContent).toContain('不适用');
    expect(element.textContent).toContain('本报表无学生明细');
    expect(element.textContent).toContain('当前不可重新生成');
    const button = element.querySelector('button');
    expect(button?.disabled).toBe(true);
    button?.click();
    expect(onRequestGeneration).not.toHaveBeenCalled();
  });
});
