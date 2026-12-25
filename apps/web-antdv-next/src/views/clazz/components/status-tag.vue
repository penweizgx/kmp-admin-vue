<script lang="ts" setup>
import { computed } from 'vue';

import { Tag, Tooltip } from 'antdv-next';

import { $t } from '#/locales';
import { useOptionalDictStore } from '#/store/dict';

defineOptions({ name: 'ClazzStatusTag' });

const dictStore = useOptionalDictStore();

const props = defineProps<{
  /**
   * 是否越出年级域（`graduationWarning`）。
   *
   * 语义是"应结班"的**提示**，不是错误：不禁用、不隐藏、不自动结班。
   */
  graduationWarning?: boolean;
  /** `graduationWarningText`；缺失时用固定兜底文案。 */
  graduationWarningText?: null | string;
  /** 班级持久状态，只有 `ACTIVE` / `CLOSED` 两态。 */
  status?: null | string;
  /** 读侧派生的时间态：`PLANNED` / `ACTIVE` / `ENDED`。 */
  timeStatus?: null | string;
  /** 学年一致性软提示；**不得因此隐藏或禁用任何数据与操作**。 */
  yearWarning?: boolean;
  /** `yearWarningText`；缺失时用固定兜底文案（**前端不自己拼推定值**）。 */
  yearWarningText?: null | string;
}>();

interface TagMeta {
  color: string;
  text: string;
}

const STATUS_KEYS: Record<string, string> = {
  ACTIVE: 'page.clazz.status.ACTIVE',
  CLOSED: 'page.clazz.status.CLOSED',
};

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: 'processing',
  CLOSED: 'default',
};

const TIME_KEYS: Record<string, string> = {
  ACTIVE: 'page.clazz.status.TIME_ACTIVE',
  ENDED: 'page.clazz.status.TIME_ENDED',
  PLANNED: 'page.clazz.status.TIME_PLANNED',
};

const TIME_COLORS: Record<string, string> = {
  ACTIVE: 'processing',
  ENDED: 'default',
  PLANNED: 'default',
};

function resolve(
  dictCode: string,
  code: null | string | undefined,
  keys: Record<string, string>,
  colors: Record<string, string>,
): null | TagMeta {
  if (!code) return null;
  const dictItem = dictStore?.getItem(dictCode, code);
  if (dictItem) {
    return {
      color: dictItem.tagColor ?? colors[code] ?? 'default',
      text: dictItem.label,
    };
  }
  const key = keys[code];
  // 未知取值原样展示并标黄：宁可显眼，也不要静默吞掉新枚举
  return key
    ? { color: colors[code] ?? 'default', text: $t(key) }
    : { color: 'warning', text: code };
}

const statusMeta = computed(() =>
  resolve('clazz_status', props.status, STATUS_KEYS, STATUS_COLORS),
);
const timeStatusMeta = computed(() =>
  resolve('clazz_time_status', props.timeStatus, TIME_KEYS, TIME_COLORS),
);
const yearWarningText = computed(
  () =>
    props.yearWarningText?.trim() ||
    $t('page.clazz.status.YEAR_WARNING_FALLBACK'),
);
const graduationWarningText = computed(
  () =>
    props.graduationWarningText?.trim() ||
    $t('page.clazz.status.GRADUATION_WARNING_FALLBACK'),
);
</script>

<template>
  <span class="inline-flex flex-wrap items-center gap-1">
    <Tag v-if="statusMeta" :color="statusMeta.color">{{ statusMeta.text }}</Tag>
    <Tag v-if="timeStatusMeta" :color="timeStatusMeta.color">
      {{ timeStatusMeta.text }}
    </Tag>
    <Tooltip v-if="yearWarning" :title="yearWarningText">
      <Tag color="warning">{{ $t('page.clazz.status.YEAR_WARNING') }}</Tag>
    </Tooltip>
    <Tooltip v-if="graduationWarning" :title="graduationWarningText">
      <Tag color="warning">
        {{ $t('page.clazz.status.GRADUATION_WARNING') }}
      </Tag>
    </Tooltip>
  </span>
</template>
