<script lang="ts" setup>
import type { CampusConfigDraftValue } from '../page-logic';

import type { CampusConfigKeyDescriptor } from '#/api/campus';

import { computed } from 'vue';

import { Button, Input, InputNumber, Select, Switch } from 'antdv-next';

import { $t } from '#/locales';

defineOptions({ name: 'CampusDynamicConfigField' });

const props = withDefaults(
  defineProps<{
    descriptor: CampusConfigKeyDescriptor;
    disabled?: boolean;
    error?: string;
    modelValue: CampusConfigDraftValue;
  }>(),
  {
    disabled: false,
    error: undefined,
  },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: CampusConfigDraftValue): void;
}>();

const stringValue = computed(() =>
  typeof props.modelValue === 'string' ? props.modelValue : undefined,
);
const numberValue = computed(() =>
  typeof props.modelValue === 'number' ? props.modelValue : undefined,
);
const booleanValue = computed(() => props.modelValue === true);
const invalid = computed(() => Boolean(props.error));
const canClear = computed(
  () =>
    !props.descriptor.required &&
    props.modelValue !== undefined &&
    props.modelValue !== null,
);
const booleanUnset = computed(
  () =>
    props.descriptor.type === 'BOOL' &&
    !props.descriptor.required &&
    (props.modelValue === undefined || props.modelValue === null),
);

function clearValue() {
  emit('update:modelValue', null);
}

function setBoolean(value: boolean) {
  emit('update:modelValue', value);
}
</script>

<template>
  <div class="flex flex-col gap-1">
    <div class="flex items-center gap-1 text-sm">
      <span>{{ descriptor.label }}</span>
      <span v-if="descriptor.required" class="text-error">*</span>
      <span
        v-if="
          !descriptor.required &&
          (modelValue === undefined || modelValue === null)
        "
        class="text-xs text-gray-400"
      >
        {{ $t('page.campus.config.unset') }}
      </span>
    </div>

    <Input
      v-if="descriptor.type === 'TEXT'"
      :disabled="disabled"
      :maxlength="descriptor.maxLength"
      :status="invalid ? 'error' : undefined"
      :value="stringValue"
      allow-clear
      @update:value="(value: string) => emit('update:modelValue', value)"
    />

    <InputNumber
      v-else-if="descriptor.type === 'INT'"
      :disabled="disabled"
      :max="descriptor.max"
      :min="descriptor.min"
      :status="invalid ? 'error' : undefined"
      :value="numberValue"
      class="w-full"
      @update:value="
        (value: null | number | undefined) =>
          emit('update:modelValue', value ?? null)
      "
    />

    <Switch
      v-else-if="descriptor.type === 'BOOL'"
      :checked="booleanValue"
      :disabled="disabled"
      @change="setBoolean"
    />

    <Select
      v-else
      :allow-clear="!descriptor.required"
      :disabled="disabled"
      :options="descriptor.options ?? []"
      :status="invalid ? 'error' : undefined"
      :value="stringValue"
      class="w-full"
      @update:value="
        (value: unknown) =>
          emit('update:modelValue', typeof value === 'string' ? value : null)
      "
    />

    <div class="flex items-center gap-2">
      <Button
        v-if="canClear"
        danger
        size="small"
        type="link"
        @click="clearValue"
      >
        {{ $t('page.campus.config.clear') }}
      </Button>
      <Button
        v-if="booleanUnset"
        size="small"
        type="link"
        @click="setBoolean(false)"
      >
        {{ $t('page.campus.config.setFalse') }}
      </Button>
    </div>

    <div v-if="error" class="text-xs text-error">{{ error }}</div>
  </div>
</template>
