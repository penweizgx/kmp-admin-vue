// @vitest-environment happy-dom
import { updatePreferences } from '@vben/preferences';
import { useAccessStore } from '@vben/stores';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchDictionarySnapshotApi } from '#/api/dictionary';

import { useDictStore } from './dict';

vi.mock('#/api/dictionary', () => ({
  fetchDictionarySnapshotApi: vi.fn(),
}));

const mockedFetch = vi.mocked(fetchDictionarySnapshotApi);

describe('useDictStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedFetch.mockReset();
    updatePreferences({ app: { locale: 'zh-CN' } });
    const accessStore = useAccessStore();
    accessStore.setAccessToken('test-token');
    accessStore.setCurrentTenantId('1000001');
  });

  it('caches snapshot in memory and deduplicates concurrent requests', async () => {
    mockedFetch.mockResolvedValue({
      dictionaries: {
        gender: [
          {
            code: 'MALE',
            enabled: true,
            label: '男',
            sortOrder: 10,
            tagColor: null,
          },
          {
            code: 'FEMALE',
            enabled: true,
            label: '女',
            sortOrder: 20,
            tagColor: null,
          },
        ],
      },
      locale: 'zh-CN',
      supportedLocales: ['zh-CN', 'en-US', 'ja-JP'],
      tenantId: '1000001',
    });

    const store = useDictStore();
    await Promise.all([store.ensureLoaded(), store.ensureLoaded()]);
    await store.ensureLoaded();

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(store.getLabel('gender', 'MALE')).toBe('男');
    expect(store.getLabel('gender', 'UNKNOWN_CODE')).toBe('UNKNOWN_CODE');
  });

  it('reloads snapshot when locale or tenant changes', async () => {
    mockedFetch
      .mockResolvedValueOnce({
        dictionaries: {
          gender: [
            { code: 'MALE', enabled: true, label: '男', sortOrder: 10 },
          ],
        },
        locale: 'zh-CN',
        supportedLocales: ['zh-CN', 'en-US', 'ja-JP'],
        tenantId: '1000001',
      })
      .mockResolvedValueOnce({
        dictionaries: {
          gender: [
            { code: 'MALE', enabled: true, label: 'Male', sortOrder: 10 },
          ],
        },
        locale: 'en-US',
        supportedLocales: ['zh-CN', 'en-US', 'ja-JP'],
        tenantId: '1000001',
      });

    const store = useDictStore();
    await store.ensureLoaded();
    expect(store.getLabel('gender', 'MALE')).toBe('男');

    updatePreferences({ app: { locale: 'en-US' } });
    await store.ensureLoaded();
    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(store.getLabel('gender', 'MALE')).toBe('Male');
  });

  it('keeps disabled items for display while marking legacy value disabled in select options', () => {
    const store = useDictStore();
    store.applySnapshot('1000001:zh-CN', {
      admission_channel: [
        {
          code: 'WECHAT',
          enabled: true,
          label: '微信推广',
          sortOrder: 10,
          tagColor: 'processing',
        },
        {
          code: 'OLD_PAPER',
          enabled: false,
          label: '旧传单',
          sortOrder: 20,
          tagColor: 'default',
        },
      ],
    });

    // 展示层仍正常翻译已停用项
    expect(store.getLabel('admission_channel', 'OLD_PAPER')).toBe('旧传单');

    // 新建下拉框不包含已停用项
    expect(store.getEnabledOptions('admission_channel')).toEqual([
      { label: '微信推广', tagColor: 'processing', value: 'WECHAT' },
    ]);

    // 编辑历史数据时，若原值命中已停用项，保留显示并置为 disabled
    expect(store.getOptionsForValue('admission_channel', 'OLD_PAPER')).toEqual([
      { label: '微信推广', tagColor: 'processing', value: 'WECHAT' },
      {
        disabled: true,
        label: '旧传单',
        tagColor: 'default',
        value: 'OLD_PAPER',
      },
    ]);
  });
});
