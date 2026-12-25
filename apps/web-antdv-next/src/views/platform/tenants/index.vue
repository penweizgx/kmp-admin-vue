<script lang="ts" setup>
import type { FormInstance, TableColumnsType } from 'antdv-next';

import type { OnboardingProgress, PlatformTenant } from '#/api/platform';
import type {
  OnboardingStepState,
  OnboardingStepStatus,
} from '#/api/platform-utils';

import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';

import { useAccessStore } from '@vben/stores';

import { useDictStore } from '#/store/dict';

import type { KmpStatusTone } from '#/ui2/components';

import {
  Alert,
  Button,
  Descriptions,
  DescriptionsItem,
  Drawer,
  Empty,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  notification,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';
import dayjs from 'dayjs';

import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import {
  activateTenantApi,
  getTenantApi,
  listTenantsApi,
  onboardingProgressApi,
  reportOnboardingStepApi,
  startOnboardingApi,
} from '#/api/platform';
import {
  countOnboardingSteps,
  isOnboardingReady,
  resolveOnboardingStepStateColor,
  resolveOnboardingStepStateKey,
  resolveOnboardingStepStates,
  resolveTenantStatusColor,
  resolveTenantStatusKey,
} from '#/api/platform-utils';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { $t } from '#/locales';
import { WORKSPACE_PATH } from '#/router/workspace-paths';
import { useAuthStore } from '#/store';

import {
  shouldRequestTenantList,
  usePlatformAccess,
} from './composables/usePlatformAccess';

/**
 * 平台管理 · 租户清单与开通入驻
 *
 * ## 这一页要回答的问题
 *
 * 平台管理员要能"看着清单开通一个新租户，再盯着入驻流程走完"。因此页面有两块：
 * 租户清单（P1/P2）与入驻进度（P3~P6）。
 *
 * ## 五个刻意的实现选择
 *
 * 1. **无 `platform:tenant:list` 时不发任何请求**，直接给"无权限"结果：
 *    平台级端点都接了 `@PreAuthorize`，把 `403` 渲染成"没有租户"会让人误以为平台是空的。
 * 2. **`tenantId` / `caseId` 全程是字符串**：后端 `Long` 一律序列化成字符串，
 *    数值化会在超过 2^53 时静默丢精度。
 * 3. **`caseId` 只有开通时才下发**：契约里没有"按租户查入驻案件"的端点，
 *    所以"查看入驻进度"只在本次会话拿到过该租户的 `caseId` 时可用，
 *    其余情况按钮置灰并说明原因——而不是发一个注定失败的请求。
 * 4. **激活按钮按前端算出的步骤状态判定**（`isOnboardingReady`）：
 *    后端 `ready` 是某次读取时的派生值，刚回报完一步时可能还没刷新。
 * 5. **权限判定解构使用**：`usePlatformAccess()` 返回的是 ref，挂在对象上在模板里
 *    **不会**被自动解包（`access.canX` 恒为真）⇒ 解构后直接用 `canX`。
 */
defineOptions({ name: 'PlatformTenantsPage' });

const {
  canActivateOnboarding,
  canCreateOnboarding,
  canListTenants,
  canReadOnboarding,
  canReadTenantDetail,
  canReportOnboarding,
} = usePlatformAccess();

const auth = useAuthStore();
const access = useAccessStore();
const router = useRouter();
async function enterInstitution(id: string) {
  await (id === access.currentTenantId
    ? router.push(WORKSPACE_PATH)
    : auth.switchTenant(id));
}
const tenants = ref<PlatformTenant[]>([]);
const loading = ref(false);
const loadFailed = ref(false);

/**
 * 本次会话里"开通成功"拿到的案件 id（租户 id → caseId）
 *
 * 只存在内存里：契约没有"按租户查 caseId"的端点，刷新页面后这条映射就没了，
 * 此时进度入口按"需要重新开通 / 用租户详情确认"处理（见 `actionDenyReason`）。
 */
const caseIdByTenant = ref<Record<string, string>>({});

const createOpen = ref(false);
const creating = ref(false);
const createFormRef = ref<FormInstance | null>(null);
const createForm = reactive<{ address: string; name: string }>({
  address: '',
  name: '',
});

const progressOpen = ref(false);
const progressCaseId = ref<null | string>(null);
const progressTenantId = ref<null | string>(null);
const progress = ref<null | OnboardingProgress>(null);
const progressLoading = ref(false);
const progressFailed = ref(false);

/** 正在提交的操作（回报一步 / 激活 / 单行回读），用于按钮 loading 与防重复点击。 */
const busyKey = ref<null | string>(null);

const createRules = computed(() => ({
  name: [
    {
      message: $t('page.platform.form.nameRequired'),
      required: true,
      whitespace: true,
    },
  ],
}));

const columns = computed<TableColumnsType<PlatformTenant>>(() => [
  { key: 'tenant', title: $t('page.platform.name') },
  { key: 'status', title: $t('page.platform.status'), width: 120 },
  // 分校区数是后端直出的计数（`Int` ⇒ JSON 数字），前端不做任何换算
  {
    align: 'right',
    key: 'campusCount',
    title: $t('page.platform.campusCount'),
    width: 110,
  },
  { key: 'registeredAt', title: $t('page.platform.registeredAt'), width: 180 },
  { key: 'activatedAt', title: $t('page.platform.activatedAt'), width: 180 },
  {
    fixed: 'right',
    key: 'actions',
    title: $t('page.platform.actions'),
    width: 240,
  },
]);

/** 入驻步骤（`requiredSteps` × `reports` 的合并结果，顺序以后端清单为准）。 */
const stepStates = computed<OnboardingStepStatus[]>(() =>
  resolveOnboardingStepStates({
    reports: progress.value?.reports,
    requiredSteps: progress.value?.requiredSteps,
  }),
);

const stepSummary = computed(() => countOnboardingSteps(stepStates.value));

/** 可以激活：每一步都已成功回报（不依赖可能滞后的后端 `ready`）。 */
const canActivateNow = computed(() => isOnboardingReady(stepStates.value));

const stepColumns = computed<TableColumnsType<OnboardingStepStatus>>(() => [
  {
    dataIndex: 'step',
    key: 'step',
    title: $t('page.platform.progressDetail.step'),
  },
  { key: 'state', title: $t('page.platform.progressDetail.state'), width: 100 },
  {
    key: 'reportedAt',
    title: $t('page.platform.progressDetail.reportedAt'),
    width: 180,
  },
  { key: 'message', title: $t('page.platform.progressDetail.message') },
  { key: 'actions', title: $t('page.platform.actions'), width: 120 },
]);

function formatDateTime(value?: null | string): string {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—';
}

const dictStore = useDictStore();

function statusLabel(status: null | string | undefined): string {
  if (!status) return $t(resolveTenantStatusKey(status));
  return dictStore.getLabel(
    'tenant_status',
    status,
    $t(resolveTenantStatusKey(status)),
  );
}

function mapAntColorToTone(color?: string): KmpStatusTone {
  switch (color) {
    case 'blue':
    case 'processing': {
      return 'info';
    }
    case 'error':
    case 'red': {
      return 'danger';
    }
    case 'green':
    case 'success': {
      return 'success';
    }
    case 'gold':
    case 'orange':
    case 'warning': {
      return 'warning';
    }
    default: {
      return 'neutral';
    }
  }
}

function tenantStatusTone(status: null | string | undefined): KmpStatusTone {
  return mapAntColorToTone(resolveTenantStatusColor(status));
}

function stepStateTone(state: OnboardingStepState): KmpStatusTone {
  return mapAntColorToTone(resolveOnboardingStepStateColor(state));
}

function isTenantBusy(tenantId: string): boolean {
  return busyKey.value === `tenant:${tenantId}`;
}

function isStepBusy(step: string): boolean {
  return busyKey.value === `step:${step}`;
}

/** 单行"查看入驻进度"置灰的原因：先讲权限码，再讲业务前置（与角色页同口径）。 */
function actionDenyReason(record: PlatformTenant): string | undefined {
  if (!canReadOnboarding.value) {
    return $t('page.platform.needReadProgressCode');
  }
  if (!caseIdByTenant.value[record.tenantId]) {
    return $t('page.platform.progressDetail.caseIdUnknown');
  }
  return undefined;
}

function notifyFailure(error: unknown, fallback: string): void {
  const body = pickApiResponse(error);
  message.error(resolveErrorMessage(body?.code, body?.msg, fallback));
}

async function loadTenants() {
  // 没有查看权限就**连请求都不发**：后端会回 403，比页面内提示更糟。
  // 判据走 `shouldRequestTenantList`：发不发请求与"显示无权限还是空数据"必须是同一条，
  // 用例盯着的就是它（见 `api/platform.test.ts`）。
  if (!shouldRequestTenantList(canListTenants.value)) {
    loading.value = false;
    loadFailed.value = false;
    tenants.value = [];
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  try {
    tenants.value = (await listTenantsApi()) ?? [];
  } catch (error) {
    loadFailed.value = true;
    tenants.value = [];
    notifyFailure(error, $t('page.platform.message.loadFailed'));
  } finally {
    loading.value = false;
  }
}

/** 单行回读（P2）：列表里的状态可能是分钟级前的快照，开通/激活后需要最新值。 */
async function refreshTenant(record: PlatformTenant) {
  if (!canReadTenantDetail.value) return;
  busyKey.value = `tenant:${record.tenantId}`;
  try {
    const fresh = await getTenantApi(record.tenantId);
    tenants.value = tenants.value.map((item) =>
      item.tenantId === record.tenantId ? (fresh ?? item) : item,
    );
  } catch (error) {
    notifyFailure(error, $t('page.platform.message.detailFailed'));
  } finally {
    busyKey.value = null;
  }
}

function openCreate() {
  if (!canCreateOnboarding.value) return;
  createForm.address = '';
  createForm.name = '';
  createFormRef.value?.clearValidate();
  createOpen.value = true;
}

function closeCreate() {
  if (creating.value) return;
  createOpen.value = false;
}

async function submitCreate() {
  if (!canCreateOnboarding.value) return;
  await createFormRef.value?.validate();
  if (!createForm.name.trim()) return;

  creating.value = true;
  try {
    // 成功是 **201**，但统一返回体外壳不变（`code: 0`）⇒ 仍走成功分支取 `data`
    const result = await startOnboardingApi({
      address: createForm.address.trim() || null,
      name: createForm.name.trim(),
    });
    if (result?.tenantId && result.caseId) {
      caseIdByTenant.value = {
        ...caseIdByTenant.value,
        [result.tenantId]: result.caseId,
      };
    }
    createOpen.value = false;
    // 回执里的 tenantId / caseId 必须**明确提示**：后面的每一次进度查询都靠 caseId 定位，
    // 而它只在开通成功时下发（契约里没有"按租户查 caseId"的端点）
    notification.success({
      description: $t('page.platform.createResult.desc', {
        caseId: result?.caseId ?? '—',
        tenantId: result?.tenantId ?? '—',
      }),
      duration: 5,
      title: $t('page.platform.createResult.title'),
    });
    await loadTenants();
    // 开通之后紧接着要盯的就是入驻流程，直接把进度抽屉打开
    if (result?.tenantId) {
      await openProgress(result.tenantId);
    }
  } catch (error) {
    notifyFailure(error, $t('page.platform.message.createFailed'));
  } finally {
    creating.value = false;
  }
}

async function loadProgress(caseId: string) {
  progressLoading.value = true;
  progressFailed.value = false;
  try {
    progress.value = await onboardingProgressApi(caseId);
  } catch (error) {
    progress.value = null;
    progressFailed.value = true;
    notifyFailure(error, $t('page.platform.message.progressFailed'));
  } finally {
    progressLoading.value = false;
  }
}

async function openProgress(tenantId: string) {
  const caseId = caseIdByTenant.value[tenantId];
  if (!caseId || !canReadOnboarding.value) return;
  progressTenantId.value = tenantId;
  progressCaseId.value = caseId;
  progress.value = null;
  progressOpen.value = true;
  await loadProgress(caseId);
}

function closeProgress() {
  progressOpen.value = false;
  progressCaseId.value = null;
  progressTenantId.value = null;
  progress.value = null;
  progressFailed.value = false;
}

/**
 * 重新拉一次入驻进度
 *
 * 入驻本质是"别处的流程在推进"：回报可能来自后端定时任务或运维操作，
 * 页面不会自动收到推送，所以必须给一个显式刷新入口，否则用户只能重开抽屉。
 */
async function refreshProgress() {
  const caseId = progressCaseId.value;
  if (!caseId || !canReadOnboarding.value) return;
  await loadProgress(caseId);
}

/**
 * 回报一步（P5）
 *
 * 契约只收 `{step, ok, message}`：本页是**人工补记**入口（正常路径由入驻流程自身回报），
 * 所以只回报成功；失败步骤的重试也是同一次调用，`message` 一律留 null——
 * 前端编不出后端认得的失败原因。
 */
async function reportStep(step: string, ok: boolean) {
  const caseId = progressCaseId.value;
  if (!canReportOnboarding.value || !caseId) return;
  busyKey.value = `step:${step}`;
  try {
    await reportOnboardingStepApi(caseId, { message: null, ok, step });
    message.success($t('page.platform.message.reportSuccess'));
    await loadProgress(caseId);
  } catch (error) {
    notifyFailure(error, $t('page.platform.message.reportFailed'));
  } finally {
    busyKey.value = null;
  }
}

async function activateTenant() {
  const caseId = progressCaseId.value;
  if (!canActivateOnboarding.value || !caseId) return;
  busyKey.value = 'activate';
  try {
    await activateTenantApi(caseId);
    message.success($t('page.platform.message.activated'));
    await loadProgress(caseId);
    await loadTenants();
  } catch (error) {
    notifyFailure(error, $t('page.platform.message.activateFailed'));
  } finally {
    busyKey.value = null;
  }
}

/** 失败/待办步骤才给操作：已成功的步骤没有可做的事。 */
function stepActionLabel(state: OnboardingStepState): string {
  return state === 'failed'
    ? $t('page.platform.progressDetail.retryStep')
    : $t('page.platform.progressDetail.markSucceeded');
}

onMounted(() => {
  void loadTenants();
});
</script>

<template>
  <div class="flex flex-col gap-4 p-5">
    <KmpPageHeader
      :badge="canListTenants ? `${tenants.length}` : undefined"
      :title="$t('page.platform.tenants')"
    >
      <template #actions>
        <Space wrap>
          <Button
            :disabled="!canListTenants"
            :loading="loading"
            @click="loadTenants"
          >
            {{ $t('page.platform.refresh') }}
          </Button>
          <Tooltip
            :title="
              canCreateOnboarding ? '' : $t('page.platform.needCreateCode')
            "
          >
            <Button
              :disabled="!canCreateOnboarding"
              type="primary"
              @click="openCreate"
            >
              {{ $t('page.platform.create') }}
            </Button>
          </Tooltip>
        </Space>
      </template>
    </KmpPageHeader>

    <!-- 无读权限：不发请求、明确提示，而不是把 403 显示成"没有租户" -->
    <Alert
      v-if="!canListTenants"
      show-icon
      type="error"
      :description="$t('page.platform.noReadPermissionTip')"
      :message="$t('page.platform.noReadPermission')"
    />

    <template v-else>
      <Alert
        v-if="loadFailed"
        show-icon
        type="error"
        :message="$t('page.platform.message.loadFailed')"
      >
        <template #action>
          <Button size="small" @click="loadTenants">
            {{ $t('page.platform.retry') }}
          </Button>
        </template>
      </Alert>

      <Spin :spinning="loading">
        <Table
          class="kmp-table"
          :columns="columns"
          :data-source="tenants"
          :pagination="false"
          :row-key="(record: PlatformTenant) => record.tenantId"
          :scroll="{ x: 1120 }"
          size="small"
        >
          <template #emptyText>
            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              v-if="!loading && !loadFailed"
              :description="$t('page.platform.empty')"
            />
          </template>

          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'tenant'">
              <div class="font-medium">{{ record.name }}</div>
              <div
                class="kmp-tabular text-muted-foreground font-mono text-xs"
              >
                {{ $t('page.platform.tenantId') }}: {{ record.tenantId }}
              </div>
              <div
                v-if="record.address"
                class="text-muted-foreground text-xs"
              >
                {{ record.address }}
              </div>
            </template>

            <template v-else-if="column.key === 'campusCount'">
              <!-- 0 是合法答案（总部建好、还没开校区），不是缺失数据 -->
              <span class="kmp-tabular">{{ record.campusCount }}</span>
            </template>

            <template v-else-if="column.key === 'status'">
              <KmpStatusPill
                :label="statusLabel(record.status)"
                :tone="tenantStatusTone(record.status)"
              />
            </template>

            <template v-else-if="column.key === 'registeredAt'">
              <span class="kmp-tabular">
                {{ formatDateTime(record.registeredAt) }}
              </span>
            </template>

            <template v-else-if="column.key === 'activatedAt'">
              <!-- 未激活是**正常状态**（入驻还没走完），不是缺失数据 -->
              <span v-if="record.activatedAt" class="kmp-tabular">
                {{ formatDateTime(record.activatedAt) }}
              </span>
              <KmpStatusPill
                v-else
                :label="$t('page.platform.progressDetail.notActivated')"
                tone="neutral"
              />
            </template>

            <template v-else-if="column.key === 'actions'">
              <Space :size="4" wrap>
                <Button
                  v-if="record.status !== 'CLOSED'"
                  size="small"
                  type="link"
                  :disabled="auth.switchingTenant"
                  @click="enterInstitution(record.tenantId)"
                >
                  进入机构
                </Button>
                <Tooltip :title="actionDenyReason(record)">
                  <Button
                    :disabled="
                      !canReadOnboarding || !caseIdByTenant[record.tenantId]
                    "
                    size="small"
                    type="link"
                    @click="openProgress(record.tenantId)"
                  >
                    {{ $t('page.platform.progress') }}
                  </Button>
                </Tooltip>
                <Tooltip
                  :title="
                    canReadTenantDetail
                      ? ''
                      : $t('page.platform.needDetailCode')
                  "
                >
                  <Button
                    :disabled="!canReadTenantDetail"
                    :loading="isTenantBusy(record.tenantId)"
                    size="small"
                    type="link"
                    @click="refreshTenant(record)"
                  >
                    {{ $t('page.platform.refreshStatus') }}
                  </Button>
                </Tooltip>
              </Space>
            </template>
          </template>
        </Table>
      </Spin>
    </template>

    <!-- ── 开通租户 ─────────────────────────────────────────────────── -->
    <Modal
      :confirm-loading="creating"
      :ok-button-props="{ disabled: !canCreateOnboarding }"
      :ok-text="$t('page.platform.create')"
      :open="createOpen"
      :title="$t('page.platform.createTitle')"
      @cancel="closeCreate"
      @ok="submitCreate"
    >
      <Alert
        v-if="!canCreateOnboarding"
        class="mb-3"
        show-icon
        type="error"
        :message="$t('page.platform.needCreateCode')"
      />
      <Form
        ref="createFormRef"
        :label-col="{ span: 6 }"
        :model="createForm"
        :rules="createRules"
        :wrapper-col="{ span: 18 }"
      >
        <FormItem :label="$t('page.platform.name')" name="name">
          <Input
            v-model:value="createForm.name"
            :placeholder="$t('page.platform.form.namePlaceholder')"
          />
        </FormItem>
        <FormItem :label="$t('page.platform.address')" name="address">
          <Input
            v-model:value="createForm.address"
            :placeholder="$t('page.platform.form.addressPlaceholder')"
          />
        </FormItem>
      </Form>
      <p class="text-muted-foreground mt-3 text-xs">
        {{ $t('page.platform.form.hint') }}
      </p>
    </Modal>

    <!-- ── 入驻进度 ─────────────────────────────────────────────────── -->
    <Drawer
      :open="progressOpen"
      :title="$t('page.platform.progressTitle')"
      :size="860"
      @close="closeProgress"
    >
      <Spin :spinning="progressLoading">
        <Alert
          v-if="progressFailed"
          class="mb-3"
          show-icon
          type="error"
          :message="$t('page.platform.message.progressFailed')"
        >
          <template #action>
            <Button
              v-if="progressCaseId"
              size="small"
              @click="loadProgress(progressCaseId)"
            >
              {{ $t('page.platform.retry') }}
            </Button>
          </template>
        </Alert>

        <Descriptions bordered :column="1" size="small">
          <!-- 开通成功时最先要看到的就是这两个 id：后续所有操作都靠 caseId 定位 -->
          <DescriptionsItem :label="$t('page.platform.tenantId')">
            <span class="kmp-tabular font-mono">
              {{ progress?.tenantId || progressTenantId || '—' }}
            </span>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('page.platform.progressDetail.caseId')">
            <span class="kmp-tabular font-mono">{{ progressCaseId || '—' }}</span>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('page.platform.status')">
            <KmpStatusPill
              v-if="progress"
              :label="statusLabel(progress.tenantStatus)"
              :tone="tenantStatusTone(progress.tenantStatus)"
            />
            <span v-else>—</span>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('page.platform.progressDetail.summary')">
            <span class="kmp-tabular">
              {{
                $t('page.platform.progressDetail.summaryText', {
                  failed: stepSummary.failed,
                  pending: stepSummary.pending,
                  succeeded: stepSummary.succeeded,
                })
              }}
            </span>
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('page.platform.progressDetail.finalizedAt')"
          >
            <span class="kmp-tabular">
              {{ formatDateTime(progress?.finalizedAt) }}
            </span>
          </DescriptionsItem>
        </Descriptions>

        <div
          class="mt-4 mb-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span class="font-medium">{{
            $t('page.platform.requiredSteps')
          }}</span>
          <Space>
            <Button :disabled="!progressCaseId" @click="refreshProgress">
              {{ $t('page.platform.refresh') }}
            </Button>
            <Tooltip
              :title="
                canActivateOnboarding
                  ? ''
                  : $t('page.platform.needActivateCode')
              "
            >
              <Button
                :disabled="
                  !canActivateOnboarding || !canActivateNow || !progress
                "
                :loading="busyKey === 'activate'"
                type="primary"
                @click="activateTenant"
              >
                {{ $t('page.platform.progressDetail.activate') }}
              </Button>
            </Tooltip>
          </Space>
        </div>

        <Alert
          v-if="progress && !canActivateNow"
          class="mb-3"
          show-icon
          type="info"
          :message="$t('page.platform.progressDetail.notReady')"
        />

        <Table
          class="kmp-table"
          :columns="stepColumns"
          :data-source="stepStates"
          :pagination="false"
          :row-key="(record: OnboardingStepStatus) => record.step"
          :scroll="{ x: 760 }"
          size="small"
        >
          <template #emptyText>
            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              :description="$t('page.platform.progressDetail.empty')"
            />
          </template>

          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'state'">
              <KmpStatusPill
                :label="$t(resolveOnboardingStepStateKey(record.state))"
                :tone="stepStateTone(record.state)"
              />
            </template>

            <template v-else-if="column.key === 'reportedAt'">
              <span class="kmp-tabular">
                {{ formatDateTime(record.reportedAt) }}
              </span>
            </template>

            <template v-else-if="column.key === 'message'">
              <span class="text-muted-foreground text-xs">
                {{ record.message || '—' }}
              </span>
            </template>

            <template v-else-if="column.key === 'actions'">
              <!-- 已成功的步骤没有可做的事；只有待办 / 失败才给"回报成功 / 重试" -->
              <Tooltip
                v-if="record.state !== 'succeeded'"
                :title="
                  canReportOnboarding ? '' : $t('page.platform.needReportCode')
                "
              >
                <Button
                  :disabled="!canReportOnboarding"
                  :loading="isStepBusy(record.step)"
                  size="small"
                  type="link"
                  @click="reportStep(record.step, true)"
                >
                  {{ stepActionLabel(record.state) }}
                </Button>
              </Tooltip>
              <span v-else class="text-muted-foreground text-xs">—</span>
            </template>
          </template>
        </Table>
      </Spin>
    </Drawer>
  </div>
</template>
