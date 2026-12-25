<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type { RoleView } from '#/api/role';
import type { PermissionCatalogNode } from '#/api/role-utils';

import { computed, onMounted, ref } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Empty,
  message,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
} from 'antdv-next';

import { getPermissionResourcesApi } from '#/api/permission';
import { buildResourceTree } from '#/api/permission-utils';
import {
  getRoleApi,
  listRolesApi,
  restoreRoleTemplateApi,
  retireRoleApi,
  reviveRoleApi,
} from '#/api/role';
import {
  describeRoleActionError,
  evaluateRoleActions,
  resolveRoleStatusLabel,
  resolveTemplateStatusLabel,
} from '#/api/role-utils';
import { useRoleAccess } from '#/features/permission/useRoleAccess';
import { $t } from '#/locales';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import AdoptTemplateModal from './components/adopt-template-modal.vue';
import RoleOriginTag from './components/role-origin-tag.vue';
import RolePermissionPanel from './components/role-permission-panel.vue';

/** 角色管理（租户侧） */
defineOptions({ name: 'PermissionRolesPage' });

const { canManageRole, canReadRole } = useRoleAccess();

const roles = ref<RoleView[]>([]);
const loading = ref(false);
const loadError = ref(false);

/** 权限资源目录（租户层可绑定码），编辑器用它列出可勾选项。 */
const catalog = ref<PermissionCatalogNode[]>([]);
const catalogFailed = ref(false);

const detailOpen = ref(false);
const detailRole = ref<null | RoleView>(null);
const detailLoading = ref(false);

const adoptOpen = ref(false);

/** 退役 / 重启 / 恢复默认的确认框状态。 */
const retireTarget = ref<null | RoleView>(null);
const reviveTarget = ref<null | RoleView>(null);
const restoreTarget = ref<null | RoleView>(null);
const submitting = ref(false);
const restoreAck = ref(false);
/** 危险操作的失败原因（后端 400 + 业务码/信息，原样展示在确认框里）。 */
const modalError = ref<null | string>(null);

const columns = computed<TableColumnsType<RoleView>>(() => [
  {
    dataIndex: 'name',
    key: 'name',
    title: $t('page.permission.roles.column.name'),
  },
  {
    key: 'origin',
    title: $t('page.permission.roles.column.origin'),
    width: 150,
  },
  {
    key: 'effective',
    title: $t('page.permission.roles.column.effective'),
    width: 110,
  },
  { key: 'flags', title: $t('page.permission.roles.column.flags'), width: 170 },
  {
    key: 'status',
    title: $t('page.permission.roles.column.status'),
    width: 110,
  },
  {
    key: 'actions',
    title: $t('page.permission.roles.column.actions'),
    width: 300,
  },
]);

function actionsOf(role: RoleView) {
  return evaluateRoleActions({
    builtin: role.builtin,
    customizable: role.customizable,
    resourceOrigin: role.resourceOrigin,
    status: role.status,
    templateCode: role.templateCode,
    templateMissing: role.templateMissing,
  });
}

/** 置灰时也要说清原因：先讲权限码，再讲业务前置。 */
function denyReason(reason?: string): string | undefined {
  if (!canManageRole.value) {
    return $t('page.permission.roles.needManageCode');
  }
  return reason;
}

async function loadRoles(keepSelection = true) {
  if (!canReadRole.value) return;
  loading.value = true;
  loadError.value = false;
  try {
    roles.value = (await listRolesApi()) ?? [];
    // 详情面板可能开着：数据已被本次操作改变，回读一次保持与列表一致
    if (keepSelection && detailOpen.value && detailRole.value) {
      await loadDetail(detailRole.value.roleId);
    }
  } catch {
    // 统一拦截器已经弹过提示；这里只切到"加载失败 + 重试"，不白屏
    loadError.value = true;
    roles.value = [];
  } finally {
    loading.value = false;
  }
}

/**
 * 拉取权限资源目录（**平台级端点**，不带租户头）
 *
 * 失败不阻塞页面：角色自己的权限码照常展示，只是编辑器少了一份"目录里还有哪些码"。
 */
async function loadCatalog() {
  try {
    // 清单接口是**扁平数组**，编辑器要按"顶层目录"分组 ⇒ 先用既有的纯函数组树
    catalog.value = buildResourceTree(
      (await getPermissionResourcesApi()) ?? [],
    ) as unknown as PermissionCatalogNode[];
    catalogFailed.value = false;
  } catch {
    catalogFailed.value = true;
    catalog.value = [];
  }
}

async function loadDetail(roleId: string) {
  detailLoading.value = true;
  try {
    const fresh = await getRoleApi(roleId);
    detailRole.value = fresh;
    return fresh;
  } catch (error) {
    const described = describeRoleActionError(error);
    message.error(described.message);
    return undefined;
  } finally {
    detailLoading.value = false;
  }
}

async function openDetail(role: RoleView) {
  detailRole.value = role;
  detailOpen.value = true;
  await loadDetail(role.roleId);
}

function closeDetail() {
  detailOpen.value = false;
  detailRole.value = null;
}

/** 权限码已变更：列表与详情都要重拉（有效权限 / 来源态 / 差异都会变）。 */
async function onResourcesChanged() {
  await loadRoles();
  message.success($t('page.permission.roles.success.change'));
}

/** 三个危险操作的共同收尾：成功关闭并刷新，失败把后端原因留在确认框里。 */
async function runDangerAction(
  target: null | RoleView,
  action: (roleId: string) => Promise<unknown>,
  clear: () => void,
  successText: string,
) {
  if (!target) return;
  submitting.value = true;
  modalError.value = null;
  try {
    await action(target.roleId);
    clear();
    message.success(successText);
    await loadRoles();
  } catch (error) {
    modalError.value = describeRoleActionError(error).message;
  } finally {
    submitting.value = false;
  }
}

function openRetire(role: RoleView) {
  modalError.value = null;
  retireTarget.value = role;
}

function openRevive(role: RoleView) {
  modalError.value = null;
  reviveTarget.value = role;
}

function openRestore(role: RoleView) {
  modalError.value = null;
  restoreAck.value = false;
  restoreTarget.value = role;
}

const onAdopted = async () => {
  adoptOpen.value = false;
  await loadRoles(false);
};

onMounted(() => {
  if (!canReadRole.value) return;
  void loadRoles(false);
  void loadCatalog();
});
</script>

<template>
  <div class="flex flex-col gap-4 p-5">
    <KmpPageHeader
      :badge="canReadRole ? `${roles.length}` : undefined"
      :title="$t('page.permission.roles.title')"
    >
      <template #actions>
        <Space wrap>
          <Tooltip
            :title="
              canManageRole
                ? undefined
                : $t('page.permission.roles.needManageCode')
            "
          >
            <Button
              :disabled="!canManageRole"
              type="primary"
              @click="adoptOpen = true"
            >
              {{ $t('page.permission.roles.adoptTemplate') }}
            </Button>
          </Tooltip>
          <Button
            :disabled="!canReadRole"
            :loading="loading"
            @click="loadRoles()"
          >
            {{ $t('page.permission.roles.refresh') }}
          </Button>
        </Space>
      </template>
    </KmpPageHeader>

    <!-- 无读权限：不发请求、明确提示，而不是把 403 显示成"没有角色" -->
    <Alert
      v-if="!canReadRole"
      show-icon
      type="error"
      :description="$t('page.permission.roles.noReadPermissionTip')"
      :title="$t('page.permission.roles.noReadPermission')"
    />

    <template v-else>
      <Alert
        v-if="!canManageRole"
        show-icon
        type="info"
        :message="$t('page.permission.roles.readonly')"
      />

      <Alert
        v-if="catalogFailed"
        show-icon
        type="warning"
        :message="$t('page.permission.roles.catalogFailed')"
      />

      <Alert
        v-if="loadError"
        show-icon
        type="error"
        :message="$t('page.permission.roles.loadFailed')"
      >
        <template #action>
          <Button size="small" @click="loadRoles(false)">
            {{ $t('page.permission.roles.retry') }}
          </Button>
        </template>
      </Alert>

      <Spin :spinning="loading">
        <Table
          class="kmp-table"
          :columns="columns"
          :data-source="roles"
          :pagination="false"
          :scroll="{ x: 1000 }"
          row-key="roleId"
          size="small"
        >
          <template #emptyText>
            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              v-if="!loading && !loadError"
              :description="
                $t(
                  canManageRole
                    ? 'page.permission.roles.emptyManage'
                    : 'page.permission.roles.empty',
                )
              "
            />
          </template>

          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <div class="font-medium">{{ record.name }}</div>
              <div class="kmp-tabular text-muted-foreground font-mono text-xs">
                {{ record.roleCode }}
              </div>
              <div v-if="record.templateMissing" class="text-xs text-red-500">
                {{ $t('page.permission.roles.templateMissingTag') }}
              </div>
            </template>

            <template v-else-if="column.key === 'origin'">
              <RoleOriginTag :origin="record.resourceOrigin" />
              <div
                v-if="record.templateCode"
                class="kmp-tabular text-muted-foreground font-mono text-xs"
              >
                {{ record.templateCode }}
                <span v-if="record.templateStatus">
                  （{{ resolveTemplateStatusLabel(record.templateStatus) }}）
                </span>
              </div>
            </template>

            <template v-else-if="column.key === 'effective'">
              <!-- 永远用有效权限计数：引用态下 localResourceCodes 通常是空集 -->
              <Tooltip :title="record.effectiveCodeSourceNote">
                <Tag class="kmp-tabular" color="blue">
                  {{
                    $t('page.permission.roles.effectiveCount', {
                      count: record.effectiveResourceCodes.length,
                    })
                  }}
                </Tag>
              </Tooltip>
            </template>

            <template v-else-if="column.key === 'flags'">
              <Space :size="4" wrap>
                <Tag v-if="record.builtin" color="geekblue">
                  {{ $t('page.permission.roles.builtin') }}
                </Tag>
                <Tag v-if="!record.customizable" color="purple">
                  {{ $t('page.permission.roles.notCustomizable') }}
                </Tag>
                <Tag v-if="!record.isAssignable" color="default">
                  {{ $t('page.permission.roles.derived') }}
                </Tag>
                <span
                  v-if="
                    record.builtin && record.customizable && record.isAssignable
                  "
                  class="text-muted-foreground text-xs"
                >
                  —
                </span>
              </Space>
            </template>

            <template v-else-if="column.key === 'status'">
              <KmpStatusPill
                :label="resolveRoleStatusLabel(record.status)"
                :tone="record.status === 'ACTIVE' ? 'success' : 'neutral'"
              />
            </template>

            <template v-else-if="column.key === 'actions'">
              <Space :size="0" wrap>
                <Button size="small" type="link" @click="openDetail(record)">
                  {{ $t('page.permission.roles.detail') }}
                </Button>
                <Tooltip
                  :title="denyReason(actionsOf(record).restoreTemplate.reason)"
                >
                  <Button
                    v-if="record.resourceOrigin === 'TEMPLATE_CUSTOMIZED'"
                    :disabled="
                      !actionsOf(record).restoreTemplate.allowed ||
                      !canManageRole
                    "
                    size="small"
                    type="link"
                    @click="openRestore(record)"
                  >
                    {{ $t('page.permission.roles.restore') }}
                  </Button>
                </Tooltip>
                <Tooltip :title="denyReason(actionsOf(record).retire.reason)">
                  <Button
                    v-if="record.status === 'ACTIVE'"
                    :disabled="
                      !actionsOf(record).retire.allowed || !canManageRole
                    "
                    size="small"
                    type="link"
                    @click="openRetire(record)"
                  >
                    {{ $t('page.permission.roles.retire') }}
                  </Button>
                </Tooltip>
                <Tooltip :title="denyReason(actionsOf(record).revive.reason)">
                  <Button
                    v-if="record.status === 'RETIRED'"
                    :disabled="!canManageRole"
                    size="small"
                    type="link"
                    @click="openRevive(record)"
                  >
                    {{ $t('page.permission.roles.revive') }}
                  </Button>
                </Tooltip>
              </Space>
            </template>
          </template>
        </Table>
      </Spin>
    </template>

    <!-- ── 详情 / 权限面板 ─────────────────────────────────────────── -->
    <Drawer
      v-model:open="detailOpen"
      :title="$t('page.permission.roles.detailTitle')"
      :size="860"
      @close="closeDetail"
    >
      <RolePermissionPanel
        :catalog="catalog"
        :can-manage="canManageRole"
        :loading="detailLoading"
        :role="detailRole"
        @changed="onResourcesChanged"
        @restore="openRestore"
        @retire="openRetire"
        @revive="openRevive"
      />
    </Drawer>

    <!-- ── 采用模板 ────────────────────────────────────────────────── -->
    <AdoptTemplateModal
      v-model:open="adoptOpen"
      :can-manage="canManageRole"
      @adopted="onAdopted"
    />

    <!-- ── 恢复为总控默认（危险：会清空本地定制）────────────────────── -->
    <Modal
      :confirm-loading="submitting"
      :ok-button-props="{ disabled: !restoreAck }"
      :ok-text="$t('page.permission.roles.restoreOk')"
      :open="restoreTarget !== null"
      :title="$t('page.permission.roles.restoreTitle')"
      @cancel="restoreTarget = null"
      @ok="
        runDangerAction(
          restoreTarget,
          restoreRoleTemplateApi,
          () => (restoreTarget = null),
          $t('page.permission.roles.success.restore'),
        )
      "
    >
      <p v-if="restoreTarget" class="font-medium">
        {{ restoreTarget.name }}（{{ restoreTarget.roleCode }}）
      </p>
      <Alert
        class="my-3"
        show-icon
        type="warning"
        :message="$t('page.permission.roles.restoreWarning')"
        :description="$t('page.permission.roles.restoreHint')"
      />
      <ul class="text-muted-foreground list-disc pl-5 text-xs">
        <li>{{ $t('page.permission.roles.restoreGainOnly') }}</li>
        <li>{{ $t('page.permission.roles.restoreDiscard') }}</li>
        <li>{{ $t('page.permission.roles.restoreLocal') }}</li>
      </ul>
      <Alert
        v-if="modalError"
        class="mt-3"
        show-icon
        type="error"
        :message="modalError"
      />
      <Checkbox v-model:checked="restoreAck" class="mt-3">
        {{ $t('page.permission.roles.restoreAck') }}
      </Checkbox>
    </Modal>

    <!-- ── 退役 ────────────────────────────────────────────────────── -->
    <Modal
      :confirm-loading="submitting"
      :ok-text="$t('page.permission.roles.retireOk')"
      :open="retireTarget !== null"
      :title="$t('page.permission.roles.retireTitle')"
      @cancel="retireTarget = null"
      @ok="
        runDangerAction(
          retireTarget,
          retireRoleApi,
          () => (retireTarget = null),
          $t('page.permission.roles.success.retire'),
        )
      "
    >
      <p v-if="retireTarget" class="font-medium">
        {{ retireTarget.name }}（{{ retireTarget.roleCode }}）
      </p>
      <Alert
        class="my-3"
        show-icon
        type="warning"
        :message="$t('page.permission.roles.retireHint')"
        :description="$t('page.permission.roles.retireGuard')"
      />
      <ul class="text-muted-foreground list-disc pl-5 text-xs">
        <li>{{ $t('page.permission.roles.retireNoRevive') }}</li>
      </ul>
      <!-- 后端拒绝的原因（内置角色 / 仍有 N 个生效授予）原样显示，不吞掉 -->
      <Alert
        v-if="modalError"
        class="mt-3"
        show-icon
        type="error"
        :message="modalError"
      />
    </Modal>

    <!-- ── 重启 ────────────────────────────────────────────────────── -->
    <Modal
      :confirm-loading="submitting"
      :ok-text="$t('page.permission.roles.reviveOk')"
      :open="reviveTarget !== null"
      :title="$t('page.permission.roles.reviveTitle')"
      @cancel="reviveTarget = null"
      @ok="
        runDangerAction(
          reviveTarget,
          reviveRoleApi,
          () => (reviveTarget = null),
          $t('page.permission.roles.success.revive'),
        )
      "
    >
      <p v-if="reviveTarget" class="font-medium">
        {{ reviveTarget.name }}（{{ reviveTarget.roleCode }}）
      </p>
      <Alert
        class="my-3"
        show-icon
        type="info"
        :message="$t('page.permission.roles.reviveHint')"
      />
      <Alert
        v-if="modalError"
        class="mt-3"
        show-icon
        type="error"
        :message="modalError"
      />
    </Modal>
  </div>
</template>
