<script setup lang="ts">
import { $t } from '#/locales';

import BillingPage from './components/BillingPage.vue';
import BillingStudents from './components/BillingStudents.vue';

defineOptions({ name: 'BillingStudents' });
</script>

<template>
  <BillingPage
    v-slot="{ campus, scopeKey, onError }"
    page="BillingStudents"
    :title="$t('billing.students')"
  >
    <BillingStudents
      :key="scopeKey"
      :campus="campus"
      @request-error="onError"
    />
  </BillingPage>
</template>
