import { createApp, nextTick, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAcademicTermOptions } from '../../composables/useAcademicTermOptions';
import { useClazzList } from './useClazzList';

const fake = vi.hoisted(() => ({
  list: vi.fn(),
  terms: vi.fn(),
  allowed: { value: true },
}));
vi.mock('#/store/campus', () => ({
  useCampusStore: () => ({ campusId: '51', stage: 'KINDERGARTEN' }),
}));
vi.mock('#/api/clazz', () => ({
  CLAZZ_SORT_FIELDS: ['name', 'campusId', 'status'],
  gradeLevelOptions: () => [],
  listClazzesApi: fake.list,
  listAcademicTermsApi: fake.terms,
}));
vi.mock('#/features/clazz/useClazzAccess', async () => {
  const { computed } = await import('vue');
  return {
    useClazzAccess: () => ({
      canReadClazz: computed(() => fake.allowed.value),
      canReadTerm: computed(() => fake.allowed.value),
    }),
  };
});
vi.mock('#/locales', () => ({ $t: (key: string) => key }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
let app: ReturnType<typeof createApp>;
let host: HTMLDivElement;
function mount<T>(setup: () => T): T {
  let state!: T;
  app = createApp({
    setup() {
      state = setup();
      return () => null;
    },
  });
  app.mount(host);
  return state;
}
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}
beforeEach(() => {
  fake.allowed = ref(true);
  fake.list.mockReset();
  fake.terms.mockReset().mockResolvedValue({ items: [] });
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => {
  app.unmount();
  host.remove();
});

describe('班级列表与校区学期请求隔离', () => {
  it('初始化、翻页和重置都限定顶部校区', () => {
    fake.list.mockResolvedValue({ items: [], total: '0', totalPages: 0 });
    const list = mount(useClazzList);
    list.handlePageChange(2);
    list.resetFilters();
    expect(fake.list).toHaveBeenCalledTimes(3);
    for (const [query] of fake.list.mock.calls)
      expect(query.campusId).toBe('51');
    expect(fake.terms).toHaveBeenCalledWith(
      expect.objectContaining({ campusId: '51' }),
    );
  });

  it('快速翻页时，后到的第一页不能覆盖第二页', async () => {
    const first = deferred();
    const second = deferred();
    fake.list
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const list = mount(useClazzList);
    list.handlePageChange(2);
    second.resolve({
      items: [{ clazzId: 'page-2' }],
      total: '40',
      totalPages: 2,
    });
    await flush();
    first.resolve({
      items: [{ clazzId: 'page-1' }],
      total: '20',
      totalPages: 1,
    });
    await flush();
    expect(list.items.value).toEqual([{ clazzId: 'page-2' }]);
    expect(list.total.value).toBe('40');
    expect(list.page.value).toBe(2);
  });

  it('切换校区立即清空候选，旧校区失败不能清空新校区学期', async () => {
    const first = deferred();
    const second = deferred();
    fake.terms
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const terms = mount(useAcademicTermOptions);
    const old = terms.load('campus-a');
    const latest = terms.load('campus-b');
    second.resolve({ items: [{ termId: 'term-b' }] });
    await latest;
    first.reject(new Error('old failure'));
    await old;
    expect(terms.terms.value).toEqual([{ termId: 'term-b' }]);
  });

  it('撤销读权限会清空列表并阻止在途响应恢复旧数据', async () => {
    const first = deferred();
    fake.list.mockReturnValueOnce(first.promise);
    const list = mount(useClazzList);
    fake.allowed.value = false;
    first.resolve({ items: [{ clazzId: 'old' }], total: '1', totalPages: 1 });
    await flush();
    expect(list.items.value).toEqual([]);
    expect(list.total.value).toBe('0');
    expect(list.loading.value).toBe(false);
    expect(fake.list).toHaveBeenCalledTimes(1);
  });
});
