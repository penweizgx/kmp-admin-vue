// @vitest-environment happy-dom
import { createApp, h, nextTick } from 'vue';

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('antdv-next', () => ({
  Select: { name: 'Select', props: ['options', 'value'], template: '<div />' },
  Tag: {
    name: 'Tag',
    props: ['color'],
    template: '<span :data-color="color"><slot /></span>',
  },
}));

import { normalizeGenderCode } from '#/composables/use-dict';
import { useDictStore } from '#/store/dict';

import DictTag from './DictTag.vue';
import DictText from './DictText.vue';

describe('dictionary components reactive rendering', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it('reactively switches rendered text across zh-CN, en-US, and ja-JP', async () => {
    const store = useDictStore();
    store.applySnapshot('1000001:zh-CN', {
      gender: [{ code: 'MALE', enabled: true, label: '男', sortOrder: 10 }],
    });

    const host = document.createElement('div');
    const app = createApp({
      render: () =>
        h(DictText, {
          dictCode: 'gender',
          value: normalizeGenderCode('男'),
        }),
    });
    app.use(pinia);
    app.mount(host);

    expect(host.textContent?.trim()).toBe('男');

    store.applySnapshot('1000001:en-US', {
      gender: [{ code: 'MALE', enabled: true, label: 'Male', sortOrder: 10 }],
    });
    await nextTick();
    expect(host.textContent?.trim()).toBe('Male');

    store.applySnapshot('1000001:ja-JP', {
      gender: [{ code: 'MALE', enabled: true, label: '男性', sortOrder: 10 }],
    });
    await nextTick();
    expect(host.textContent?.trim()).toBe('男性');

    app.unmount();
  });

  it('renders disabled dictionary item label in DictTag for historical records', () => {
    const store = useDictStore();
    store.applySnapshot('1000001:zh-CN', {
      admission_channel: [
        {
          code: 'OLD_CHANNEL',
          enabled: false,
          label: '旧推广渠道',
          sortOrder: 10,
          tagColor: 'default',
        },
      ],
    });

    const host = document.createElement('div');
    const app = createApp({
      render: () =>
        h(DictTag, {
          dictCode: 'admission_channel',
          value: 'OLD_CHANNEL',
        }),
    });
    app.use(pinia);
    app.mount(host);

    expect(host.textContent?.trim()).toBe('旧推广渠道');
    app.unmount();
  });

  it('normalizes legacy gender strings cleanly', () => {
    expect(normalizeGenderCode('男')).toBe('MALE');
    expect(normalizeGenderCode('m')).toBe('MALE');
    expect(normalizeGenderCode('女')).toBe('FEMALE');
    expect(normalizeGenderCode('F')).toBe('FEMALE');
    expect(normalizeGenderCode('UNKNOWN')).toBe('UNKNOWN');
    expect(normalizeGenderCode('')).toBeNull();
    expect(normalizeGenderCode(null)).toBeNull();
  });
});
