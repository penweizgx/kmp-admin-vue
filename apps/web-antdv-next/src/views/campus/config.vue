<script lang="ts" setup>
import type { CampusConfigDraftValue } from './page-logic';

import type {
  CampusConfigKeyDescriptor,
  CampusConfigValue,
} from '#/api/campus';

import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useAccessStore } from '@vben/stores';

import {
  Alert,
  Button,
  Empty,
  message,
  Modal,
  notification,
  Spin,
  Tooltip,
} from 'antdv-next';

import {
  getCampusConfigApi,
  listCampusConfigKeysApi,
  reviseCampusConfigApi,
} from '#/api/campus';
import { parseSchoolStage } from '#/api/constants/school-stage';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { canOpenBillingPage } from '#/features/billing/access';
import { billingSettingsFromCampus } from '#/features/billing/settings-navigation';
import { useCampusAccess } from '#/features/campus/useCampusAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import CampusDynamicConfigField from './components/dynamic-config-field.vue';
import CampusReviseStageModal from './components/revise-stage-modal.vue';
import { buildCampusConfigReviseValues } from './page-logic';
import {
  extractCampusFieldErrors,
  isCampusParamInvalidError,
  isCampusStageRequiredError,
  isOrgNodeNotFoundError,
} from './utils/form-errors';

defineOptions({ name: 'CampusConfigPage' });

const route = useRoute();
const router = useRouter();
// 权限判定只有一个出口：页面只问语义，权限码字面量不出现在本文件。
const access = useCampusAccess();
const accessStore = useAccessStore();
const currentCampus = useCampusStore();
const canOpenBilling = computed(() =>
  canOpenBillingPage('BillingSettings', accessStore.accessCodes),
);

const descriptors = ref<CampusConfigKeyDescriptor[]>([]);
const originalValues = ref<Record<string, CampusConfigValue>>({});
const draft = ref<Record<string, CampusConfigDraftValue>>({});
const fieldErrors = ref<Record<string, string>>({});
const loading = ref(true);
const loadFailed = ref(false);
const saving = ref(false);
const reviseStageOpen = ref(false);

const campusId = computed(() =>
  typeof route.params.campusId === 'string' ? route.params.campusId : '',
);

const changedValues = computed(() =>
  buildCampusConfigReviseValues(
    descriptors.value,
    originalValues.value,
    draft.value,
  ),
);

const changedCount = computed(() => Object.keys(changedValues.value).length);

const currentStage = computed(() =>
  parseSchoolStage(
    typeof draft.value.stage === 'string' ? draft.value.stage : null,
  ),
);

const hasStage = computed(() => Boolean(currentStage.value));

function replaceDraft(
  descriptorsToRender: readonly CampusConfigKeyDescriptor[],
  values: Readonly<Record<string, CampusConfigValue>>,
) {
  draft.value = Object.fromEntries(
    descriptorsToRender.map((descriptor) => [
      descriptor.key,
      values[descriptor.key],
    ]),
  );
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

const reviewing = ref(false);
const changes = computed(() =>
  descriptors.value.filter((d) => Object.hasOwn(changedValues.value, d.key)),
);
function displayValue(
  d: CampusConfigKeyDescriptor,
  value: CampusConfigValue | null | undefined,
) {
  if (value === undefined) return $t('academic.unset');
  if (value === null) return $t('academic.clear');
  if (typeof value === 'boolean')
    return value ? $t('academic.yes') : $t('academic.no');
  return (
    d.options?.find((option) => option.value === value)?.label ?? String(value)
  );
}
let sequence = 0;
async function loadConfig() {
  const request = ++sequence;
  reviewing.value = false;
  reviseStageOpen.value = false;
  descriptors.value = [];
  originalValues.value = {};
  draft.value = {};
  if (!campusId.value) return;
  // 没有配置读取权限就连 T14/T15 都不发：后端会回 403 红 toast
  if (!access.canReadCampusConfig.value) {
    loading.value = false;
    loadFailed.value = false;
    descriptors.value = [];
    originalValues.value = {};
    replaceDraft([], {});
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  fieldErrors.value = {};
  try {
    const [keys, config] = await Promise.all([
      listCampusConfigKeysApi(),
      getCampusConfigApi(campusId.value),
    ]);
    if (request !== sequence) return;
    if (config.campusId !== campusId.value) {
      loadFailed.value = true;
      return;
    }
    descriptors.value = keys;
    originalValues.value = { ...config.values };
    replaceDraft(keys, originalValues.value);
  } catch (error) {
    if (request !== sequence) return;
    loadFailed.value = true;
    notifyFailure(error, $t('page.campus.message.configLoadFailed'));
  } finally {
    if (request === sequence) loading.value = false;
  }
}

function updateValue(key: string, value: CampusConfigDraftValue) {
  draft.value[key] = value;
  if (!fieldErrors.value[key]) return;
  fieldErrors.value = Object.fromEntries(
    Object.entries(fieldErrors.value).filter(([field]) => field !== key),
  );
}

async function save() {
  if (
    !reviewing.value ||
    saving.value ||
    loading.value ||
    loadFailed.value ||
    !access.canReadCampusConfig.value ||
    !access.canUpdateCampusConfig.value
  )
    return;
  const request = sequence;
  reviewing.value = false;
  if (!campusId.value || changedCount.value === 0) {
    message.info($t('page.campus.message.noConfigChanges'));
    return;
  }

  saving.value = true;
  fieldErrors.value = {};
  const values = { ...changedValues.value };
  try {
    await reviseCampusConfigApi(campusId.value, { values });
    if (request !== sequence) return;
    message.success($t('page.campus.message.configSaved'));
    await loadConfig();
  } catch (error) {
    if (request !== sequence) return;
    const errors = extractCampusFieldErrors(error);
    if (errors) {
      fieldErrors.value = errors;
      return;
    }
    notifyFailure(error, $t('page.campus.message.configSaveFailed'));
  } finally {
    saving.value = false;
  }
}

function backToList() {
  void router.push({ name: 'CampusList' });
}

/** 改学段走 T13，归 `org:node:update`；在配置页里它同样是写入口。 */
function openReviseStage() {
  if (saving.value || !access.canUpdateCampus.value) return;
  reviseStageOpen.value = true;
}

function handleStageSaved() {
  void loadConfig();
}

watch(
  [campusId, access.canReadCampusConfig, () => accessStore.currentTenantId],
  loadConfig,
  { immediate: true, flush: 'sync' },
);
watch(access.canUpdateCampusConfig, () => {
  reviewing.value = false;
});
</script>

<template>
  <div class="kmp-campus-config p-5">
    <KmpPageHeader
      :badge="`${$t('page.campus.common.campusId')} · ${campusId}`"
      :title="$t('page.campus.config.title')"
    >
      <template #actions>
        <KmpStatusPill
          v-if="!loading && hasStage && currentStage"
          :label="$t(`page.campus.stage.${currentStage}`)"
          tone="info"
        />
        <KmpStatusPill
          v-else-if="!loading && !hasStage && access.canReadCampusConfig.value"
          :label="$t('page.campus.list.stageUnset')"
          tone="warning"
        />
        <Button @click="backToList">
          {{ $t('page.campus.common.back') }}
        </Button>
        <Button
          v-if="canOpenBilling && currentCampus.campusId === campusId"
          @click="router.push(billingSettingsFromCampus(campusId))"
        >
          {{ $t('billing.settings') }}
        </Button>
        <Button
          :disabled="saving || !access.canReadCampusConfig.value"
          :loading="loading"
          @click="loadConfig"
        >
          {{ $t('page.campus.common.refresh') }}
        </Button>
      </template>
    </KmpPageHeader>

    <Alert
      v-if="!access.canReadCampusConfig.value"
      class="mb-4"
      show-icon
      type="warning"
      :title="$t('page.campus.access.configDenied')"
    />
    <Alert
      v-else-if="loadFailed"
      class="mb-4"
      show-icon
      type="error"
      :title="$t('page.campus.message.configLoadFailed')"
    />
    <Alert
      v-else-if="!loading && !hasStage"
      class="mb-4"
      show-icon
      type="warning"
      :title="$t('page.campus.config.stageMissing')"
    />

    <Spin :spinning="loading">
      <div
        v-if="!loading && descriptors.length > 0"
        class="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        <div
          v-for="descriptor in descriptors"
          :key="descriptor.key"
          class="kmp-config-card"
        >
          <CampusDynamicConfigField
            :descriptor="descriptor"
            :disabled="
              saving ||
              descriptor.reserved ||
              !access.canUpdateCampusConfig.value
            "
            :error="fieldErrors[descriptor.key]"
            :model-value="draft[descriptor.key]"
            @update:model-value="(value) => updateValue(descriptor.key, value)"
          />
          <Tooltip
            v-if="descriptor.reserved"
            :title="
              access.canUpdateCampus.value
                ? ''
                : $t('page.campus.access.noPermission')
            "
          >
            <Button
              class="mt-2"
              :disabled="saving || !access.canUpdateCampus.value"
              size="small"
              @click="openReviseStage"
            >
              {{ $t('page.campus.list.reviseStage') }}
            </Button>
          </Tooltip>
        </div>
      </div>
      <Empty
        v-else-if="!loading && !loadFailed && access.canReadCampusConfig.value"
        :description="$t('page.campus.config.empty')"
      />
    </Spin>

    <div
      v-if="!loading && !loadFailed && access.canReadCampusConfig.value"
      class="kmp-config-footer mt-5 flex items-center justify-end gap-3"
    >
      <span
        v-if="!access.canUpdateCampusConfig.value"
        class="text-muted-foreground text-sm"
      >
        {{ $t('academic.readonly') }}
      </span>
      <template v-else>
        <span class="kmp-tabular text-muted-foreground text-sm">
          {{ $t('page.campus.config.changedCount', { count: changedCount }) }}
        </span>
        <Button
          type="primary"
          :disabled="!changedCount"
          :loading="saving"
          @click="reviewing = true"
        >
          {{ $t('academic.review') }}
        </Button>
      </template>
    </div>

    <Modal
      v-model:open="reviewing"
      :title="$t('academic.review')"
      :ok-text="$t('academic.confirm')"
      :cancel-text="$t('academic.back')"
      @ok="save"
    >
      <p class="kmp-tabular mb-3">
        {{ $t('page.campus.common.campusId') }} · {{ campusId }}
      </p>
      <div class="grid grid-cols-3 gap-3 text-muted-foreground">
        <span></span><span>{{ $t('academic.before') }}</span><span>{{ $t('academic.after') }}</span>
      </div>
      <div
        v-for="d in changes"
        :key="d.key"
        class="grid grid-cols-3 gap-3 break-all border-b border-border py-3"
      >
        <strong>{{ d.label }}</strong><span>{{ displayValue(d, originalValues[d.key]) }}</span><span class="text-primary">{{
          displayValue(d, changedValues[d.key])
        }}</span>
      </div>
    </Modal>

    <CampusReviseStageModal
      v-model:open="reviseStageOpen"
      :campus-id="campusId"
      :campus-name="`${$t('page.campus.common.campusId')} ${campusId}`"
      :current-stage="currentStage"
      @saved="handleStageSaved"
    />
  </div>
</template>

<style scoped>
.kmp-config-card {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
  padding: 14px 16px;
}

.kmp-config-footer {
  padding-top: 16px;
  border-top: 1px solid var(--kmp-border);
}
</style>
