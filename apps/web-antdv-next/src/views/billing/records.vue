<script setup lang="ts">
import { $t } from '#/locales';

import BillingPage from './components/BillingPage.vue';
import BillingRecords from './components/BillingRecords.vue';

defineOptions({ name: 'BillingRecords' });
</script>

<template>
  <BillingPage v-slot="{ campus, scopeKey, onError }" page="BillingRecords" :title="$t('billing.records')">
    <BillingRecords :key="scopeKey" :campus="campus" @request-error="onError" />
  </BillingPage>
</template>
