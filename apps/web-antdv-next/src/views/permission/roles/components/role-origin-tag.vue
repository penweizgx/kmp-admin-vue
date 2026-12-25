<script lang="ts" setup>
import { computed } from 'vue';

import { Tag, Tooltip } from 'antdv-next';

import {
  resolveRoleOriginDescription,
  resolveRoleOriginLabel,
  resolveRoleOriginTagColor,
} from '#/api/role-utils';

/**
 * 来源状态标签
 *
 * 引用态 / 定制态 / 自建态是角色模板模型的核心概念，列表与详情必须用**同一个**
 * 组件渲染（同一个概念在两处显示成不同颜色或不同措辞，用户会以为是两件事）。
 * 判定逻辑全在 `#/api/role-utils` 里（可测）。
 */
const props = withDefaults(
  defineProps<{
    /** `resourceOrigin` 原值；取不到或后端新增取值时显示兜底标签，不显示空白。 */
    origin?: null | string;
    /** 是否用 Tooltip 给出该状态的解释（详情面板里已有完整告警时可关掉）。 */
    showHint?: boolean;
  }>(),
  { origin: null, showHint: true },
);

const label = computed(() => resolveRoleOriginLabel(props.origin));
const color = computed(() => resolveRoleOriginTagColor(props.origin));
const hint = computed(() => resolveRoleOriginDescription(props.origin));
</script>

<template>
  <Tooltip v-if="showHint" :title="hint">
    <Tag :color="color">{{ label }}</Tag>
  </Tooltip>
  <Tag v-else :color="color">{{ label }}</Tag>
</template>
