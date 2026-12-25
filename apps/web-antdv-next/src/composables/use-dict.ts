import { computed } from 'vue';

import { useDictStore } from '#/store/dict';

/**
 * 兼容历史学生自由文本性别（如 "男"/"M" -> "MALE"，"女"/"F" -> "FEMALE"），
 * 统一映射为标准字典码，未知值原样保留以便字典回退显示。
 */
export function normalizeGenderCode(raw?: null | string): null | string {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (upper === 'MALE' || upper === 'M' || trimmed === '男') return 'MALE';
  if (upper === 'FEMALE' || upper === 'F' || trimmed === '女') return 'FEMALE';
  if (upper === 'UNKNOWN' || trimmed === '未知') return 'UNKNOWN';
  return trimmed;
}

/**
 * 业务页面消费数据字典的统一 Composable。
 * 所有返回均为响应式，切换语言或租户时表格与下拉组件自动更新。
 */
export function useDict(dictCode: string) {
  const store = useDictStore();

  const items = computed(() => store.getItems(dictCode));
  const enabledOptions = computed(() => store.getEnabledOptions(dictCode));

  function getLabel(code?: null | string, fallback?: string): string {
    return store.getLabel(dictCode, code, fallback);
  }

  function getTagColor(code?: null | string): string | undefined {
    return store.getTagColor(dictCode, code);
  }

  function getItem(code?: null | string) {
    return store.getItem(dictCode, code);
  }

  function getOptionsForValue(
    currentValue?: null | string | string[],
    excludeCodes?: string[],
  ) {
    return store.getOptionsForValue(dictCode, currentValue, excludeCodes);
  }

  return {
    enabledOptions,
    getItem,
    getLabel,
    getOptionsForValue,
    getTagColor,
    items,
  };
}
