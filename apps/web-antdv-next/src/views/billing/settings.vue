<script setup lang="ts">
import { $t } from '#/locales';

import BillingPage from './components/BillingPage.vue';
import BillingSettings from './components/BillingSettings.vue';

defineOptions({ name: 'BillingSettings' });
</script>

<template>
  <BillingPage
    v-slot="{ campus, scopeKey, onError }"
    page="BillingSettings"
    :title="$t('billing.settings')"
  >
    <BillingSettings
      :key="scopeKey"
      :campus="campus"
      @request-error="onError"
    />
  </BillingPage>
</template>
