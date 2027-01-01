<script setup lang="ts">
import { ClazzSelect } from '#/components/clazz';
import { $t } from '#/locales';

defineProps<{ excludeClazzId?: string }>();
const model = defineModel<null | string>({ default: null });
</script>

<template>
  <ClazzSelect
    :allow-closed="false"
    :allow-clear="false"
    :exclude-clazz-id="excludeClazzId"
    :model-value="model"
    :placeholder="$t('page.enrollment.membership.clazzSearchHint')"
    :show-campus="true"
    @update:model-value="model = $event ?? null"
  />
</template>
