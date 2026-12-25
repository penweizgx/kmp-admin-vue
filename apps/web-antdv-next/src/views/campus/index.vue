<script lang="ts" setup>
import type { FormInstance, TableColumnsType } from 'antdv-next';

import type { CampusListItem } from '#/api/campus';
import type { SchoolStage } from '#/api/constants/school-stage';

import { computed, inject, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Empty,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  notification,
  Select,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import { listCampusesApi, openCampusApi } from '#/api/campus';
import { SCHOOL_STAGES } from '#/api/constants/school-stage';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useCampusAccess } from '#/features/campus/useCampusAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import CampusReviseStageModal from './components/revise-stage-modal.vue';
import {
  extractCampusFieldErrors,
  isCampusParamInvalidError,
  isCampusStageRequiredError,
  isOrgNodeNotFoundError,
} from './utils/form-errors';

defineOptions({ name: 'CampusListPage' });

interface CampusFilterState {
  keyword: string;
  stage: SchoolStage | undefined;
}

interface OpenCampusFormState {
  address: string;
  name: string;
  stage: null | SchoolStage;
}

const router = useRouter();
// 权限判定只有一个出口：页面只问语义，权限码字面量不出现在本文件。
const access = useCampusAccess();
const loading = ref(true);
const loadFailed = ref(false);
const items = ref<CampusListItem[]>([]);
const currentCampus = useCampusStore();
const refreshCampuses = inject<() => Promise<void>>('refreshCampuses');
const filters = reactive<CampusFilterState>({
  keyword: '',
  stage: undefined,
});

const createOpen = ref(false);
const creating = ref(false);
const createFormRef = ref<FormInstance | null>(null);
const createForm = reactive<OpenCampusFormState>({
  address: '',
  name: '',
  stage: null,
});

const reviseOpen = ref(false);
const reviseTarget = ref<CampusListItem | null>(null);

const stageOptions = computed(() =>
  SCHOOL_STAGES.map((stage) => ({
    label: $t(`page.campus.stage.${stage}`),
    value: stage,
  })),
);

const tableColumns = computed<TableColumnsType<CampusListItem>>(() => [
  {
    key: 'campus',
    title: $t('page.campus.list.campus'),
  },
  {
    key: 'stage',
    title: $t('page.campus.common.stage'),
    width: 180,
  },
  {
    fixed: 'right',
    key: 'actions',
    title: $t('page.campus.common.actions'),
    width: 220,
  },
]);

const createRules = computed(() => ({
  name: [
    {
      message: $t('page.campus.form.nameRequired'),
      required: true,
      whitespace: true,
    },
  ],
  stage: [
    {
      message: $t('page.campus.form.stageRequired'),
      required: true,
    },
  ],
}));

function stageLabel(stage: null | SchoolStage): string {
  return stage
    ? $t(`page.campus.stage.${stage}`)
    : $t('page.campus.list.stageUnset');
}

function displayName(item: CampusListItem): string {
  return item.fullPath || item.name;
}

function notifyFailure(error: unknown, title: string): void {
  const body = pickApiResponse(error);
  const description = resolveErrorMessage(
    body?.code,
    body?.msg,
    $t('page.campus.message.operationFailed'),
  );
  if (
    isOrgNodeNotFoundError(error) ||
    isCampusStageRequiredError(error) ||
    isCampusParamInvalidError(error)
  ) {
    notification.error({ description, title });
    return;
  }
  message.error(description);
}

async function loadCampuses() {
  // 没有查看权限就连请求都不发：后端会回 403 红 toast，比页面内提示更糟
  if (!access.canReadCampus.value) {
    loading.value = false;
    loadFailed.value = false;
    items.value = [];
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  try {
    items.value = await listCampusesApi({
      keyword: filters.keyword.trim() || undefined,
      stage: filters.stage,
    });
  } catch (error) {
    loadFailed.value = true;
    notifyFailure(error, $t('page.campus.message.loadFailed'));
  } finally {
    loading.value = false;
  }
}

function search() {
  void loadCampuses();
}

function resetFilters() {
  filters.keyword = '';
  filters.stage = undefined;
  void loadCampuses();
}

function openCreate() {
  if (!access.canCreateCampus.value) return;
  createForm.address = '';
  createForm.name = '';
  createForm.stage = null;
  createFormRef.value?.clearValidate();
  createOpen.value = true;
}

function closeCreate() {
  if (creating.value) return;
  createOpen.value = false;
}

async function submitCreate() {
  if (!access.canCreateCampus.value) return;
  await createFormRef.value?.validate();
  if (!createForm.name.trim() || !createForm.stage) return;

  creating.value = true;
  try {
    await openCampusApi({
      address: createForm.address.trim() || null,
      name: createForm.name.trim(),
      stage: createForm.stage,
    });
    message.success($t('page.campus.message.created'));
    createOpen.value = false;
    await refreshCampuses?.();
    await loadCampuses();
  } catch (error) {
    const fieldErrors = extractCampusFieldErrors(error);
    if (fieldErrors && createFormRef.value) {
      const fields = [
        ['name', 'name'],
        ['stage', 'stage'],
        ['address', 'address'],
      ] as const;
      const mapped = fields.flatMap(([backendField, formField]) =>
        fieldErrors[backendField]
          ? [{ errors: [fieldErrors[backendField]], name: formField }]
          : [],
      );
      if (mapped.length > 0) {
        createFormRef.value.setFields(mapped);
        return;
      }
    }
    notifyFailure(error, $t('page.campus.message.createFailed'));
  } finally {
    creating.value = false;
  }
}

function openReviseStage(item: CampusListItem) {
  if (!access.canUpdateCampus.value) return;
  reviseTarget.value = item;
  reviseOpen.value = true;
}

function handleStageSaved() {
  reviseTarget.value = null;
  void refreshCampuses?.();
  void loadCampuses();
}

function openConfig(item: CampusListItem) {
  if (!access.canReadCampusConfig.value) return;
  void router.push({
    name: 'CampusConfig',
    params: { campusId: item.campusId },
  });
}

onMounted(() => {
  void loadCampuses();
});
</script>

<template>
  <div class="kmp-campus-list p-5">
    <KmpPageHeader :title="$t('page.campus.title')">
      <template #actions>
        <Button
          :disabled="!access.canReadCampus"
          :loading="loading"
          @click="loadCampuses"
        >
          {{ $t('page.campus.common.refresh') }}
        </Button>
        <Tooltip
          :title="
            access.canCreateCampus ? '' : $t('page.campus.access.noPermission')
          "
        >
          <Button
            :disabled="!access.canCreateCampus"
            type="primary"
            @click="openCreate"
          >
            {{ $t('page.campus.list.create') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <Alert
      v-if="!access.canReadCampus"
      class="mb-4"
      show-icon
      type="warning"
      :message="$t('page.campus.access.listDenied')"
    />

    <template v-if="access.canReadCampus">
      <div class="kmp-filter-panel mb-4" data-testid="kmp-campus-filter-bar">
        <Input
          v-model:value="filters.keyword"
          class="w-60"
          :allow-clear="true"
          :aria-label="$t('page.campus.common.keyword')"
          :placeholder="$t('page.campus.form.keywordPlaceholder')"
          @press-enter="search"
        />
        <Select
          v-model:value="filters.stage"
          class="w-40"
          :allow-clear="true"
          :aria-label="$t('page.campus.common.stage')"
          :options="stageOptions"
          :placeholder="$t('page.campus.list.allStages')"
        />
        <div class="kmp-filter-panel__actions">
          <Button @click="search">
            {{ $t('page.campus.common.search') }}
          </Button>
          <Button type="text" @click="resetFilters">
            {{ $t('page.campus.common.reset') }}
          </Button>
        </div>
      </div>

      <Alert
        v-if="loadFailed"
        class="mb-4"
        show-icon
        type="error"
        :message="$t('page.campus.message.loadFailed')"
      />

      <Spin :spinning="loading">
        <Table
          class="kmp-table"
          :columns="tableColumns"
          :data-source="items"
          :pagination="false"
          :row-key="(record: CampusListItem) => record.campusId"
          :scroll="{ x: 680 }"
          size="small"
        >
          <template #emptyText>
            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              v-if="!loading"
              :description="$t('page.campus.list.empty')"
            />
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'campus'">
              <div class="min-w-48 break-words font-medium">
                {{ displayName(record) }}
              </div>
              <div class="kmp-tabular font-mono text-xs text-muted-foreground">
                {{ record.campusId }}
              </div>
            </template>
            <template v-else-if="column.key === 'stage'">
              <div class="flex items-center gap-2">
                <KmpStatusPill
                  v-if="record.stage"
                  :label="stageLabel(record.stage)"
                  tone="info"
                />
                <template v-else>
                  <KmpStatusPill
                    :label="$t('page.campus.list.stageUnset')"
                    tone="warning"
                  />
                  <Tooltip
                    :title="
                      record.campusId !== currentCampus.campusId
                        ? '请先在顶部切换到该校区'
                        : access.canUpdateCampus
                          ? ''
                          : $t('page.campus.access.noPermission')
                    "
                  >
                    <Button
                      danger
                      :disabled="
                        !access.canUpdateCampus ||
                        record.campusId !== currentCampus.campusId
                      "
                      size="small"
                      type="link"
                      @click="openReviseStage(record)"
                    >
                      {{ $t('page.campus.list.goSetStage') }}
                    </Button>
                  </Tooltip>
                </template>
              </div>
            </template>
            <template v-else-if="column.key === 'actions'">
              <Space>
                <Tooltip
                  :title="
                    record.campusId !== currentCampus.campusId
                      ? '请先在顶部切换到该校区'
                      : access.canReadCampusConfig
                        ? ''
                        : $t('page.campus.access.noPermission')
                  "
                >
                  <Button
                    :disabled="
                      !access.canReadCampusConfig ||
                      record.campusId !== currentCampus.campusId
                    "
                    size="small"
                    @click="openConfig(record)"
                  >
                    {{ $t('page.campus.list.config') }}
                  </Button>
                </Tooltip>
                <Tooltip
                  :title="
                    record.campusId !== currentCampus.campusId
                      ? '请先在顶部切换到该校区'
                      : access.canUpdateCampus
                        ? ''
                        : $t('page.campus.access.noPermission')
                  "
                >
                  <Button
                    :disabled="
                      !access.canUpdateCampus ||
                      record.campusId !== currentCampus.campusId
                    "
                    size="small"
                    @click="openReviseStage(record)"
                  >
                    {{ $t('page.campus.list.reviseStage') }}
                  </Button>
                </Tooltip>
              </Space>
            </template>
          </template>
        </Table>
      </Spin>
    </template>

    <Modal
      :confirm-loading="creating"
      :ok-text="$t('page.campus.common.create')"
      :open="createOpen"
      :title="$t('page.campus.createTitle')"
      @cancel="closeCreate"
      @ok="submitCreate"
    >
      <Form
        ref="createFormRef"
        :label-col="{ span: 6 }"
        :model="createForm"
        :rules="createRules"
        :wrapper-col="{ span: 18 }"
      >
        <FormItem :label="$t('page.campus.common.name')" name="name">
          <Input
            v-model:value="createForm.name"
            :placeholder="$t('page.campus.form.namePlaceholder')"
          />
        </FormItem>
        <FormItem :label="$t('page.campus.common.stage')" name="stage">
          <Select
            v-model:value="createForm.stage"
            :options="stageOptions"
            :placeholder="$t('page.campus.form.stagePlaceholder')"
          />
        </FormItem>
        <FormItem :label="$t('page.campus.common.address')" name="address">
          <Input
            v-model:value="createForm.address"
            :placeholder="$t('page.campus.form.addressPlaceholder')"
          />
        </FormItem>
      </Form>
    </Modal>

    <CampusReviseStageModal
      v-model:open="reviseOpen"
      :campus-id="reviseTarget?.campusId ?? null"
      :campus-name="reviseTarget ? displayName(reviseTarget) : undefined"
      :current-stage="reviseTarget?.stage ?? null"
      @saved="handleStageSaved"
    />
  </div>
</template>

<style scoped>
.kmp-filter-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.kmp-filter-panel__actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}
</style>
