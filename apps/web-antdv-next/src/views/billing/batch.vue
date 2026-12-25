<script setup lang="ts">
import { $t } from '#/locales';

import BillingBatch from './components/BillingBatch.vue';
import BillingPage from './components/BillingPage.vue';

defineOptions({ name: 'BillingBatch' });
</script>

<template>
  <BillingPage
    v-slot="{ campus, scopeKey, onError }"
    page="BillingBatch"
    :title="$t('billing.batch')"
  >
    <BillingBatch :key="scopeKey" :campus="campus" @request-error="onError" />
  </BillingPage>
</template>
