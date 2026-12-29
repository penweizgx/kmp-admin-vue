<script lang="ts" setup>
import type { AccessLogDrilldownFilter } from '#/api/access-log';

import { computed, ref } from 'vue';

import { useAccessStore } from '@vben/stores';

import { Alert, TabPane, Tabs, Tag } from 'antdv-next';

import {
  ACCESS_LOG_PERMISSIONS,
  canViewAccessLogOverview,
  resolveTenantAccessLogViewMode,
} from '#/api/access-log';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader } from '#/ui2/components';

import AccessLogAnalyticsPanel from './AccessLogAnalyticsPanel.vue';
import AccessLogQueryView from './AccessLogQueryView.vue';

defineOptions({ name: 'AccessLogWorkbenchView' });

const props = defineProps<{
  mode: 'platform' | 'tenant';
}>();

const accessStore = useAccessStore();
const campusStore = useCampusStore();

const isPlatformMode = computed(() => props.mode === 'platform');

const tenantViewMode = computed(() =>
  resolveTenantAccessLogViewMode(accessStore.accessCodes),
);

const hasPermission = computed(() => {
  if (isPlatformMode.value) {
    return (
      accessStore.platformAccessCodes.includes(
        ACCESS_LOG_PERMISSIONS.PLATFORM_READ,
      ) ||
      accessStore.accessCodes.includes(ACCESS_LOG_PERMISSIONS.PLATFORM_READ)
    );
  }
  return tenantViewMode.value !== 'none';
});

const showAnalyticsTab = computed(() =>
  canViewAccessLogOverview(
    props.mode,
    accessStore.accessCodes,
    accessStore.platformAccessCodes,
  ),
);

const missingCampusForCampusScope = computed(
  () =>
    !isPlatformMode.value &&
    tenantViewMode.value === 'campus' &&
    !campusStore.campusId,
);

const activeTab = ref<'analytics' | 'logs'>('analytics');
const drilldownFilter = ref<AccessLogDrilldownFilter | null>(null);

const pageTitle = computed(() =>
  isPlatformMode.value ? '平台访问日志与流量分析' : '访问日志与概览',
);

const pageSubtitle = computed(() => {
  if (isPlatformMode.value) {
    return '全局流量趋势、API 性能排行、疑似攻击聚合与全量访问日志明细排查';
  }
  switch (tenantViewMode.value) {
    case 'campus': {
      return '当前为校区视图：展示所选校区的访问概览与明细日志';
    }
    case 'self': {
      return '当前为个人视图：仅展示本人产生的访问日志记录';
    }
    case 'tenant': {
      return '当前为总部视图：展示本租户访问概览与全部校区日志明细';
    }
    default: {
      return '查看当前授权范围内的访问日志';
    }
  }
});

const scopeBadgeText = computed(() => {
  if (isPlatformMode.value) return '运营平台 · 全量视角';
  switch (tenantViewMode.value) {
    case 'campus': {
      return campusStore.campusId
        ? `校区视角 · 校区 ${campusStore.campusId}`
        : '校区视角 · 请先在顶部选择校区';
    }
    case 'self': {
      return '个人视角 · 仅本人';
    }
    case 'tenant': {
      return '总部视角 · 全租户';
    }
    default: {
      return '无查询权限';
    }
  }
});

function handleDrilldown(filter: AccessLogDrilldownFilter) {
  drilldownFilter.value = filter;
  activeTab.value = 'logs';
}
</script>

<template>
  <div class="p-4">
    <KmpPageHeader :subtitle="pageSubtitle" :title="pageTitle">
      <template #extra>
        <Tag color="blue">{{ scopeBadgeText }}</Tag>
      </template>
    </KmpPageHeader>

    <Alert
      v-if="!hasPermission"
      class="mb-4"
      message="无权查看访问日志"
      description="当前账号未授予访问日志查看权限，请联系管理员配置相应权限码。"
      show-icon
      type="warning"
    />

    <Alert
      v-else-if="missingCampusForCampusScope"
      class="mb-4"
      message="请先选择校区"
      description="当前账号为校区级访问日志查看权限，请先在页面顶部切换目标校区后再查看。"
      show-icon
      type="info"
    />

    <template v-else-if="showAnalyticsTab">
      <Tabs v-model:active-key="activeTab">
        <TabPane
          key="analytics"
          :tab="isPlatformMode ? '统计分析大盘' : '访问概览'"
        >
          <AccessLogAnalyticsPanel
            :mode="mode"
            :tenant-view-mode="tenantViewMode"
            @drilldown="handleDrilldown"
          />
        </TabPane>
        <TabPane key="logs" tab="明细查询">
          <AccessLogQueryView
            embedded
            :mode="mode"
            :preset-filter="drilldownFilter"
          />
        </TabPane>
      </Tabs>
    </template>

    <AccessLogQueryView v-else embedded :mode="mode" />
  </div>
</template>
