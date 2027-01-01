import type { App } from 'vue';

import type { ClazzDetailView, ClazzView } from '#/api/clazz';

import { computed, createApp, defineComponent, h, nextTick } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ClazzSelect from './ClazzSelect.vue';

const apiMocks = vi.hoisted(() => ({
  getClazzApi: vi.fn(),
  listClazzesApi: vi.fn(),
}));

const accessState = vi.hoisted(() => ({
  canRead: true,
}));

const campusState = vi.hoisted(() => ({
  campusId: '100',
}));

vi.mock('#/api/clazz', () => ({
  getClazzApi: apiMocks.getClazzApi,
  listClazzesApi: apiMocks.listClazzesApi,
}));

vi.mock('#/features/clazz/useClazzAccess', () => ({
  useClazzAccess: () => ({
    canReadClazz: computed(() => accessState.canRead),
  }),
}));

vi.mock('#/store/campus', () => ({
  useCampusStore: () => ({
    get campusId() {
      return campusState.campusId;
    },
  }),
}));

vi.mock('#/locales', () => ({
  $t: (key: string, params?: Record<string, unknown>) => {
    if (key === 'page.clazzSelect.closedGroupMonth') {
      return `已结班 · ${params?.year}年${params?.month}月`;
    }
    if (key === 'page.clazzSelect.moreHint') {
      return `仅显示前 ${params?.shown} 条`;
    }
    const map: Record<string, string> = {
      'page.clazzSelect.activeGroup': '当前活跃班级',
      'page.clazzSelect.closedGroupUnknown': '已结班 · 更早',
      'page.clazzSelect.closedLoadFailed': '已结班班级加载失败',
      'page.clazzSelect.closedTag': '已结班',
      'page.clazzSelect.hideClosed': '隐藏已结班班级',
      'page.clazzSelect.loadingClosed': '正在加载已结班班级…',
      'page.clazzSelect.noClosedClazzes': '暂无已结班班级',
      'page.clazzSelect.placeholder': '请选择班级',
      'page.clazzSelect.retry': '重试',
      'page.clazzSelect.showClosed': '显示已结班班级',
    };
    return map[key] ?? key;
  },
}));

vi.mock('antdv-next', () => {
  const Button = defineComponent({
    name: 'StubButton',
    props: {
      disabled: Boolean,
      loading: Boolean,
      size: String,
      type: String,
    },
    emits: ['click'],
    setup(props, { emit, slots }) {
      return () =>
        h(
          'button',
          {
            'data-testid': 'toggle-closed-btn',
            disabled: props.disabled,
            onClick: () => emit('click'),
            type: 'button',
          },
          slots.default?.(),
        );
    },
  });
  const Divider = defineComponent({
    name: 'StubDivider',
    setup: () => () => h('hr'),
  });
  const Spin = defineComponent({
    name: 'StubSpin',
    setup: () => () => h('span', { class: 'spin' }),
  });
  const Select = defineComponent({
    name: 'StubSelect',
    props: {
      allowClear: Boolean,
      disabled: Boolean,
      filterOption: [Boolean, Function],
      loading: Boolean,
      options: { default: () => [], type: Array },
      placeholder: String,
      value: String,
    },
    emits: ['change', 'openChange', 'search'],
    setup(props, { slots }) {
      return () =>
        h('div', { 'data-testid': 'select-stub' }, [
          h(
            'div',
            { 'data-testid': 'select-options' },
            JSON.stringify(props.options),
          ),
          slots.popupRender
            ? slots.popupRender(h('div', { 'data-testid': 'menu' }))
            : null,
        ]);
    },
  });
  return { Button, Divider, Select, Spin };
});

function makeClazz(overrides: Partial<ClazzView> = {}): ClazzView {
  return {
    campusId: '100',
    campusName: '城北幼儿园',
    campusStage: 'KINDERGARTEN',
    capacity: 25,
    clazzId: '1',
    clazzType: 'PROMOTION',
    closedDate: null,
    currentGradeLevel: 'K3',
    currentGradeName: '中班',
    displayName: '中班·太阳班',
    endTermId: null,
    endTermName: null,
    gradeLevel: null,
    graduationWarning: false,
    graduationWarningText: null,
    name: '太阳班',
    resolvedTermId: '10',
    resolvedTermName: '2026 秋季学期',
    startGradeLevel: 'K2',
    startTermId: '10',
    startTermName: '2025 秋季学期',
    status: 'ACTIVE',
    timeStatus: 'ACTIVE',
    version: '1',
    ...overrides,
  };
}

function makeDetail(overrides: Partial<ClazzDetailView> = {}): ClazzDetailView {
  return {
    ...makeClazz(overrides),
    effectiveFromDate: '2025-09-01',
    effectiveToDate: '2026-07-15',
    ...overrides,
  };
}

let app: App | null = null;
let host: HTMLDivElement | null = null;

async function flush() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
  await nextTick();
}

function mountSelect(props: Record<string, unknown> = {}) {
  host = document.createElement('div');
  document.body.append(host);
  const resolved: Array<ClazzView | null> = [];
  app = createApp(ClazzSelect, {
    ...props,
    onResolved: (clazz: ClazzView | null) => {
      resolved.push(clazz);
    },
  });
  app.mount(host);
  return { host, resolved };
}

describe('clazz select component', () => {
  beforeEach(() => {
    accessState.canRead = true;
    campusState.campusId = '100';
    apiMocks.getClazzApi.mockReset();
    apiMocks.listClazzesApi.mockReset();
  });

  afterEach(() => {
    app?.unmount();
    app = null;
    host?.remove();
    host = null;
  });

  it('loads only active clazzes on mount without requesting closed clazzes', async () => {
    apiMocks.listClazzesApi.mockResolvedValue({
      items: [makeClazz({ clazzId: '1', displayName: '小班·太阳班' })],
      page: 1,
      size: 200,
      total: '1',
      totalPages: 1,
    });

    const mounted = mountSelect();
    await flush();

    expect(apiMocks.listClazzesApi).toHaveBeenCalledTimes(1);
    expect(apiMocks.listClazzesApi).toHaveBeenCalledWith({
      campusId: '100',
      page: 1,
      size: 200,
      status: 'ACTIVE',
    });
    expect(
      mounted.host.querySelector('[data-testid="select-options"]')?.textContent,
    ).toContain('小班·太阳班');
  });

  it('lazy-loads closed clazzes sorted desc on demand and reuses cache when toggled', async () => {
    apiMocks.listClazzesApi.mockImplementation(
      async (params: { status?: string }) => {
        if (params.status === 'ACTIVE') {
          return {
            items: [makeClazz({ clazzId: '1', displayName: '小班·太阳班' })],
            page: 1,
            size: 200,
            total: '1',
            totalPages: 1,
          };
        }
        return {
          items: [
            makeClazz({
              clazzId: '2',
              closedDate: '2026-07-10',
              displayName: '大班·毕业班',
              status: 'CLOSED',
            }),
          ],
          page: 1,
          size: 200,
          total: '1',
          totalPages: 1,
        };
      },
    );

    const mounted = mountSelect();
    await flush();

    const toggle = mounted.host.querySelector(
      '[data-testid="toggle-closed-btn"]',
    ) as HTMLButtonElement;
    expect(toggle.textContent).toContain('显示已结班班级');

    toggle.click();
    await flush();

    expect(apiMocks.listClazzesApi).toHaveBeenCalledTimes(2);
    expect(apiMocks.listClazzesApi).toHaveBeenLastCalledWith({
      campusId: '100',
      page: 1,
      size: 200,
      sort: ['closedDate,desc', 'id,desc'],
      status: 'CLOSED',
    });
    expect(
      mounted.host.querySelector('[data-testid="select-options"]')?.textContent,
    ).toContain('已结班 · 2026年07月');
    expect(toggle.textContent).toContain('隐藏已结班班级');

    // 隐藏后再展开复用缓存，不再发请求
    toggle.click();
    await nextTick();
    toggle.click();
    await flush();
    expect(apiMocks.listClazzesApi).toHaveBeenCalledTimes(2);
  });

  it('hides toggle button and never loads closed clazzes when allowClosed is false', async () => {
    apiMocks.listClazzesApi.mockResolvedValue({
      items: [makeClazz({ clazzId: '1', displayName: '小班·太阳班' })],
      page: 1,
      size: 200,
      total: '1',
      totalPages: 1,
    });

    const mounted = mountSelect({ allowClosed: false });
    await flush();

    expect(
      mounted.host.querySelector('[data-testid="toggle-closed-btn"]'),
    ).toBeNull();
    expect(apiMocks.listClazzesApi).toHaveBeenCalledTimes(1);
    expect(apiMocks.listClazzesApi).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ACTIVE' }),
    );
  });

  it('fetches fallback detail when modelValue references a closed clazz not in active list', async () => {
    const closedDetail = makeDetail({
      clazzId: '99',
      closedDate: '2026-07-01',
      displayName: '大班·历史班',
      status: 'CLOSED',
    });
    apiMocks.listClazzesApi.mockResolvedValue({
      items: [makeClazz({ clazzId: '1', displayName: '小班·太阳班' })],
      page: 1,
      size: 200,
      total: '1',
      totalPages: 1,
    });
    apiMocks.getClazzApi.mockResolvedValue(closedDetail);

    const mounted = mountSelect({ modelValue: '99' });
    await flush();

    expect(apiMocks.getClazzApi).toHaveBeenCalledWith('99');
    expect(
      mounted.host.querySelector('[data-testid="select-options"]')?.textContent,
    ).toContain('大班·历史班（已结班 · 2026-07-01）');
    expect(mounted.resolved).toContainEqual(closedDetail);
  });
});
