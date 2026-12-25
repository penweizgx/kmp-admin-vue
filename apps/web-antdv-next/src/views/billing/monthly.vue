<script setup lang="ts">
import { $t } from '#/locales';

import BillingMonthly from './components/BillingMonthly.vue';
import BillingPage from './components/BillingPage.vue';

defineOptions({ name: 'BillingMonthly' });
</script>

<template>
  <BillingPage v-slot="{ campus, scopeKey, onError }" page="BillingMonthly" :title="$t('billing.monthly')">
    <BillingMonthly :key="scopeKey" :campus="campus" @request-error="onError" />
  </BillingPage>
</template>
