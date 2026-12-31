<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type {
  AccessLogIssueItem,
  GitHubIssueFeatureConfig,
  IssueSourceType,
  IssueState,
} from '#/api/access-log';

import { computed, onMounted, reactive, ref } from 'vue';

import { useAccessStore } from '@vben/stores';

import {
  Alert,
  Button,
  Drawer,
  Empty,
  Form,
  FormItem,
  Input,
  message,
  Select,
  SelectOption,
  Space,
  Table,
  Tag,
  TextArea,
} from 'antdv-next';
import dayjs from 'dayjs';

import {
  ACCESS_LOG_PERMISSIONS,
  createManualIssueApi,
  getGitHubIssueConfigApi,
  listPlatformIssuesApi,
  syncPlatformIssueStateApi,
} from '#/api/access-log';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

defineOptions({ name: 'PlatformIssuesPage' });

const accessStore = useAccessStore();

const canRead = computed(
  () =>
    accessStore.platformAccessCodes.includes(
      ACCESS_LOG_PERMISSIONS.PLATFORM_READ,
    ) ||
    accessStore.accessCodes.includes(ACCESS_LOG_PERMISSIONS.PLATFORM_READ),
);

const canCreate = computed(
  () =>
    accessStore.platformAccessCodes.includes(
      ACCESS_LOG_PERMISSIONS.PLATFORM_ISSUE_CREATE,
    ) ||
    accessStore.accessCodes.includes(
      ACCESS_LOG_PERMISSIONS.PLATFORM_ISSUE_CREATE,
    ),
);

const featureConfig = ref<GitHubIssueFeatureConfig>({
  allowedRepos: [],
  defaultRepo: '',
  enabled: false,
});

const filters = reactive({
  issueState: undefined as IssueState | undefined,
  keyword: '',
  repoFullName: undefined as string | undefined,
  sourceType: undefined as IssueSourceType | undefined,
});

const loading = ref(false);
const syncingId = ref<null | string>(null);
const errorBanner = ref<null | string>(null);
const rows = ref<AccessLogIssueItem[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);

const createOpen = ref(false);
const submitting = ref(false);
const createdResult = ref<AccessLogIssueItem | null>(null);

const form = reactive({
  description: '',
  issueType: 'bug',
  priority: 'P1',
  repoFullName: '',
  requestId: '',
  title: '',
});

const BUG_TEMPLATE = `### 问题描述
（请简述遇到的问题或缺陷现象）

### 复现步骤
1. 进入页面：
2. 执行操作：
3. 观察现象：

### 预期结果
（期望系统如何表现）

### 实际结果
（实际发生了什么，如有报错可粘贴关键信息）`;

const columns: TableColumnsType<AccessLogIssueItem> = [
  {
    dataIndex: 'issueNumber',
    key: 'issue',
    title: 'GitHub Issue',
    width: 300,
  },
  {
    dataIndex: 'sourceType',
    key: 'source',
    title: '来源 / 仓库',
    width: 210,
  },
  {
    dataIndex: 'issueState',
    key: 'state',
    title: '状态 / 优先级',
    width: 150,
  },
  {
    dataIndex: 'labels',
    key: 'labels',
    title: '标签 / 复现次数',
    width: 220,
  },
  {
    dataIndex: 'createdAt',
    key: 'time',
    title: '创建时间 / 最近同步',
    width: 185,
  },
  {
    fixed: 'right',
    key: 'action',
    title: '操作',
    width: 140,
  },
];

async function loadConfig() {
  if (!canRead.value) return;
  try {
    const cfg = await getGitHubIssueConfigApi();
    featureConfig.value = cfg;
    if (!form.repoFullName && cfg.defaultRepo) {
      form.repoFullName = cfg.defaultRepo;
    }
  } catch {
    // 忽略配置加载失败，列表接口会统一提示
  }
}

async function fetchList() {
  if (!canRead.value) return;
  loading.value = true;
  errorBanner.value = null;
  try {
    const res = await listPlatformIssuesApi({
      issueState: filters.issueState,
      keyword: filters.keyword,
      page: page.value,
      repoFullName: filters.repoFullName,
      size: pageSize.value,
      sourceType: filters.sourceType,
    });
    rows.value = res.items;
    total.value = res.total;
  } catch (error) {
    const apiResp = pickApiResponse(error);
    errorBanner.value = resolveErrorMessage(
      apiResp?.code,
      apiResp?.msg || '加载 Issue 台账失败',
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
  filters.sourceType = undefined;
  filters.repoFullName = undefined;
  filters.issueState = undefined;
  filters.keyword = '';
  page.value = 1;
  void fetchList();
}

function handleTableChange(pagination: { current?: number; pageSize?: number }) {
  page.value = pagination.current ?? 1;
  pageSize.value = pagination.pageSize ?? 20;
  void fetchList();
}

function openCreateDrawer() {
  createdResult.value = null;
  form.repoFullName =
    form.repoFullName || featureConfig.value.defaultRepo || '';
  form.issueType = 'bug';
  form.priority = 'P1';
  form.title = '';
  form.description = '';
  form.requestId = '';
  createOpen.value = true;
}

function applyBugTemplate() {
  form.description = BUG_TEMPLATE;
}

async function handleSubmitManual() {
  if (!form.title.trim()) {
    message.warning('请填写 Issue 标题');
    return;
  }
  if (!form.description.trim()) {
    message.warning('请填写问题描述');
    return;
  }
  submitting.value = true;
  try {
    const created = await createManualIssueApi({
      description: form.description.trim(),
      issueType: form.issueType,
      priority: form.priority || undefined,
      repoFullName: form.repoFullName || featureConfig.value.defaultRepo,
      requestId: form.requestId.trim() || undefined,
      title: form.title.trim(),
    });
    createdResult.value = created;
    message.success(`已创建 GitHub Issue #${created.issueNumber}`);
    void fetchList();
  } catch (error) {
    const apiResp = pickApiResponse(error);
    message.error(
      resolveErrorMessage(apiResp?.code, apiResp?.msg || '提交 GitHub Issue 失败'),
    );
  } finally {
    submitting.value = false;
  }
}

async function handleSyncState(record: AccessLogIssueItem) {
  syncingId.value = record.id;
  try {
    const updated = await syncPlatformIssueStateApi(record.id);
    const idx = rows.value.findIndex((item) => item.id === record.id);
    if (idx >= 0) {
      rows.value[idx] = updated;
    }
    message.success(`#${updated.issueNumber} 状态已同步为 ${updated.issueState}`);
  } catch (error) {
    const apiResp = pickApiResponse(error);
    message.error(
      resolveErrorMessage(apiResp?.code, apiResp?.msg || '同步 GitHub 状态失败'),
    );
  } finally {
    syncingId.value = null;
  }
}

function formatTime(iso: null | string): string {
  return iso ? dayjs(iso).format('YYYY-MM-DD HH:mm:ss') : '-';
}

onMounted(() => {
  void loadConfig();
  void fetchList();
});
</script>

<template>
  <div class="p-4">
    <KmpPageHeader
      subtitle="统一管理异常访问日志转出的 GitHub Issue，并支持人工独立录入 Bug 或问题反馈"
      title="问题反馈与 GitHub Issue 台账"
    >
      <template #extra>
        <Button :loading="loading" @click="fetchList">刷新</Button>
        <Button
          v-if="canCreate"
          :disabled="!featureConfig.enabled"
          type="primary"
          @click="openCreateDrawer"
        >
          新建 Bug / 问题反馈
        </Button>
      </template>
    </KmpPageHeader>

    <Alert
      v-if="!canRead"
      class="mb-4"
      description="当前账号缺少 platform:access-log:read 权限码，无法查看平台 Issue 台账。"
      message="无权访问"
      show-icon
      type="warning"
    />

    <template v-else>
      <Alert
        v-if="!featureConfig.enabled"
        class="mb-4"
        description="后端尚未开启 GitHub App 对接（KMPC_GITHUB_ISSUE_ENABLED=false）。你仍可查看历史台账，配置 App ID、Installation ID 与私钥后即可在线建单与同步状态。"
        message="GitHub Issue 自动提交未启用"
        show-icon
        type="info"
      />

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
        <div class="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Input
            v-model:value="filters.keyword"
            allow-clear
            placeholder="搜索标题 / Request ID / 标签"
            @press-enter="handleSearch"
          />
          <Select
            v-model:value="filters.sourceType"
            allow-clear
            placeholder="来源类型"
          >
            <SelectOption value="ACCESS_LOG">异常日志转单</SelectOption>
            <SelectOption value="MANUAL">人工独立反馈</SelectOption>
          </Select>
          <Select
            v-model:value="filters.repoFullName"
            allow-clear
            placeholder="目标仓库"
          >
            <SelectOption
              v-for="repo in featureConfig.allowedRepos"
              :key="repo"
              :value="repo"
            >
              {{ repo }}
            </SelectOption>
          </Select>
          <Select
            v-model:value="filters.issueState"
            allow-clear
            placeholder="Issue 状态"
          >
            <SelectOption value="OPEN">OPEN（处理中）</SelectOption>
            <SelectOption value="CLOSED">CLOSED（已关闭）</SelectOption>
          </Select>
        </div>
        <div class="mt-3 flex justify-end gap-2">
          <Button @click="handleReset">重置</Button>
          <Button :loading="loading" type="primary" @click="handleSearch">
            查询
          </Button>
        </div>
      </div>

      <!-- 台账表格 -->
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
          :scroll="{ x: 1080 }"
          size="small"
          @change="handleTableChange"
        >
          <template #emptyText>
            <Empty description="暂无已提交的 GitHub Issue 记录" />
          </template>

          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'issue'">
              <div class="font-medium">
                <a
                  class="text-primary hover:underline"
                  :href="record.issueUrl"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  #{{ record.issueNumber }} {{ record.issueTitle }}
                </a>
              </div>
              <div v-if="record.requestId" class="font-mono text-xs text-muted-foreground">
                req: {{ record.requestId }}
              </div>
            </template>

            <template v-else-if="column.key === 'source'">
              <Tag :color="record.sourceType === 'ACCESS_LOG' ? 'orange' : 'blue'">
                {{ record.sourceType === 'ACCESS_LOG' ? '异常日志转单' : '人工反馈' }}
              </Tag>
              <div class="mt-1 font-mono text-xs text-muted-foreground">
                {{ record.repoFullName }}
              </div>
            </template>

            <template v-else-if="column.key === 'state'">
              <Space :size="4">
                <KmpStatusPill
                  :label="record.issueState"
                  :tone="record.issueState === 'OPEN' ? 'warning' : 'success'"
                />
                <Tag v-if="record.priority" color="red">
                  {{ record.priority }}
                </Tag>
              </Space>
            </template>

            <template v-else-if="column.key === 'labels'">
              <div class="flex flex-wrap gap-1">
                <Tag v-for="lbl in record.labels" :key="lbl">{{ lbl }}</Tag>
              </div>
              <div class="mt-0.5 text-xs text-muted-foreground">
                关联/复现次数：{{ record.occurrenceCount }}
              </div>
            </template>

            <template v-else-if="column.key === 'time'">
              <div class="font-mono text-xs">{{ formatTime(record.createdAt) }}</div>
              <div class="font-mono text-xs text-muted-foreground">
                同步：{{ formatTime(record.lastSyncedAt) }}
              </div>
            </template>

            <template v-else-if="column.key === 'action'">
              <Space :size="4">
                <a
                  class="text-xs text-primary hover:underline"
                  :href="record.issueUrl"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  打开
                </a>
                <Button
                  v-if="canCreate"
                  :disabled="!featureConfig.enabled"
                  :loading="syncingId === record.id"
                  size="small"
                  type="link"
                  @click="handleSyncState(record)"
                >
                  刷新状态
                </Button>
              </Space>
            </template>
          </template>
        </Table>
      </div>
    </template>

    <!-- 人工独立录入 Bug / 问题反馈抽屉 -->
    <Drawer
      v-model:open="createOpen"
      title="新建 Bug / 问题反馈（提交至 GitHub Issue）"
      :width="620"
    >
      <Alert
        v-if="createdResult"
        class="mb-4"
        message="提交成功"
        show-icon
        type="success"
      >
        <template #description>
          已成功创建 GitHub Issue
          <a
            class="font-medium text-primary underline"
            :href="createdResult.issueUrl"
            rel="noopener noreferrer"
            target="_blank"
          >
            {{ createdResult.repoFullName }}#{{ createdResult.issueNumber }}
          </a>
        </template>
      </Alert>

      <Form layout="vertical">
        <FormItem label="目标仓库" required>
          <Select v-model:value="form.repoFullName" placeholder="选择目标 GitHub 仓库">
            <SelectOption
              v-for="repo in featureConfig.allowedRepos"
              :key="repo"
              :value="repo"
            >
              {{ repo }}
            </SelectOption>
          </Select>
        </FormItem>

        <div class="grid grid-cols-2 gap-3">
          <FormItem label="问题类型" required>
            <Select v-model:value="form.issueType">
              <SelectOption value="bug">Bug 缺陷（bug）</SelectOption>
              <SelectOption value="enhancement">功能建议（enhancement）</SelectOption>
              <SelectOption value="question">运维 / 咨询（question）</SelectOption>
            </Select>
          </FormItem>

          <FormItem label="优先级">
            <Select v-model:value="form.priority" allow-clear placeholder="可选">
              <SelectOption value="P0">P0（阻断/紧急）</SelectOption>
              <SelectOption value="P1">P1（高）</SelectOption>
              <SelectOption value="P2">P2（中/低）</SelectOption>
            </Select>
          </FormItem>
        </div>

        <FormItem label="Issue 标题" required>
          <Input
            v-model:value="form.title"
            :maxlength="200"
            placeholder="简洁概括问题，例如：[学生考勤] 月度归档偶发 500"
          />
        </FormItem>

        <FormItem label="关联 Request ID（可选）">
          <Input
            v-model:value="form.requestId"
            allow-clear
            placeholder="如填写访问日志中的 Request ID，后端将自动附带脱敏请求摘要"
          />
        </FormItem>

        <FormItem label="详细描述（支持 Markdown）" required>
          <div class="mb-1.5 flex justify-end">
            <Button size="small" type="link" @click="applyBugTemplate">
              一键填入 Bug 复现模板
            </Button>
          </div>
          <TextArea
            v-model:value="form.description"
            placeholder="请填写复现步骤、预期结果与实际结果（请勿粘贴密码、Token 或真实手机号）"
            :rows="10"
          />
        </FormItem>

        <div class="flex justify-end gap-2 pt-2">
          <Button @click="createOpen = false">关闭</Button>
          <Button
            :disabled="!featureConfig.enabled"
            :loading="submitting"
            type="primary"
            @click="handleSubmitManual"
          >
            提交至 GitHub
          </Button>
        </div>
      </Form>
    </Drawer>
  </div>
</template>
