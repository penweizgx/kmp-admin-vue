import type { PropType } from 'vue';

import type { EmployeePageResult } from '../../../api/employee-utils';

import { createApp, nextTick } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import EmployeeSearchSelect from './employee-search-select.vue';

const fake = vi.hoisted(() => ({
  list: vi.fn(),
  search: (_value: string) => {},
  open: () => {},
  options: [] as Array<{ value: string }>,
  loading: false,
}));
vi.mock('#/store/campus', () => ({
  useCampusStore: () => ({ campusId: '51' }),
}));
vi.mock('#/api/employee', () => ({ listEmployeesApi: fake.list }));
vi.mock(
  '#/api/clazz-teaching',
  () => import('../../../api/clazz-teaching-utils'),
);
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('#/features/staffing/useEmployeeAccess', async () => {
  const { ref } = await import('vue');
  return { useEmployeeAccess: () => ({ canListEmployees: ref(true) }) };
});
vi.mock('antdv-next', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    Alert: { render: () => null },
    Select: defineComponent({
      props: {
        options: {
          type: Array as PropType<Array<{ value: string }>>,
          default: () => [],
        },
        loading: Boolean,
      },
      emits: ['search', 'dropdownVisibleChange'],
      setup(props, { emit }) {
        fake.search = (value) => emit('search', value);
        fake.open = () => emit('dropdownVisibleChange', true);
        return () => {
          fake.options = props.options;
          fake.loading = props.loading;
          return h('div');
        };
      },
    }),
  };
});

function deferred() {
  let resolve!: (value: EmployeePageResult) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<EmployeePageResult>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function page(employeeId: string): EmployeePageResult {
  return {
    items: [{ employeeId, name: employeeId }] as EmployeePageResult['items'],
    page: 1,
    size: 20,
    total: '1',
    totalNumber: 1,
    totalPages: 1,
  };
}
let app: ReturnType<typeof createApp>;
let host: HTMLDivElement;
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}
beforeEach(() => {
  vi.useFakeTimers();
  fake.list.mockReset();
  fake.options = [];
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(EmployeeSearchSelect);
  app.mount(host);
});
afterEach(() => {
  app.unmount();
  host.remove();
  vi.useRealTimers();
});

describe('教师搜索防抖竞态', () => {
  it('防抖期间返回的旧结果不能成为新关键词的候选或提前结束加载', async () => {
    const old = deferred();
    const latest = deferred();
    fake.list
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(latest.promise);
    fake.open();
    fake.search('new');
    old.resolve(page('old'));
    await flush();
    expect(fake.options).toEqual([]);
    await vi.advanceTimersByTimeAsync(300);
    expect(fake.list).toHaveBeenCalledTimes(2);
    expect(fake.list.mock.calls[1]?.[0]).toMatchObject({
      unitId: '51',
      keyword: 'new',
      page: 1,
    });
    expect(fake.loading).toBe(true);
    latest.resolve(page('new'));
    await flush();
    expect(fake.options.map((row) => row.value)).toEqual(['new']);
    expect(fake.loading).toBe(false);
  });

  it('防抖期间的旧失败不显示错误，也不触发额外加载', async () => {
    const old = deferred();
    fake.list
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(page('new'));
    fake.open();
    fake.search('new');
    old.reject(new Error('old failed'));
    await flush();
    fake.open();
    expect(fake.list).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(300);
    await flush();
    expect(fake.options.map((row) => row.value)).toEqual(['new']);
  });
});
