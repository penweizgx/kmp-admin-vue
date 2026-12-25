<script setup lang="ts">
import { $t } from '#/locales';

import BillingCharge from './components/BillingCharge.vue';
import BillingPage from './components/BillingPage.vue';

defineOptions({ name: 'BillingCharge' });
</script>

<template>
  <BillingPage
    v-slot="{ campus, scopeKey, onError }"
    page="BillingCharge"
    :title="$t('billing.charge')"
  >
    <BillingCharge :key="scopeKey" :campus="campus" @request-error="onError" />
  </BillingPage>
</template>
