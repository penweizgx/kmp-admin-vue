import type { ResolvedDictItem } from '#/api/dictionary';

import { ref } from 'vue';

import { preferences } from '@vben/preferences';
import { useAccessStore } from '@vben/stores';

import { defineStore, getActivePinia } from 'pinia';

import { fetchDictionarySnapshotApi } from '#/api/dictionary';

export interface DictSelectOption {
  disabled?: boolean;
  label: string;
  tagColor?: null | string;
  value: string;
}

/**
 * 纯内存数据字典 Store（不持久化到 localStorage）：
 * - 单页会话内全量内存缓存，表格与下拉组件零重复请求；
 * - 页面整体刷新（F5）自然清空并重新拉取；
 * - 切租户、切语言时按 `${tenantId}:${locale}` 自动重载；
 * - 字典管理页保存成功后主动调用 `reload()` 立即生效。
 */
export const useDictStore = defineStore('app-dict', () => {
  const loadedKey = ref<null | string>(null);
  const loading = ref(false);
  const supportedLocales = ref<string[]>(['zh-CN', 'en-US', 'ja-JP']);
  const dictionaries = ref<Record<string, ResolvedDictItem[]>>({});
  const itemMap = ref<Record<string, Record<string, ResolvedDictItem>>>({});

  let inflightKey: null | string = null;
  let inflightPromise: null | Promise<void> = null;

  function currentContextKey(): string {
    const accessStore = useAccessStore();
    const tenantPart = accessStore.currentTenantId ?? 'platform';
    const localePart = preferences.app.locale || 'zh-CN';
    return `${tenantPart}:${localePart}`;
  }

  function applySnapshot(
    key: string,
    dictMap: Record<string, ResolvedDictItem[]>,
    locales?: string[],
  ) {
    const index: Record<string, Record<string, ResolvedDictItem>> = {};
    for (const [dictCode, items] of Object.entries(dictMap)) {
      const byCode: Record<string, ResolvedDictItem> = {};
      for (const item of items) {
        byCode[item.code] = item;
      }
      index[dictCode] = byCode;
    }
    dictionaries.value = dictMap;
    itemMap.value = index;
    if (locales && locales.length > 0) {
      supportedLocales.value = locales;
    }
    loadedKey.value = key;
  }

  async function ensureLoaded(force = false): Promise<void> {
    const accessStore = useAccessStore();
    if (!accessStore.accessToken) {
      return;
    }
    const targetKey = currentContextKey();
    if (!force && loadedKey.value === targetKey) {
      return;
    }
    if (!force && inflightPromise && inflightKey === targetKey) {
      return inflightPromise;
    }

    inflightKey = targetKey;
    loading.value = true;
    const task = (async () => {
      try {
        const snapshot = await fetchDictionarySnapshotApi();
        // 若请求期间用户已再次切换租户/语言，丢弃过期响应
        if (currentContextKey() === targetKey) {
          applySnapshot(
            targetKey,
            snapshot.dictionaries ?? {},
            snapshot.supportedLocales,
          );
        }
      } catch (error) {
        console.warn('[dict] failed to load dictionary snapshot:', error);
      } finally {
        if (inflightKey === targetKey) {
          inflightKey = null;
          inflightPromise = null;
          loading.value = false;
        }
      }
    })();

    inflightPromise = task;
    return task;
  }

  async function reload(): Promise<void> {
    return ensureLoaded(true);
  }

  function reset() {
    loadedKey.value = null;
    loading.value = false;
    dictionaries.value = {};
    itemMap.value = {};
    inflightKey = null;
    inflightPromise = null;
  }

  function getItems(dictCode: string): ResolvedDictItem[] {
    return dictionaries.value[dictCode] ?? [];
  }

  function getItem(
    dictCode: string,
    code?: null | string,
  ): ResolvedDictItem | undefined {
    if (!code) return undefined;
    return itemMap.value[dictCode]?.[code];
  }

  function getLabel(
    dictCode: string,
    code?: null | string,
    fallback?: string,
  ): string {
    if (!code) return fallback ?? '';
    return itemMap.value[dictCode]?.[code]?.label ?? fallback ?? code;
  }

  function getTagColor(
    dictCode: string,
    code?: null | string,
  ): string | undefined {
    if (!code) return undefined;
    return itemMap.value[dictCode]?.[code]?.tagColor ?? undefined;
  }

  function getEnabledOptions(
    dictCode: string,
    excludeCodes?: string[],
  ): DictSelectOption[] {
    const excluded = excludeCodes?.length ? new Set(excludeCodes) : null;
    return getItems(dictCode)
      .filter((item) => item.enabled && (!excluded || !excluded.has(item.code)))
      .map((item) => ({
        label: item.label,
        tagColor: item.tagColor,
        value: item.code,
      }));
  }

  /**
   * 为表单下拉框生成选项：
   * - 默认只包含启用项；
   * - 若编辑历史记录时当前值命中了已停用项，则自动保留该项并置为 disabled，防止回显裸码或丢失原值。
   */
  function getOptionsForValue(
    dictCode: string,
    currentValue?: null | string | string[],
    excludeCodes?: string[],
  ): DictSelectOption[] {
    const base = getEnabledOptions(dictCode, excludeCodes);
    if (!currentValue) return base;

    const selectedCodes = Array.isArray(currentValue)
      ? currentValue
      : [currentValue];
    const present = new Set(base.map((o) => o.value));
    const extras: DictSelectOption[] = [];

    for (const code of selectedCodes) {
      if (!code || present.has(code)) continue;
      const item = getItem(dictCode, code);
      if (item && !item.enabled) {
        extras.push({
          disabled: true,
          label: item.label,
          tagColor: item.tagColor,
          value: item.code,
        });
        present.add(code);
      }
    }

    return extras.length > 0 ? [...base, ...extras] : base;
  }

  return {
    $reset: reset,
    applySnapshot,
    dictionaries,
    ensureLoaded,
    getEnabledOptions,
    getItem,
    getItems,
    getLabel,
    getOptionsForValue,
    getTagColor,
    itemMap,
    loadedKey,
    loading,
    reload,
    reset,
    supportedLocales,
  };
});

/** 在可能未挂载 Pinia 的隔离组件单测中安全获取 dictStore。 */
export function useOptionalDictStore() {
  return getActivePinia() ? useDictStore() : null;
}
