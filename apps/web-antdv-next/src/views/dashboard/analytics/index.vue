<script lang="ts" setup>
import { Page } from '@vben/common-ui';

import { Card, Empty } from 'antdv-next';

import { $t } from '#/locales';
</script>

<template>
  <Page :title="$t('page.dashboard.analytics')">
    <Card>
      <Empty
        :classes="{ description: 'text-muted-foreground' }"
        :description="$t('page.dashboard.noAnalytics')"
      />
    </Card>
  </Page>
</template>
