<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type {
  AccessLogDrilldownFilter,
  AccessLogIssueItem,
  AccessLogIssueMatch,
  AccessLogItem,
  AccessLogQueryParams,
  AccessLogScope,
  GitHubIssueFeatureConfig,
  LogIssueActionMode,
} from '#/api/access-log';

import { computed, onMounted, reactive, ref, watch } from 'vue';

import { useAccessStore } from '@vben/stores';

import {
  Alert,
  Button,
  DatePicker,
  Descriptions,
  DescriptionsItem,
  Drawer,
  Empty,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Radio,
  RadioGroup,
  Select,
  SelectOption,
  Space,
  Switch,
  Table,
  Tag,
  TextArea,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  ACCESS_LOG_PERMISSIONS,
  createIssueFromAccessLogApi,
  formatRegionText,
  getGitHubIssueConfigApi,
  getPlatformAccessLogDetailApi,
  getTenantAccessLogDetailApi,
  listPlatformAccessLogsApi,
  listTenantAccessLogsApi,
  matchAccessLogIssueApi,
  resolveTenantAccessLogViewMode,
} from '#/api/access-log';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

defineOptions({ name: 'AccessLogQueryView' });

const props = withDefaults(
  defineProps<{
    embedded?: boolean;
    mode: 'platform' | 'tenant';
    presetFilter?: AccessLogDrilldownFilter | null;
  }>(),
  {
    embedded: false,
    presetFilter: null,
  },
);

const RangePicker = DatePicker.RangePicker;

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

const missingCampusForCampusScope = computed(
  () =>
    !isPlatformMode.value &&
    tenantViewMode.value === 'campus' &&
    !campusStore.campusId,
);

const canCreateIssue = computed(
  () =>
    isPlatformMode.value &&
    (accessStore.platformAccessCodes.includes(
      ACCESS_LOG_PERMISSIONS.PLATFORM_ISSUE_CREATE,
    ) ||
      accessStore.accessCodes.includes(
        ACCESS_LOG_PERMISSIONS.PLATFORM_ISSUE_CREATE,
      )),
);

const issueConfig = ref<GitHubIssueFeatureConfig>({
  allowedRepos: [],
  defaultRepo: '',
  enabled: false,
});
const issueModalOpen = ref(false);
const issueMatchLoading = ref(false);
const issueSubmitting = ref(false);
const issueTargetLog = ref<AccessLogItem | null>(null);
const issueMatch = ref<AccessLogIssueMatch | null>(null);
const issueCreatedResult = ref<AccessLogIssueItem | null>(null);
const issueForm = reactive({
  actionMode: 'CREATE_NEW' as LogIssueActionMode,
  issueType: 'bug',
  note: '',
  priority: 'P1',
  repoFullName: '',
  title: '',
});

async function loadIssueConfig() {
  if (!isPlatformMode.value || !hasPermission.value) return;
  try {
    issueConfig.value = await getGitHubIssueConfigApi();
  } catch {
    // 忽略配置拉取异常
  }
}

async function openIssueModal(record: AccessLogItem) {
  issueTargetLog.value = record;
  issueCreatedResult.value = null;
  issueMatch.value = null;
  issueForm.actionMode = 'CREATE_NEW';
  issueForm.issueType = 'bug';
  issueForm.priority = record.httpStatus >= 500 ? 'P0' : 'P1';
  issueForm.note = '';
  issueForm.repoFullName = issueConfig.value.defaultRepo || '';
  issueForm.title = `[HTTP ${record.httpStatus}] ${record.httpMethod} ${record.routePattern || record.requestUri}`;
  issueModalOpen.value = true;
  issueMatchLoading.value = true;
  try {
    const matched = await matchAccessLogIssueApi(record.id);
    issueMatch.value = matched;
    issueForm.title = matched.suggestedTitle;
    if (matched.existingOpenIssue) {
      issueForm.actionMode = 'COMMENT_EXISTING';
    }
  } catch {
    // 查重失败时降级允许直接新建
  } finally {
    issueMatchLoading.value = false;
  }
}

async function handleSubmitLogIssue() {
  if (!issueTargetLog.value) return;
  issueSubmitting.value = true;
  try {
    const res = await createIssueFromAccessLogApi(issueTargetLog.value.id, {
      actionMode: issueForm.actionMode,
      issueType: issueForm.issueType,
      note: issueForm.note.trim() || undefined,
      priority: issueForm.priority || undefined,
      repoFullName: issueForm.repoFullName || issueConfig.value.defaultRepo,
      targetIssueRecordId: issueMatch.value?.existingOpenIssue?.id,
      title: issueForm.title.trim() || undefined,
    });
    issueCreatedResult.value = res;
    message.success(
      issueForm.actionMode === 'COMMENT_EXISTING'
        ? `已向 Issue #${res.issueNumber} 追加复现评论`
        : `已创建 GitHub Issue #${res.issueNumber}`,
    );
  } catch (error) {
    const apiResp = pickApiResponse(error);
    message.error(
      resolveErrorMessage(apiResp?.code, apiResp?.msg || '提交 GitHub Issue 失败'),
    );
  } finally {
    issueSubmitting.value = false;
  }
}

const pageTitle = computed(() =>
  isPlatformMode.value ? '平台访问日志' : '访问日志查询',
);

const pageSubtitle = computed(() => {
  if (isPlatformMode.value) {
    return '查看全平台用户与匿名/异常请求明细，支持按租户、校区、地域、接口、状态码及慢请求检索';
  }
  switch (tenantViewMode.value) {
    case 'campus': {
      return '当前为校区视图：仅展示当前所选校区内的访问日志明细';
    }
    case 'self': {
      return '当前为个人视图：仅展示本人产生的访问日志记录';
    }
    case 'tenant': {
      return '当前为总部视图：可查看本租户全部校区及租户级访问日志（支持按校区筛选）';
    }
    default: {
      return '查看当前授权范围内的访问日志明细';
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

const filters = reactive({
  accessScope: undefined as AccessLogScope | undefined,
  accountId: '',
  campusId: '',
  city: '',
  clientIp: '',
  errorCode: '',
  httpStatus: undefined as number | undefined,
  isSlow: false,
  onlySuspicious: false,
  province: '',
  routePattern: '',
  tenantId: '',
  timeRange: null as [dayjs.Dayjs, dayjs.Dayjs] | null,
});

const loading = ref(false);
const errorBanner = ref<null | string>(null);
const rows = ref<AccessLogItem[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);

const detailOpen = ref(false);
const detailLoading = ref(false);
const detailItem = ref<AccessLogItem | null>(null);

const columns = computed<TableColumnsType<AccessLogItem>>(() => {
  const base: TableColumnsType<AccessLogItem> = [
    {
      dataIndex: 'occurredAt',
      key: 'occurredAt',
      title: '访问时间',
      width: 180,
    },
    {
      dataIndex: 'clientIp',
      key: 'clientIp',
      title: '来源 IP / 区域',
      width: 210,
    },
    {
      dataIndex: 'httpMethod',
      key: 'endpoint',
      title: '请求接口',
      width: 260,
    },
    {
      dataIndex: 'httpStatus',
      key: 'httpStatus',
      title: '状态 / 耗时',
      width: 150,
    },
    {
      dataIndex: 'employeeName',
      key: 'actor',
      title: '访问用户',
      width: 160,
    },
  ];
  if (isPlatformMode.value) {
    base.push({
      dataIndex: 'resolvedTenantId',
      key: 'org',
      title: '租户 / 校区 / 层级',
      width: 190,
    });
  } else if (tenantViewMode.value === 'tenant') {
    base.push({
      dataIndex: 'campusId',
      key: 'org',
      title: '校区 / 层级',
      width: 150,
    });
  }
  base.push({
    fixed: 'right',
    key: 'action',
    title: '操作',
    width: 90,
  });
  return base;
});

function buildRequestParams(): AccessLogQueryParams {
  const params: AccessLogQueryParams = {
    accountId:
      isPlatformMode.value || tenantViewMode.value !== 'self'
        ? filters.accountId
        : undefined,
    campusId:
      isPlatformMode.value || tenantViewMode.value === 'tenant'
        ? filters.campusId
        : undefined,
    city: filters.city,
    clientIp: filters.clientIp,
    endTime: filters.timeRange?.[1]?.toISOString(),
    errorCode: filters.errorCode,
    httpStatus: filters.httpStatus,
    isSlow: filters.isSlow ? true : undefined,
    page: page.value,
    province: filters.province,
    routePattern: filters.routePattern,
    size: pageSize.value,
    startTime: filters.timeRange?.[0]?.toISOString(),
  };
  if (isPlatformMode.value) {
    params.tenantId = filters.tenantId;
    params.accessScope = filters.accessScope;
    params.onlySuspicious = filters.onlySuspicious ? true : undefined;
  }
  return params;
}

async function fetchList() {
  if (!hasPermission.value || missingCampusForCampusScope.value) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  errorBanner.value = null;
  try {
    const params = buildRequestParams();
    const res = isPlatformMode.value
      ? await listPlatformAccessLogsApi(params)
      : await listTenantAccessLogsApi(
          params,
          tenantViewMode.value === 'campus' ? campusStore.campusId : null,
        );
    rows.value = res.items;
    total.value = res.total;
  } catch (error) {
    const apiResp = pickApiResponse(error);
    errorBanner.value = resolveErrorMessage(
      apiResp?.code,
      apiResp?.msg || '加载访问日志失败，请稍后重试',
    );
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  page.value = 1;
  void fetchList();
}

function handleReset() {
  filters.tenantId = '';
  filters.campusId = '';
  filters.accountId = '';
  filters.clientIp = '';
  filters.province = '';
  filters.city = '';
  filters.routePattern = '';
  filters.httpStatus = undefined;
  filters.errorCode = '';
  filters.accessScope = undefined;
  filters.isSlow = false;
  filters.onlySuspicious = false;
  filters.timeRange = null;
  page.value = 1;
  void fetchList();
}

function handleTableChange(pagination: { current?: number; pageSize?: number }) {
  page.value = pagination.current ?? 1;
  pageSize.value = pagination.pageSize ?? 20;
  void fetchList();
}

async function openDetail(record: AccessLogItem) {
  detailItem.value = record;
  detailOpen.value = true;
  detailLoading.value = true;
  try {
    detailItem.value = isPlatformMode.value
      ? await getPlatformAccessLogDetailApi(record.id)
      : await getTenantAccessLogDetailApi(
          record.id,
          tenantViewMode.value === 'campus' ? campusStore.campusId : null,
        );
  } catch {
    // 若详情接口拉取失败，保留列表行快照展示
  } finally {
    detailLoading.value = false;
  }
}

function statusTone(status: number): 'danger' | 'neutral' | 'success' | 'warning' {
  if (status >= 500) return 'danger';
  if (status >= 400) return 'warning';
  if (status >= 200 && status < 300) return 'success';
  return 'neutral';
}

function formatTime(iso: string): string {
  return iso ? dayjs(iso).format('YYYY-MM-DD HH:mm:ss') : '-';
}

function formatScopeLabel(scope: AccessLogScope): string {
  switch (scope) {
    case 'ANONYMOUS': {
      return '匿名/未登录';
    }
    case 'CAMPUS': {
      return '校区级';
    }
    case 'PLATFORM': {
      return '平台级';
    }
    case 'TENANT': {
      return '租户级';
    }
  }
}

function applyPresetFilter(preset: AccessLogDrilldownFilter) {
  filters.tenantId = preset.tenantId ?? '';
  filters.campusId = preset.campusId ?? '';
  filters.accountId = '';
  filters.clientIp = preset.clientIp ?? '';
  filters.province = '';
  filters.city = '';
  filters.routePattern = preset.routePattern ?? '';
  filters.httpStatus = preset.httpStatus;
  filters.errorCode = '';
  filters.accessScope = undefined;
  filters.isSlow = Boolean(preset.isSlow);
  filters.onlySuspicious = Boolean(preset.onlySuspicious);
  filters.timeRange =
    preset.startTime && preset.endTime
      ? [dayjs(preset.startTime), dayjs(preset.endTime)]
      : null;
  page.value = 1;
  void fetchList();
}

watch(
  () => props.presetFilter?.token,
  () => {
    if (props.presetFilter) {
      applyPresetFilter(props.presetFilter);
    }
  },
);

watch(
  () => campusStore.campusId,
  () => {
    if (!isPlatformMode.value && tenantViewMode.value === 'campus') {
      page.value = 1;
      void fetchList();
    }
  },
);

onMounted(() => {
  void loadIssueConfig();
  if (props.presetFilter) {
    applyPresetFilter(props.presetFilter);
  } else {
    void fetchList();
  }
});
</script>

<template>
  <div :class="embedded ? '' : 'p-4'">
    <KmpPageHeader v-if="!embedded" :subtitle="pageSubtitle" :title="pageTitle">
      <template #extra>
        <Tag color="blue">{{ scopeBadgeText }}</Tag>
        <Button :loading="loading" @click="fetchList">刷新</Button>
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
      description="当前账号为校区级访问日志查看权限，请先在页面顶部切换目标校区后再查询。"
      show-icon
      type="info"
    />

    <template v-else>
      <Alert
        v-if="errorBanner"
        class="mb-4"
        closable
        :message="errorBanner"
        show-icon
        type="error"
        @close="errorBanner = null"
      />

      <!-- 筛选栏 -->
      <div class="mb-4 rounded-lg border border-border bg-card p-4">
        <div class="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-4">
          <Input
            v-model:value="filters.clientIp"
            allow-clear
            placeholder="客户端 IP"
            @press-enter="handleSearch"
          />
          <Input
            v-model:value="filters.routePattern"
            allow-clear
            placeholder="接口路径 / 路由关键字"
            @press-enter="handleSearch"
          />
          <Input
            v-model:value="filters.province"
            allow-clear
            placeholder="来访省份（如 江苏省）"
            @press-enter="handleSearch"
          />
          <Input
            v-model:value="filters.city"
            allow-clear
            placeholder="来访城市（如 南京市）"
            @press-enter="handleSearch"
          />

          <Input
            v-if="isPlatformMode"
            v-model:value="filters.tenantId"
            allow-clear
            placeholder="租户 ID"
            @press-enter="handleSearch"
          />
          <Input
            v-if="isPlatformMode || tenantViewMode === 'tenant'"
            v-model:value="filters.campusId"
            allow-clear
            placeholder="校区 ID"
            @press-enter="handleSearch"
          />
          <Input
            v-if="isPlatformMode || tenantViewMode !== 'self'"
            v-model:value="filters.accountId"
            allow-clear
            placeholder="账号 ID"
            @press-enter="handleSearch"
          />

          <InputNumber
            v-model:value="filters.httpStatus"
            class="w-full"
            :max="599"
            :min="100"
            placeholder="HTTP 状态码（如 403）"
          />
          <Input
            v-model:value="filters.errorCode"
            allow-clear
            placeholder="业务错误码（如 10005）"
            @press-enter="handleSearch"
          />

          <Select
            v-if="isPlatformMode"
            v-model:value="filters.accessScope"
            allow-clear
            placeholder="访问层级"
          >
            <SelectOption value="PLATFORM">平台级</SelectOption>
            <SelectOption value="TENANT">租户级</SelectOption>
            <SelectOption value="CAMPUS">校区级</SelectOption>
            <SelectOption value="ANONYMOUS">匿名/未登录</SelectOption>
          </Select>

          <RangePicker
            v-model:value="filters.timeRange"
            class="md:col-span-2"
            show-time
          />
        </div>

        <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Space wrap>
            <span class="text-sm text-muted-foreground">仅看慢请求</span>
            <Switch v-model:checked="filters.isSlow" size="small" />
            <template v-if="isPlatformMode">
              <span class="ml-2 text-sm text-muted-foreground">
                仅看疑似异常（401/403/404/越权）
              </span>
              <Switch v-model:checked="filters.onlySuspicious" size="small" />
            </template>
          </Space>
          <Space>
            <Button @click="handleReset">重置</Button>
            <Button :loading="loading" type="primary" @click="handleSearch">
              查询
            </Button>
          </Space>
        </div>
      </div>

      <!-- 明细表格 -->
      <div class="rounded-lg border border-border bg-card p-3">
        <Table
          :columns="columns"
          :data-source="rows"
          :loading="loading"
          :pagination="{
            current: page,
            pageSize,
            showSizeChanger: true,
            showTotal: (t: number) => `共 ${t} 条`,
            total,
          }"
          row-key="id"
          :scroll="{ x: 1120 }"
          size="small"
          @change="handleTableChange"
        >
          <template #emptyText>
            <Empty description="暂无符合条件的访问日志" />
          </template>

          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'occurredAt'">
              <div class="font-mono text-xs">
                {{ formatTime(record.occurredAt) }}
              </div>
              <div class="truncate text-xs text-muted-foreground">
                {{ record.requestId }}
              </div>
            </template>

            <template v-else-if="column.key === 'clientIp'">
              <div class="font-mono text-xs">{{ record.clientIp }}</div>
              <div class="text-xs text-muted-foreground">
                {{ formatRegionText(record) }}
              </div>
            </template>

            <template v-else-if="column.key === 'endpoint'">
              <div class="flex items-center gap-1.5">
                <Tag :color="record.httpMethod === 'POST' ? 'orange' : 'blue'">
                  {{ record.httpMethod }}
                </Tag>
                <span class="truncate font-mono text-xs" :title="record.requestUri">
                  {{ record.routePattern || record.requestUri }}
                </span>
              </div>
              <div
                v-if="record.routePattern && record.routePattern !== record.requestUri"
                class="truncate font-mono text-xs text-muted-foreground"
                :title="record.requestUri"
              >
                {{ record.requestUri }}
              </div>
            </template>

            <template v-else-if="column.key === 'httpStatus'">
              <Space :size="4" wrap>
                <KmpStatusPill
                  :label="String(record.httpStatus)"
                  :tone="statusTone(record.httpStatus)"
                />
                <Tag :color="record.isSlow ? 'red' : 'default'">
                  {{ record.durationMs }} ms
                </Tag>
              </Space>
              <div v-if="record.errorCode" class="mt-0.5 text-xs text-amber-600">
                code: {{ record.errorCode }}
              </div>
            </template>

            <template v-else-if="column.key === 'actor'">
              <div class="text-xs">
                {{ record.employeeName || (record.accountId ? `账号 #${record.accountId}` : '匿名访客') }}
              </div>
              <div class="text-xs text-muted-foreground">
                {{ record.clientType }}
              </div>
            </template>

            <template v-else-if="column.key === 'org'">
              <div class="text-xs">
                <Tag>{{ formatScopeLabel(record.accessScope) }}</Tag>
                <Tag v-if="record.platformAdmin" color="purple">平台管理员</Tag>
              </div>
              <div class="mt-0.5 font-mono text-xs text-muted-foreground">
                <span v-if="isPlatformMode && record.resolvedTenantId">
                  T:{{ record.resolvedTenantId }}
                </span>
                <span v-if="record.campusId" class="ml-1">
                  C:{{ record.campusId }}
                </span>
              </div>
            </template>

            <template v-else-if="column.key === 'action'">
              <Space :size="4">
                <Button size="small" type="link" @click="openDetail(record)">
                  详情
                </Button>
                <Button
                  v-if="canCreateIssue"
                  size="small"
                  type="link"
                  @click="openIssueModal(record)"
                >
                  转 Issue
                </Button>
              </Space>
            </template>
          </template>
        </Table>
      </div>
    </template>

    <!-- 日志详情抽屉（含脱敏截断后的请求参数） -->
    <Drawer
      v-model:open="detailOpen"
      :loading="detailLoading"
      title="访问日志详情"
      :width="660"
    >
      <template v-if="canCreateIssue && detailItem" #extra>
        <Button size="small" type="primary" @click="openIssueModal(detailItem)">
          转为 GitHub Issue
        </Button>
      </template>
      <template v-if="detailItem">
        <Descriptions bordered :column="2" size="small">
          <DescriptionsItem label="Request ID" :span="2">
            <span class="font-mono text-xs">{{ detailItem.requestId }}</span>
          </DescriptionsItem>
          <DescriptionsItem label="访问时间">
            {{ formatTime(detailItem.occurredAt) }}
          </DescriptionsItem>
          <DescriptionsItem label="耗时 / 慢请求">
            {{ detailItem.durationMs }} ms
            <Tag v-if="detailItem.isSlow" class="ml-1" color="red">慢请求</Tag>
          </DescriptionsItem>
          <DescriptionsItem label="真实 IP">
            <span class="font-mono">{{ detailItem.clientIp }}</span>
          </DescriptionsItem>
          <DescriptionsItem label="IP 区域">
            {{ formatRegionText(detailItem) }}
          </DescriptionsItem>
          <DescriptionsItem label="HTTP 状态">
            <KmpStatusPill
              :label="String(detailItem.httpStatus)"
              :tone="statusTone(detailItem.httpStatus)"
            />
          </DescriptionsItem>
          <DescriptionsItem label="业务错误码">
            {{ detailItem.errorCode || '-' }}
          </DescriptionsItem>
          <DescriptionsItem label="请求路径" :span="2">
            <span class="font-mono text-xs">
              {{ detailItem.httpMethod }} {{ detailItem.requestUri }}
            </span>
          </DescriptionsItem>
          <DescriptionsItem label="路由模板" :span="2">
            <span class="font-mono text-xs">
              {{ detailItem.routePattern || '-' }}
            </span>
          </DescriptionsItem>
          <DescriptionsItem label="访问层级">
            {{ formatScopeLabel(detailItem.accessScope) }}
          </DescriptionsItem>
          <DescriptionsItem label="终端类型">
            {{ detailItem.clientType }}
          </DescriptionsItem>
          <DescriptionsItem label="账号 / 员工">
            {{ detailItem.employeeName || '-' }}
            <span v-if="detailItem.accountId" class="ml-1 font-mono text-xs">
              (#{{ detailItem.accountId }})
            </span>
          </DescriptionsItem>
          <DescriptionsItem label="租户 / 校区">
            {{ detailItem.resolvedTenantId || '-' }} / {{ detailItem.campusId || '-' }}
          </DescriptionsItem>
          <DescriptionsItem
            v-if="isPlatformMode && detailItem.requestedTenantId"
            label="原始 X-Tenant-Id"
            :span="2"
          >
            <span class="font-mono text-xs">{{ detailItem.requestedTenantId }}</span>
          </DescriptionsItem>
          <DescriptionsItem
            v-if="isPlatformMode && detailItem.exceptionClass"
            label="异常类名"
            :span="2"
          >
            <span class="font-mono text-xs text-red-600">
              {{ detailItem.exceptionClass }}
            </span>
          </DescriptionsItem>
          <DescriptionsItem
            v-if="isPlatformMode && detailItem.exceptionMessage"
            label="异常消息"
            :span="2"
          >
            <span class="break-all font-mono text-xs text-red-600">
              {{ detailItem.exceptionMessage }}
            </span>
          </DescriptionsItem>
          <DescriptionsItem
            v-if="isPlatformMode && detailItem.exceptionStack"
            label="精简堆栈"
            :span="2"
          >
            <pre
              class="m-0 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 font-mono text-xs"
            >{{ detailItem.exceptionStack }}</pre>
          </DescriptionsItem>
          <DescriptionsItem label="请求 / 响应字节" :span="2">
            {{ detailItem.requestBytes }} B / {{ detailItem.responseBytes }} B
          </DescriptionsItem>
          <DescriptionsItem label="Query 参数（已脱敏）" :span="2">
            <pre
              class="m-0 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 font-mono text-xs"
            >{{ detailItem.queryParams || '无' }}</pre>
          </DescriptionsItem>
          <DescriptionsItem label="请求体（已脱敏截断）" :span="2">
            <pre
              class="m-0 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 font-mono text-xs"
            >{{ detailItem.requestBody || '无' }}</pre>
          </DescriptionsItem>
          <DescriptionsItem label="User-Agent" :span="2">
            <span class="break-all text-xs">{{ detailItem.userAgent || '-' }}</span>
          </DescriptionsItem>
          <DescriptionsItem label="Referer" :span="2">
            <span class="break-all text-xs">{{ detailItem.referer || '-' }}</span>
          </DescriptionsItem>
        </Descriptions>
      </template>
    </Drawer>

    <!-- 异常日志一键转 GitHub Issue 弹窗 -->
    <Modal
      v-model:open="issueModalOpen"
      :confirm-loading="issueSubmitting"
      :ok-button-props="{ disabled: !issueConfig.enabled || issueMatchLoading }"
      :ok-text="issueForm.actionMode === 'COMMENT_EXISTING' ? '追加复现评论' : '创建 GitHub Issue'"
      title="异常日志转为 GitHub Issue"
      :width="600"
      @ok="handleSubmitLogIssue"
    >
      <Alert
        v-if="!issueConfig.enabled"
        class="mb-3"
        description="后端尚未启用 GitHub App 对接（KMPC_GITHUB_ISSUE_ENABLED=false），请先在后端环境变量中配置 App ID、Installation ID 与私钥。"
        message="GitHub 对接未启用"
        show-icon
        type="warning"
      />

      <Alert
        v-if="issueCreatedResult"
        class="mb-3"
        message="提交成功"
        show-icon
        type="success"
      >
        <template #description>
          已同步至 GitHub：
          <a
            class="font-medium text-primary underline"
            :href="issueCreatedResult.issueUrl"
            rel="noopener noreferrer"
            target="_blank"
          >
            {{ issueCreatedResult.repoFullName }}#{{ issueCreatedResult.issueNumber }}
          </a>
        </template>
      </Alert>

      <Alert
        v-if="issueMatch?.existingOpenIssue"
        class="mb-3"
        message="检测到同指纹异常已有处理中的 Issue"
        show-icon
        type="info"
      >
        <template #description>
          已有 OPEN 单：
          <a
            class="font-medium text-primary underline"
            :href="issueMatch.existingOpenIssue.issueUrl"
            rel="noopener noreferrer"
            target="_blank"
          >
            {{ issueMatch.existingOpenIssue.repoFullName }}#{{ issueMatch.existingOpenIssue.issueNumber }}
            {{ issueMatch.existingOpenIssue.issueTitle }}
          </a>
          （已关联 {{ issueMatch.existingOpenIssue.occurrenceCount }} 次）。建议直接追加复现评论避免重复建单。
        </template>
      </Alert>

      <Form layout="vertical">
        <FormItem v-if="issueMatch?.existingOpenIssue" label="提交方式">
          <RadioGroup v-model:value="issueForm.actionMode">
            <Radio value="COMMENT_EXISTING">往已有 Issue 追加复现评论（推荐）</Radio>
            <Radio value="CREATE_NEW">忽略重复，新建独立 Issue</Radio>
          </RadioGroup>
        </FormItem>

        <template v-if="issueForm.actionMode === 'CREATE_NEW'">
          <FormItem label="目标仓库" required>
            <Select v-model:value="issueForm.repoFullName">
              <SelectOption
                v-for="repo in issueConfig.allowedRepos"
                :key="repo"
                :value="repo"
              >
                {{ repo }}
              </SelectOption>
            </Select>
          </FormItem>

          <div class="grid grid-cols-2 gap-3">
            <FormItem label="问题类型">
              <Select v-model:value="issueForm.issueType">
                <SelectOption value="bug">Bug 缺陷（bug）</SelectOption>
                <SelectOption value="enhancement">优化建议（enhancement）</SelectOption>
                <SelectOption value="question">排查咨询（question）</SelectOption>
              </Select>
            </FormItem>
            <FormItem label="优先级">
              <Select v-model:value="issueForm.priority" allow-clear>
                <SelectOption value="P0">P0（阻断/紧急）</SelectOption>
                <SelectOption value="P1">P1（高）</SelectOption>
                <SelectOption value="P2">P2（中/低）</SelectOption>
              </Select>
            </FormItem>
          </div>

          <FormItem label="Issue 标题" required>
            <Input v-model:value="issueForm.title" :maxlength="200" />
          </FormItem>
        </template>

        <FormItem label="补充说明（可选，将与脱敏请求上下文及精简堆栈一同提交）">
          <TextArea
            v-model:value="issueForm.note"
            placeholder="可补充复现背景、影响租户范围或排查线索"
            :rows="4"
          />
        </FormItem>
      </Form>
    </Modal>
  </div>
</template>
