<script setup lang="ts">
import { $t } from '#/locales';

import BillingDeposits from './components/BillingDeposits.vue';
import BillingPage from './components/BillingPage.vue';

defineOptions({ name: 'BillingDeposits' });
</script>

<template>
  <BillingPage v-slot="{ campus, scopeKey, onError }" page="BillingDeposits" :title="$t('billing.deposits')">
    <BillingDeposits :key="scopeKey" :campus="campus" @request-error="onError" />
  </BillingPage>
</template>
