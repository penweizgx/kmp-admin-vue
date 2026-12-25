<script setup lang="ts">
import type { AdmissionProfile } from '#/api/admissions';

import { DatePicker, FormItem, Input, InputNumber } from 'antdv-next';

import { $t } from '#/locales';

const { maxMonth } = defineProps<{ maxMonth: string }>();
const profile = defineModel<Partial<AdmissionProfile>>({ required: true });
</script>

<template>
  <FormItem :label="$t('admissions.phone')" required>
    <Input v-model:value="profile.phone" type="tel" :maxlength="32" />
    <slot name="matches"></slot>
  </FormItem>
  <FormItem :label="$t('admissions.registeredAge')" required>
    <div class="flex flex-wrap items-center gap-2">
      <InputNumber
        v-model:value="profile.ageYears"
        :aria-label="$t('admissions.years')"
        :min="0"
        :max="120"
        :precision="0"
      />
      {{ $t('admissions.years') }}
      <InputNumber
        v-model:value="profile.ageMonths"
        :aria-label="$t('admissions.months')"
        :min="0"
        :max="11"
        :precision="0"
      />
      {{ $t('admissions.monthsOptional') }}
    </div>
  </FormItem>
  <slot></slot>
  <details class="mb-4">
    <summary class="cursor-pointer">{{ $t('admissions.extra') }}</summary>
    <div class="mt-3">
      <FormItem :label="$t('admissions.nickname')">
        <Input v-model:value="profile.nickname" :maxlength="50" />
      </FormItem>
      <FormItem :label="$t('admissions.birthMonth')">
        <DatePicker
          v-model:value="profile.birthMonth"
          value-format="YYYY-MM"
          picker="month"
          :disabled-date="(date) => date.format('YYYY-MM') > maxMonth"
        />
      </FormItem>
      <FormItem :label="$t('admissions.relation')">
        <Input v-model:value="profile.relation" :maxlength="30" />
      </FormItem>
      <FormItem :label="$t('admissions.area')">
        <Input v-model:value="profile.area" :maxlength="100" />
      </FormItem>
    </div>
  </details>
</template>
