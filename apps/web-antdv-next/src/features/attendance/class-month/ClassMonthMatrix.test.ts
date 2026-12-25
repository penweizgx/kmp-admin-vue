import type { App, FunctionalComponent } from 'vue';

import type {
  ClassMonthDayTarget,
  ClassMonthMatrixInput,
  ClassMonthStudent,
} from './model';

import { createApp, h } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import ClassMonthMatrix from './ClassMonthMatrix.vue';

vi.mock('antdv-next', async () => {
  const { h } = await import('vue');
  function asElement(tag: 'button' | 'span') {
    const component: FunctionalComponent = (_props, { attrs, slots }) =>
      h(tag, attrs, slots.default?.());
    component.inheritAttrs = false;
    return component;
  }
  return {
    Button: asElement('button'),
    Empty: () => null,
    Tag: asElement('span'),
  };
});

let app: App | undefined;
let host: HTMLElement | undefined;

function mount(matrix: ClassMonthMatrixInput) {
  const element = document.createElement('div');
  document.body.append(element);
  host = element;
  const onOpenDay = vi.fn<(target: ClassMonthDayTarget) => void>();

  app = createApp({
    render: () =>
      h(
        ClassMonthMatrix,
        { matrix, onOpenDay },
        {
          'row-actions': ({
            student,
          }: {
            student: Pick<ClassMonthStudent, 'id'>;
          }) =>
            h('button', { 'data-student': student.id, type: 'button' }, '归档'),
        },
      ),
  });
  app.mount(element);
  return { element, onOpenDay };
}

afterEach(() => {
  app?.unmount();
  host?.remove();
});

describe('班级月度矩阵', () => {
  it('只允许查看由宿主明确授权的日格', () => {
    const { element, onOpenDay } = mount({
      attendanceDates: ['2026-11-12', '2026-11-13', '2026-11-16', '2026-11-30'],
      month: '2026-11',
      status: 'pendingArchive',
      students: [
        {
          archiveStatus: 'archived',
          days: [
            { canViewDetails: true, date: '2026-11-12', status: 'present' },
            { canViewDetails: false, date: '2026-11-13', status: 'leave' },
            { canViewDetails: false, date: '2026-11-30', status: 'notStarted' },
          ],
          events: [{ date: '2026-11-15', kind: 'transferredOut' }],
          id: '9223372036854775807',
          name: '学生甲',
        },
      ],
    });

    expect(element.querySelector('th[scope="row"] time')?.textContent).toBe(
      '2026-11-15',
    );
    expect(element.textContent).toContain('当日不在本班考勤范围');
    expect(element.textContent).toContain('尚未开始');
    const dayButtons =
      element.querySelectorAll<HTMLButtonElement>('button[aria-label]');
    expect(dayButtons).toHaveLength(1);
    dayButtons[0]?.click();
    expect(onOpenDay).toHaveBeenCalledExactlyOnceWith({
      date: '2026-11-12',
      studentId: '9223372036854775807',
    });
  });

  it('零应考勤月保留学生及宿主提供的归档操作', () => {
    const { element } = mount({
      attendanceDates: [],
      month: '2026-02',
      status: 'noAttendanceDays',
      students: [
        {
          archiveStatus: 'unarchived',
          days: [],
          events: [],
          id: '1',
          name: '学生乙',
        },
      ],
    });

    expect(element.textContent).toContain('本月无应考勤日');
    expect(element.querySelector('th[scope="row"]')?.textContent).toContain(
      '学生乙',
    );
    expect(element.querySelector('button[data-student="1"]')?.textContent).toBe(
      '归档',
    );
    expect(element.querySelector('thead time')).toBeNull();
  });
});
