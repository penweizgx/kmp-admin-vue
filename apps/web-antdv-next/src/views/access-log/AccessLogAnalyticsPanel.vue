<script lang="ts" setup>
import type { EchartsUIType } from '@vben/plugins/echarts';
import type { TableColumnsType } from 'antdv-next';

import type {
  AccessLogDrilldownFilter,
  AccessLogOverview,
  AccessLogTimePreset,
  ApiMetricItem,
  ApiMetricSortBy,
  SecurityAlertsSummary,
  SuspiciousIpItem,
  TenantAccessLogViewMode,
} from '#/api/access-log';

import { computed, nextTick, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  RadioButton,
  RadioGroup,
  Space,
  Spin,
  Table,
  Tag,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  calculateErrorRate,
  formatBytes,
  formatClientTypeLabel,
  formatRegionText,
  getPlatformAccessLogOverviewApi,
  getPlatformApiMetricsApi,
  getPlatformSecurityAlertsApi,
  getTenantAccessLogOverviewApi,
  resolvePresetTimeRange,
} from '#/api/access-log';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useCampusStore } from '#/store/campus';
import { KmpStatusPill } from '#/ui2/components';

defineOptions({ name: 'AccessLogAnalyticsPanel' });

const props = defineProps<{
  mode: 'platform' | 'tenant';
  tenantViewMode: TenantAccessLogViewMode;
}>();

const emit = defineEmits<{
  drilldown: [filter: AccessLogDrilldownFilter];
}>();

const RangePicker = DatePicker.RangePicker;
const campusStore = useCampusStore();

const isPlatformMode = computed(() => props.mode === 'platform');

const activePreset = ref<AccessLogTimePreset | 'custom'>('24h');
const timeRange = ref<[dayjs.Dayjs, dayjs.Dayjs]>(buildDayjsPreset('24h'));
const tenantIdFilter = ref('');
const campusIdFilter = ref('');
const metricSortBy = ref<ApiMetricSortBy>('COUNT');

const loading = ref(false);
const metricsLoading = ref(false);
const errorBanner = ref<null | string>(null);

const overview = ref<AccessLogOverview | null>(null);
const apiMetrics = ref<ApiMetricItem[]>([]);
const securityAlerts = ref<SecurityAlertsSummary | null>(null);

const trendChartRef = ref<EchartsUIType>();
const clientChartRef = ref<EchartsUIType>();
const { renderEcharts: renderTrendChart } = useEcharts(trendChartRef);
const { renderEcharts: renderClientChart } = useEcharts(clientChartRef);

let drilldownSeq = 0;

function buildDayjsPreset(
  preset: AccessLogTimePreset,
): [dayjs.Dayjs, dayjs.Dayjs] {
  const [start, end] = resolvePresetTimeRange(preset);
  return [dayjs(start), dayjs(end)];
}

function selectPreset(preset: AccessLogTimePreset) {
  activePreset.value = preset;
  timeRange.value = buildDayjsPreset(preset);
  void fetchAll();
}

function handleRangeChange(
  value: (dayjs.Dayjs | string)[] | null,
) {
  if (value && value.length === 2 && value[0] && value[1]) {
    activePreset.value = 'custom';
    timeRange.value = [dayjs(value[0]), dayjs(value[1])];
    void fetchAll();
  }
}

const totalErrorRate = computed(() => {
  if (!overview.value) return 0;
  return calculateErrorRate(
    overview.value.error4xxCount,
    overview.value.error5xxCount,
    overview.value.totalRequests,
  );
});

const maxRegionCount = computed(() => {
  const list = overview.value?.topRegions ?? [];
  return Math.max(1, ...list.map((item) => item.count));
});

const apiMetricColumns: TableColumnsType<ApiMetricItem> = [
  { dataIndex: 'routePattern', key: 'route', title: '接口路由', width: 280 },
  {
    align: 'right',
    dataIndex: 'totalRequests',
    key: 'totalRequests',
    title: '请求数',
    width: 90,
  },
  {
    align: 'right',
    dataIndex: 'error4xxCount',
    key: 'errors',
    title: '4xx / 5xx（错误率）',
    width: 170,
  },
  {
    align: 'right',
    dataIndex: 'slowCount',
    key: 'slowCount',
    title: '慢请求',
    width: 90,
  },
  {
    align: 'right',
    dataIndex: 'avgDurationMs',
    key: 'duration',
    title: '平均 / 最大耗时',
    width: 160,
  },
  {
    align: 'right',
    dataIndex: 'avgResponseBytes',
    key: 'avgResponseBytes',
    title: '平均响应体',
    width: 110,
  },
];

const suspiciousIpColumns: TableColumnsType<SuspiciousIpItem> = [
  { dataIndex: 'clientIp', key: 'clientIp', title: '可疑 IP / 归属地', width: 220 },
  {
    align: 'right',
    dataIndex: 'totalRequests',
    key: 'totalRequests',
    title: '异常请求数',
    width: 100,
  },
  {
    align: 'right',
    dataIndex: 'status401Count',
    key: 'status401Count',
    title: '401',
    width: 72,
  },
  {
    align: 'right',
    dataIndex: 'status403Count',
    key: 'status403Count',
    title: '403',
    width: 72,
  },
  {
    align: 'right',
    dataIndex: 'status404Count',
    key: 'status404Count',
    title: '404',
    width: 72,
  },
  {
    align: 'right',
    dataIndex: 'status5xxCount',
    key: 'status5xxCount',
    title: '5xx',
    width: 72,
  },
  {
    align: 'right',
    dataIndex: 'distinctRequestedTenants',
    key: 'distinctRequestedTenants',
    title: '探测租户数',
    width: 100,
  },
];

function getTimeQuery() {
  return {
    endTime: timeRange.value?.[1]?.toISOString(),
    startTime: timeRange.value?.[0]?.toISOString(),
  };
}

function triggerDrilldown(partial: Omit<AccessLogDrilldownFilter, 'token'>) {
  drilldownSeq += 1;
  emit('drilldown', {
    ...getTimeQuery(),
    campusId:
      !isPlatformMode.value && props.tenantViewMode === 'tenant'
        ? campusIdFilter.value.trim() || undefined
        : undefined,
    tenantId: isPlatformMode.value
      ? tenantIdFilter.value.trim() || undefined
      : undefined,
    ...partial,
    token: drilldownSeq,
  });
}

async function renderCharts() {
  await nextTick();
  const data = overview.value;
  if (!data) return;

  const trend = data.hourlyTrend ?? [];
  if (trend.length > 0 && trendChartRef.value) {
    renderTrendChart({
      grid: { bottom: 28, containLabel: true, left: 16, right: 20, top: 36 },
      legend: {
        data: ['总请求', '错误请求', '慢请求', '平均耗时(ms)'],
        top: 4,
      },
      series: [
        {
          barMaxWidth: 20,
          data: trend.map((i) => i.totalRequests),
          itemStyle: { borderRadius: [3, 3, 0, 0], color: '#3b82f6' },
          name: '总请求',
          type: 'bar',
        },
        {
          data: trend.map((i) => i.errorRequests),
          itemStyle: { color: '#ef4444' },
          name: '错误请求',
          smooth: true,
          type: 'line',
        },
        {
          data: trend.map((i) => i.slowRequests),
          itemStyle: { color: '#f59e0b' },
          name: '慢请求',
          smooth: true,
          type: 'line',
        },
        {
          data: trend.map((i) => i.avgDurationMs),
          itemStyle: { color: '#10b981' },
          name: '平均耗时(ms)',
          smooth: true,
          type: 'line',
          yAxisIndex: 1,
        },
      ],
      tooltip: { trigger: 'axis' },
      xAxis: {
        axisLabel: {
          formatter: (val: string) =>
            val.length > 11 ? val.slice(5, 16) : val,
        },
        data: trend.map((i) => i.hourBucket),
        type: 'category',
      },
      yAxis: [
        { minInterval: 1, name: '请求数', type: 'value' },
        { name: '耗时(ms)', splitLine: { show: false }, type: 'value' },
      ],
    });
  }

  const clients = data.clientTypes ?? [];
  if (clients.length > 0 && clientChartRef.value) {
    renderClientChart({
      legend: { bottom: 0, type: 'scroll' },
      series: [
        {
          avoidLabelOverlap: true,
          center: ['50%', '44%'],
          data: clients.map((c) => ({
            name: formatClientTypeLabel(c.clientType),
            value: c.count,
          })),
          label: { show: false },
          name: '终端来源',
          radius: ['46%', '72%'],
          type: 'pie',
        },
      ],
      tooltip: {
        formatter: '{b}: {c} ({d}%)',
        trigger: 'item',
      },
    });
  }
}

async function fetchMetricsOnly() {
  if (!isPlatformMode.value) return;
  metricsLoading.value = true;
  try {
    apiMetrics.value = await getPlatformApiMetricsApi({
      ...getTimeQuery(),
      limit: 20,
      sortBy: metricSortBy.value,
      tenantId: tenantIdFilter.value,
    });
  } catch (error) {
    const apiResp = pickApiResponse(error);
    errorBanner.value = resolveErrorMessage(
      apiResp?.code,
      apiResp?.msg || '加载 API 性能排行失败',
    );
  } finally {
    metricsLoading.value = false;
  }
}

async function fetchAll() {
  if (
    !isPlatformMode.value &&
    props.tenantViewMode === 'campus' &&
    !campusStore.campusId
  ) {
    overview.value = null;
    return;
  }
  loading.value = true;
  errorBanner.value = null;
  const timeQuery = getTimeQuery();
  try {
    if (isPlatformMode.value) {
      const [ov, metrics, alerts] = await Promise.all([
        getPlatformAccessLogOverviewApi({
          ...timeQuery,
          tenantId: tenantIdFilter.value,
        }),
        getPlatformApiMetricsApi({
          ...timeQuery,
          limit: 20,
          sortBy: metricSortBy.value,
          tenantId: tenantIdFilter.value,
        }),
        getPlatformSecurityAlertsApi({
          ...timeQuery,
          limit: 15,
        }),
      ]);
      overview.value = ov;
      apiMetrics.value = metrics;
      securityAlerts.value = alerts;
    } else {
      overview.value = await getTenantAccessLogOverviewApi(
        {
          ...timeQuery,
          campusId:
            props.tenantViewMode === 'tenant' ? campusIdFilter.value : undefined,
        },
        props.tenantViewMode === 'campus' ? campusStore.campusId : null,
      );
    }
    await renderCharts();
  } catch (error) {
    const apiResp = pickApiResponse(error);
    errorBanner.value = resolveErrorMessage(
      apiResp?.code,
      apiResp?.msg || '加载访问日志统计概览失败，请稍后重试',
    );
  } finally {
    loading.value = false;
  }
}

function handleSortChange() {
  void fetchMetricsOnly();
}

watch(
  () => campusStore.campusId,
  () => {
    if (!isPlatformMode.value && props.tenantViewMode === 'campus') {
      void fetchAll();
    }
  },
);

onMounted(() => {
  void fetchAll();
});

defineExpose({
  refresh: fetchAll,
});
</script>

<template>
  <div>
    <Alert
      v-if="errorBanner"
      class="mb-4"
      closable
      :message="errorBanner"
      show-icon
      type="error"
      @close="errorBanner = null"
    />

    <!-- 顶部时间与范围筛选条 -->
    <div
      class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
    >
      <Space wrap>
        <RadioGroup
          :value="activePreset"
          button-style="solid"
          size="small"
          @update:value="(v) => v !== 'custom' && selectPreset(v as AccessLogTimePreset)"
        >
          <RadioButton value="1h">近 1 小时</RadioButton>
          <RadioButton value="today">今日</RadioButton>
          <RadioButton value="24h">近 24 小时</RadioButton>
          <RadioButton value="7d">近 7 天</RadioButton>
        </RadioGroup>

        <RangePicker
          :value="timeRange"
          size="small"
          show-time
          @change="handleRangeChange"
        />

        <Input
          v-if="isPlatformMode"
          v-model:value="tenantIdFilter"
          allow-clear
          class="w-40"
          placeholder="按租户 ID 筛选"
          size="small"
          @press-enter="fetchAll"
        />
        <Input
          v-else-if="tenantViewMode === 'tenant'"
          v-model:value="campusIdFilter"
          allow-clear
          class="w-40"
          placeholder="按校区 ID 筛选"
          size="small"
          @press-enter="fetchAll"
        />
      </Space>

      <Button :loading="loading" size="small" type="primary" @click="fetchAll">
        刷新统计
      </Button>
    </div>

    <Spin :spinning="loading">
      <!-- 核心 KPI 卡片 -->
      <div
        v-if="overview"
        class="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6"
      >
        <div class="rounded-lg border border-border bg-card p-3.5">
          <div class="text-xs text-muted-foreground">总请求数 (PV)</div>
          <div class="mt-1.5 font-mono text-2xl font-semibold">
            {{ overview.totalRequests.toLocaleString() }}
          </div>
          <div class="mt-1 text-xs text-muted-foreground">
            活跃账号 {{ overview.uniqueAccounts }} · 独立 IP
            {{ overview.uniqueIps }}
          </div>
        </div>

        <div
          v-if="isPlatformMode"
          class="rounded-lg border border-border bg-card p-3.5"
        >
          <div class="text-xs text-muted-foreground">活跃租户数</div>
          <div class="mt-1.5 font-mono text-2xl font-semibold">
            {{ overview.activeTenants.toLocaleString() }}
          </div>
          <div class="mt-1 text-xs text-muted-foreground">所选时段有访问租户</div>
        </div>

        <div
          class="cursor-pointer rounded-lg border border-border bg-card p-3.5 transition hover:border-amber-400"
          title="点击下钻查看异常明细"
          @click="
            triggerDrilldown(
              isPlatformMode ? { onlySuspicious: true } : { httpStatus: 400 },
            )
          "
        >
          <div class="text-xs text-muted-foreground">4xx 客户端错误</div>
          <div class="mt-1.5 font-mono text-2xl font-semibold text-amber-600">
            {{ overview.error4xxCount.toLocaleString() }}
          </div>
          <div class="mt-1 text-xs text-muted-foreground">
            总错误率 {{ totalErrorRate }}%
          </div>
        </div>

        <div
          class="cursor-pointer rounded-lg border border-border bg-card p-3.5 transition hover:border-red-400"
          title="点击下钻查看 500 服务端错误明细"
          @click="triggerDrilldown({ httpStatus: 500 })"
        >
          <div class="text-xs text-muted-foreground">5xx 服务端错误</div>
          <div class="mt-1.5 font-mono text-2xl font-semibold text-red-600">
            {{ overview.error5xxCount.toLocaleString() }}
          </div>
          <div class="mt-1 text-xs text-muted-foreground">点击查 500 明细 →</div>
        </div>

        <div
          class="cursor-pointer rounded-lg border border-border bg-card p-3.5 transition hover:border-orange-400"
          title="点击下钻查看慢请求明细"
          @click="triggerDrilldown({ isSlow: true })"
        >
          <div class="text-xs text-muted-foreground">慢请求数 (≥1000ms)</div>
          <div class="mt-1.5 font-mono text-2xl font-semibold text-orange-600">
            {{ overview.slowCount.toLocaleString() }}
          </div>
          <div class="mt-1 text-xs text-muted-foreground">点击查慢请求 →</div>
        </div>

        <div class="rounded-lg border border-border bg-card p-3.5">
          <div class="text-xs text-muted-foreground">平均 / 最大耗时</div>
          <div class="mt-1.5 font-mono text-2xl font-semibold">
            {{ overview.avgDurationMs }}
            <span class="text-sm font-normal text-muted-foreground">ms</span>
          </div>
          <div class="mt-1 text-xs text-muted-foreground">
            峰值 {{ overview.maxDurationMs }} ms
          </div>
        </div>
      </div>

      <!-- 趋势图 + 终端分布 + 地域 Top 10 -->
      <div class="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div class="rounded-lg border border-border bg-card p-4 lg:col-span-7">
          <div class="mb-2 flex items-center justify-between">
            <h3 class="m-0 text-sm font-semibold">小时访问量与耗时趋势</h3>
            <span class="text-xs text-muted-foreground">按小时分桶聚合</span>
          </div>
          <div
            v-if="overview && overview.hourlyTrend.length > 0"
            class="h-72 w-full overflow-hidden"
          >
            <EchartsUI ref="trendChartRef" height="288px" width="100%" />
          </div>
          <div v-else class="flex h-72 items-center justify-center">
            <Empty description="所选时段暂无趋势数据" />
          </div>
        </div>

        <div class="rounded-lg border border-border bg-card p-4 lg:col-span-5">
          <div class="mb-2 flex items-center justify-between">
            <h3 class="m-0 text-sm font-semibold">终端来源与来访地域 Top 10</h3>
            <span class="text-xs text-muted-foreground">ip2region 离线解析</span>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div class="mb-1 text-xs font-medium text-muted-foreground">
                终端分布
              </div>
              <div
                v-if="overview && overview.clientTypes.length > 0"
                class="h-60 w-full overflow-hidden"
              >
                <EchartsUI ref="clientChartRef" height="240px" width="100%" />
              </div>
              <div v-else class="flex h-60 items-center justify-center">
                <Empty description="暂无终端数据" />
              </div>
            </div>

            <div>
              <div class="mb-1 text-xs font-medium text-muted-foreground">
                来访地域 Top 10
              </div>
              <div
                v-if="overview && overview.topRegions.length > 0"
                class="max-h-60 space-y-2 overflow-y-auto pr-1"
              >
                <div
                  v-for="(reg, idx) in overview.topRegions"
                  :key="`${reg.province}-${reg.city}-${idx}`"
                  class="text-xs"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate">
                      {{ reg.province }}{{ reg.city && reg.city !== reg.province ? ` · ${reg.city}` : '' }}
                    </span>
                    <span class="font-mono text-muted-foreground">
                      {{ reg.count.toLocaleString() }}
                    </span>
                  </div>
                  <div class="mt-1 h-1.5 w-full overflow-hidden rounded bg-muted">
                    <div
                      class="h-full rounded bg-primary"
                      :style="{
                        width: `${Math.max(4, Math.round((reg.count / maxRegionCount) * 100))}%`,
                      }"
                    />
                  </div>
                </div>
              </div>
              <div v-else class="flex h-60 items-center justify-center">
                <Empty description="暂无地域数据" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 仅运营平台：API 性能排行 + 疑似攻击聚合 -->
      <template v-if="isPlatformMode">
        <div class="mb-4 rounded-lg border border-border bg-card p-4">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="m-0 text-sm font-semibold">API 性能与错误排行（Top 20）</h3>
              <span class="text-xs text-muted-foreground">
                点击接口路由可下钻查看对应明细日志
              </span>
            </div>
            <RadioGroup
              v-model:value="metricSortBy"
              button-style="solid"
              size="small"
              @change="handleSortChange"
            >
              <RadioButton value="COUNT">按调用量</RadioButton>
              <RadioButton value="AVG_DURATION">按平均耗时</RadioButton>
              <RadioButton value="SLOW_COUNT">按慢请求数</RadioButton>
              <RadioButton value="ERROR_RATE">按错误率</RadioButton>
            </RadioGroup>
          </div>

          <Table
            :columns="apiMetricColumns"
            :data-source="apiMetrics"
            :loading="metricsLoading"
            :pagination="false"
            :row-key="(r: ApiMetricItem) => `${r.httpMethod}:${r.routePattern}`"
            :scroll="{ x: 920 }"
            size="small"
          >
            <template #emptyText>
              <Empty description="所选时段暂无接口性能数据" />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'route'">
                <div class="flex items-center gap-1.5">
                  <Tag :color="record.httpMethod === 'POST' ? 'orange' : 'blue'">
                    {{ record.httpMethod }}
                  </Tag>
                  <Button
                    class="h-auto p-0 font-mono text-xs"
                    size="small"
                    type="link"
                    @click="triggerDrilldown({ routePattern: record.routePattern })"
                  >
                    {{ record.routePattern }}
                  </Button>
                </div>
              </template>
              <template v-else-if="column.key === 'errors'">
                <span class="font-mono text-xs">
                  {{ record.error4xxCount }} / {{ record.error5xxCount }}
                </span>
                <KmpStatusPill
                  class="ml-1.5"
                  :label="`${calculateErrorRate(record.error4xxCount, record.error5xxCount, record.totalRequests)}%`"
                  :tone="
                    record.error5xxCount > 0
                      ? 'danger'
                      : record.error4xxCount > 0
                        ? 'warning'
                        : 'success'
                  "
                />
              </template>
              <template v-else-if="column.key === 'slowCount'">
                <Tag :color="record.slowCount > 0 ? 'red' : 'default'">
                  {{ record.slowCount }}
                </Tag>
              </template>
              <template v-else-if="column.key === 'duration'">
                <span class="font-mono text-xs">
                  {{ record.avgDurationMs }} ms / {{ record.maxDurationMs }} ms
                </span>
              </template>
              <template v-else-if="column.key === 'avgResponseBytes'">
                <span class="font-mono text-xs">
                  {{ formatBytes(record.avgResponseBytes) }}
                </span>
              </template>
            </template>
          </Table>
        </div>

        <div class="rounded-lg border border-border bg-card p-4">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="m-0 text-sm font-semibold">安全与疑似攻击聚合</h3>
              <span class="text-xs text-muted-foreground">
                汇聚 401/403/404 探测、跨租户越权及海外访问；点击 IP 下钻排查轨迹
              </span>
            </div>
            <Button
              size="small"
              type="link"
              @click="triggerDrilldown({ onlySuspicious: true })"
            >
              查看全部疑似异常明细 →
            </Button>
          </div>

          <div
            v-if="securityAlerts"
            class="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            <div class="rounded border border-border bg-muted/40 p-2.5">
              <div class="text-xs text-muted-foreground">疑似异常总数</div>
              <div class="mt-0.5 font-mono text-lg font-semibold text-red-600">
                {{ securityAlerts.totalSuspiciousRequests.toLocaleString() }}
              </div>
            </div>
            <div class="rounded border border-border bg-muted/40 p-2.5">
              <div class="text-xs text-muted-foreground">401 未认证</div>
              <div class="mt-0.5 font-mono text-lg font-semibold">
                {{ securityAlerts.status401Count.toLocaleString() }}
              </div>
            </div>
            <div class="rounded border border-border bg-muted/40 p-2.5">
              <div class="text-xs text-muted-foreground">403 越权拒绝</div>
              <div class="mt-0.5 font-mono text-lg font-semibold text-amber-600">
                {{ securityAlerts.status403Count.toLocaleString() }}
              </div>
            </div>
            <div class="rounded border border-border bg-muted/40 p-2.5">
              <div class="text-xs text-muted-foreground">404 路径探测</div>
              <div class="mt-0.5 font-mono text-lg font-semibold">
                {{ securityAlerts.status404Count.toLocaleString() }}
              </div>
            </div>
            <div class="rounded border border-border bg-muted/40 p-2.5">
              <div class="text-xs text-muted-foreground">跨租户越权探测</div>
              <div class="mt-0.5 font-mono text-lg font-semibold text-red-600">
                {{ securityAlerts.crossTenantProbeCount.toLocaleString() }}
              </div>
            </div>
            <div class="rounded border border-border bg-muted/40 p-2.5">
              <div class="text-xs text-muted-foreground">海外流量请求</div>
              <div class="mt-0.5 font-mono text-lg font-semibold">
                {{ securityAlerts.overseasRequestCount.toLocaleString() }}
              </div>
            </div>
          </div>

          <Table
            :columns="suspiciousIpColumns"
            :data-source="securityAlerts?.topSuspiciousIps ?? []"
            :pagination="false"
            row-key="clientIp"
            :scroll="{ x: 760 }"
            size="small"
          >
            <template #emptyText>
              <Empty description="所选时段暂无可疑 IP 聚集" />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'clientIp'">
                <Button
                  class="h-auto p-0 font-mono text-xs"
                  size="small"
                  type="link"
                  @click="
                    triggerDrilldown({
                      clientIp: record.clientIp,
                      onlySuspicious: true,
                    })
                  "
                >
                  {{ record.clientIp }}
                </Button>
                <div class="text-xs text-muted-foreground">
                  {{
                    formatRegionText({
                      city: record.city,
                      country: record.country,
                      isp: null,
                      province: record.province,
                    })
                  }}
                </div>
              </template>
              <template v-else-if="column.key === 'distinctRequestedTenants'">
                <Tag
                  :color="record.distinctRequestedTenants > 1 ? 'red' : 'default'"
                >
                  {{ record.distinctRequestedTenants }}
                </Tag>
              </template>
            </template>
          </Table>
        </div>
      </template>
    </Spin>
  </div>
</template>
