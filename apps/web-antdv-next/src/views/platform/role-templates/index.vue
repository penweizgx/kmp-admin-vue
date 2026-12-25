<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type { PermissionResource } from '#/api/permission-utils';
import type {
  DefinePlatformRoleTemplateRequest,
  PlatformRoleTemplateView,
  RevisePlatformRoleTemplateRequest,
} from '#/api/platform';

import type { KmpStatusTone } from '#/ui2/components';

import { computed, onMounted, ref } from 'vue';

import { $t } from '@vben/locales';

import {
  Alert,
  Button,
  Empty,
  message,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
} from 'antdv-next';

import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import { getPermissionResourcesApi } from '#/api/permission';
import {
  definePlatformRoleTemplateApi,
  listPlatformRoleTemplatesApi,
  retirePlatformRoleTemplateApi,
  revisePlatformRoleTemplateApi,
  revivePlatformRoleTemplateApi,
} from '#/api/platform';

import RoleTemplateFormModal from './components/role-template-form-modal.vue';
import {
  canRetireRoleTemplate,
  canReviveRoleTemplate,
  describeRoleTemplateError,
  resolveCodeSetKindLabel,
  resolveSourceColor,
  resolveSourceLabel,
  resolveStatusColor,
  resolveStatusLabel,
  resolveTierColor,
  resolveTierLabel,
} from './role-template-utils';

/**
 * 基础角色（平台定义的角色模板）管理页：按 SD-3 无权限码门控，仅依赖路由 `meta.authority` 与后端平台身份校验。
 * 403 明确提示非平台管理员（不渲染为空列表）；退役/重启需二次确认；暂不提供 `retainedCodes` 编辑 UI。
 * 详见 docs/frontend/design-notes.md#view-role-templates
 */
defineOptions({ name: 'PlatformRoleTemplatesPage' });

const templates = ref<PlatformRoleTemplateView[]>([]);
const loading = ref(false);
/** 加载失败的归一结果：403 与"网络/业务失败"的呈现完全不同 */
const loadError = ref<null | ReturnType<typeof describeRoleTemplateError>>(
  null,
);

/** 权限资源目录（**平台级端点**，扁平数组，按 parentCode 上溯分组） */
const catalog = ref<PermissionResource[]>([]);
const catalogFailed = ref(false);

const formOpen = ref(false);
const formMode = ref<'create' | 'revise'>('create');
const formTarget = ref<null | PlatformRoleTemplateView>(null);
const formSubmitting = ref(false);
const formError = ref<null | string>(null);

const retireTarget = ref<null | PlatformRoleTemplateView>(null);
const reviveTarget = ref<null | PlatformRoleTemplateView>(null);
const actionSubmitting = ref(false);
const actionError = ref<null | string>(null);

const columns = computed<TableColumnsType<PlatformRoleTemplateView>>(() => [
  {
    dataIndex: 'name',
    key: 'name',
    title: $t('page.platform.roleTemplates.column.name'),
    width: 180,
  },
  {
    key: 'status',
    title: $t('page.platform.roleTemplates.column.status'),
    width: 100,
  },
  {
    dataIndex: 'templateCode',
    key: 'templateCode',
    title: $t('page.platform.roleTemplates.column.templateCode'),
    width: 200,
  },
  {
    dataIndex: 'roleCode',
    key: 'roleCode',
    title: $t('page.platform.roleTemplates.column.roleCode'),
    width: 160,
  },
  {
    key: 'tier',
    title: $t('page.platform.roleTemplates.column.tier'),
    width: 90,
  },
  {
    key: 'codeSet',
    title: $t('page.platform.roleTemplates.column.codeSet'),
    width: 170,
  },
  {
    key: 'source',
    title: $t('page.platform.roleTemplates.column.source'),
    width: 100,
  },
  {
    key: 'flags',
    title: $t('page.platform.roleTemplates.column.flags'),
    width: 200,
  },
  {
    key: 'permissions',
    title: $t('page.platform.roleTemplates.column.permissions'),
    // 只显示「共 N 个权限码」，宽度按一行标签给就够
    width: 140,
  },
  {
    key: 'actions',
    title: $t('page.platform.roleTemplates.column.actions'),
    width: 160,
  },
]);

async function loadTemplates() {
  loading.value = true;
  loadError.value = null;
  try {
    templates.value = (await listPlatformRoleTemplatesApi()) ?? [];
  } catch (error) {
    loadError.value = describeRoleTemplateError(error);
    templates.value = [];
  } finally {
    loading.value = false;
  }
}

/**
 * 拉权限资源目录（平台级端点，不带租户头）
 *
 * 失败不阻塞页面：列表仍能显示每个模板的权限码数量（只是定义/修订时不能选新码），
 * 由弹窗内的 catalogFailed 提示说明。
 */
async function loadCatalog() {
  try {
    catalog.value = (await getPermissionResourcesApi()) ?? [];
    catalogFailed.value = false;
  } catch {
    catalog.value = [];
    catalogFailed.value = true;
  }
}

function openCreate() {
  formMode.value = 'create';
  formTarget.value = null;
  formError.value = null;
  formOpen.value = true;
}

function openRetire(view: PlatformRoleTemplateView) {
  actionError.value = null;
  retireTarget.value = view;
}

function openRevive(view: PlatformRoleTemplateView) {
  actionError.value = null;
  reviveTarget.value = view;
}

function openRevise(view: PlatformRoleTemplateView) {
  formMode.value = 'revise';
  formTarget.value = view;
  formError.value = null;
  formOpen.value = true;
}

function closeForm(open: boolean) {
  formOpen.value = open;
  if (!open) formError.value = null;
}

async function handleSave(
  payload:
    | DefinePlatformRoleTemplateRequest
    | RevisePlatformRoleTemplateRequest,
) {
  formSubmitting.value = true;
  formError.value = null;
  try {
    if (formMode.value === 'create') {
      await definePlatformRoleTemplateApi(
        payload as DefinePlatformRoleTemplateRequest,
      );
      message.success($t('page.platform.roleTemplates.success.define'));
    } else {
      await revisePlatformRoleTemplateApi(
        payload as RevisePlatformRoleTemplateRequest,
      );
      message.success($t('page.platform.roleTemplates.success.revise'));
    }
    formOpen.value = false;
    await loadTemplates();
  } catch (error) {
    // 失败原因留在弹窗内，用户不必重填一次才知道错在哪
    formError.value = describeRoleTemplateError(error).message;
  } finally {
    formSubmitting.value = false;
  }
}

async function runRetire() {
  const target = retireTarget.value;
  if (!target) return;
  actionSubmitting.value = true;
  actionError.value = null;
  try {
    await retirePlatformRoleTemplateApi(target.templateCode);
    message.success($t('page.platform.roleTemplates.success.retire'));
    retireTarget.value = null;
    await loadTemplates();
  } catch (error) {
    actionError.value = describeRoleTemplateError(error).message;
  } finally {
    actionSubmitting.value = false;
  }
}

async function runRevive() {
  const target = reviveTarget.value;
  if (!target) return;
  actionSubmitting.value = true;
  actionError.value = null;
  try {
    await revivePlatformRoleTemplateApi(target.templateCode);
    message.success($t('page.platform.roleTemplates.success.revive'));
    reviveTarget.value = null;
    await loadTemplates();
  } catch (error) {
    actionError.value = describeRoleTemplateError(error).message;
  } finally {
    actionSubmitting.value = false;
  }
}

function mapAntColorToTone(color?: string): KmpStatusTone {
  switch (color) {
    case 'blue':
    case 'geekblue':
    case 'processing':
    case 'purple': {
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

onMounted(() => {
  void loadTemplates();
  void loadCatalog();
});
</script>

<template>
  <div class="flex flex-col gap-4 p-5">
    <KmpPageHeader
      :badge="templates.length ? `${templates.length}` : undefined"
      :title="$t('page.platform.roleTemplates.title')"
    >
      <template #actions>
        <Space wrap>
          <Button type="primary" @click="openCreate">
            {{ $t('page.platform.roleTemplates.define') }}
          </Button>
          <Button :loading="loading" @click="loadTemplates">
            {{ $t('page.platform.roleTemplates.refresh') }}
          </Button>
        </Space>
      </template>
    </KmpPageHeader>

    <!-- 403 = 不是平台管理员（SD-3），绝不显示成"没有数据" -->
    <Alert
      v-if="loadError && loadError.kind === 'forbidden'"
      show-icon
      type="error"
      :description="$t('page.platform.roleTemplates.forbiddenTip')"
      :message="$t('page.platform.roleTemplates.forbidden')"
    />

    <template v-else>
      <Alert
        v-if="catalogFailed"
        show-icon
        type="warning"
        :message="$t('page.platform.roleTemplates.catalogFailed')"
      />

      <Alert
        v-if="loadError"
        show-icon
        type="error"
        :message="loadError.message"
      >
        <template #action>
          <Button size="small" @click="loadTemplates">
            {{ $t('page.platform.roleTemplates.retry') }}
          </Button>
        </template>
      </Alert>

      <Spin :spinning="loading">
        <Table
          class="kmp-table"
          :columns="columns"
          :data-source="templates"
          :pagination="false"
          :scroll="{ x: 1650 }"
          row-key="templateCode"
          size="small"
        >
          <template #emptyText>
            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              v-if="!loading && !loadError"
              :description="$t('page.platform.roleTemplates.empty')"
            />
          </template>

          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'templateCode'">
              <div class="kmp-tabular font-mono text-xs">
                {{ record.templateCode }}
              </div>
              <div
                v-if="record.description"
                class="text-muted-foreground text-xs"
              >
                {{ record.description }}
              </div>
            </template>

            <template v-else-if="column.key === 'roleCode'">
              <span class="kmp-tabular font-mono text-xs">
                {{ record.roleCode }}
              </span>
            </template>

            <template v-else-if="column.key === 'name'">
              <div class="font-semibold">{{ record.name }}</div>
            </template>

            <template v-else-if="column.key === 'tier'">
              <KmpStatusPill
                :label="resolveTierLabel(record.tier)"
                :tone="mapAntColorToTone(resolveTierColor(record.tier))"
              />
            </template>

            <template v-else-if="column.key === 'status'">
              <KmpStatusPill
                :label="resolveStatusLabel(record.status)"
                :tone="mapAntColorToTone(resolveStatusColor(record.status))"
              />
            </template>

            <template v-else-if="column.key === 'codeSet'">
              <Tag color="blue">
                {{ resolveCodeSetKindLabel(record.codeSetKind) }}
              </Tag>
              <Tooltip :title="record.codeSetSourceNote">
                <div class="text-muted-foreground mt-1 line-clamp-2 text-xs">
                  {{ record.codeSetSourceNote }}
                </div>
              </Tooltip>
            </template>

            <template v-else-if="column.key === 'source'">
              <KmpStatusPill
                :label="resolveSourceLabel(record.source)"
                :tone="mapAntColorToTone(resolveSourceColor(record.source))"
              />
            </template>

            <template v-else-if="column.key === 'flags'">
              <Space :size="4" wrap>
                <Tag :color="record.tenantUsable ? 'green' : 'default'">
                  {{ $t('page.platform.roleTemplates.flag.tenantUsable') }}
                  {{
                    record.tenantUsable
                      ? $t('page.platform.roleTemplates.flag.on')
                      : $t('page.platform.roleTemplates.flag.off')
                  }}
                </Tag>
                <Tag :color="record.tenantCustomizable ? 'green' : 'default'">
                  {{
                    $t('page.platform.roleTemplates.flag.tenantCustomizable')
                  }}
                  {{
                    record.tenantCustomizable
                      ? $t('page.platform.roleTemplates.flag.on')
                      : $t('page.platform.roleTemplates.flag.off')
                  }}
                </Tag>
                <Tag :color="record.isAssignable ? 'green' : 'default'">
                  {{ $t('page.platform.roleTemplates.flag.isAssignable') }}
                  {{
                    record.isAssignable
                      ? $t('page.platform.roleTemplates.flag.on')
                      : $t('page.platform.roleTemplates.flag.off')
                  }}
                </Tag>
              </Space>
            </template>

            <template v-else-if="column.key === 'permissions'">
              <!--
                列表里只给规模，不铺开全部码：一屏列几十个码会把表格撑爆，
                具体码集合在「修订」对话框里看（只读模板也能看到码）。
              -->
              <div
                v-if="record.permissions.length === 0"
                class="text-muted-foreground text-xs"
              >
                {{ $t('page.platform.roleTemplates.emptyPermissions') }}
              </div>
              <Tag v-else class="kmp-tabular" color="blue">
                {{
                  $t('page.platform.roleTemplates.permissionCount', {
                    count: record.permissions.length,
                  })
                }}
              </Tag>
            </template>

            <template v-else-if="column.key === 'actions'">
              <Space :size="0" wrap>
                <Button size="small" type="link" @click="openRevise(record)">
                  {{ $t('page.platform.roleTemplates.actions.revise') }}
                </Button>
                <Button
                  v-if="canRetireRoleTemplate(record)"
                  size="small"
                  type="link"
                  @click="openRetire(record)"
                >
                  {{ $t('page.platform.roleTemplates.actions.retire') }}
                </Button>
                <Button
                  v-if="canReviveRoleTemplate(record)"
                  size="small"
                  type="link"
                  @click="openRevive(record)"
                >
                  {{ $t('page.platform.roleTemplates.actions.revive') }}
                </Button>
              </Space>
            </template>
          </template>
        </Table>
      </Spin>
    </template>

    <!-- ── 定义 / 修订 ────────────────────────────────────────────── -->
    <RoleTemplateFormModal
      :catalog-failed="catalogFailed"
      :error-message="formError"
      :mode="formMode"
      :open="formOpen"
      :resources="catalog"
      :submitting="formSubmitting"
      :template="formTarget"
      @save="handleSave"
      @update:open="closeForm"
    />

    <!-- ── 退役（二次确认）──────────────────────────────────────── -->
    <Modal
      :confirm-loading="actionSubmitting"
      :ok-text="$t('page.platform.roleTemplates.retireOk')"
      :open="retireTarget !== null"
      :title="$t('page.platform.roleTemplates.retireTitle')"
      @cancel="
        retireTarget = null;
        actionError = null;
      "
      @ok="runRetire"
    >
      <p v-if="retireTarget" class="font-medium">
        {{ retireTarget.name }}（{{ retireTarget.templateCode }}）
      </p>
      <Alert
        class="my-3"
        show-icon
        type="warning"
        :message="$t('page.platform.roleTemplates.retireHint')"
      />
      <Alert
        v-if="actionError"
        class="mt-3"
        show-icon
        type="error"
        :message="actionError"
      />
    </Modal>

    <!-- ── 重启（二次确认）──────────────────────────────────────── -->
    <Modal
      :confirm-loading="actionSubmitting"
      :ok-text="$t('page.platform.roleTemplates.reviveOk')"
      :open="reviveTarget !== null"
      :title="$t('page.platform.roleTemplates.reviveTitle')"
      @cancel="
        reviveTarget = null;
        actionError = null;
      "
      @ok="runRevive"
    >
      <p v-if="reviveTarget" class="font-medium">
        {{ reviveTarget.name }}（{{ reviveTarget.templateCode }}）
      </p>
      <Alert
        class="my-3"
        show-icon
        type="info"
        :message="$t('page.platform.roleTemplates.reviveHint')"
      />
      <Alert
        v-if="actionError"
        class="mt-3"
        show-icon
        type="error"
        :message="actionError"
      />
    </Modal>
  </div>
</template>
