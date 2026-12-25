<script lang="ts" setup>
import type { RoleView } from '#/api/role';
import type { PermissionCatalogNode, PermissionOption } from '#/api/role-utils';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  CheckboxGroup,
  Descriptions,
  DescriptionsItem,
  Divider,
  Empty,
  Modal,
  Space,
  Spin,
  Tag,
  Tooltip,
} from 'antdv-next';

import { changeRoleResourcesApi } from '#/api/role';
import {
  buildPermissionOptions,
  describeRoleActionError,
  describeTemplateDiff,
  evaluateRoleActions,
  explainRolePermissions,
  groupPermissionOptions,
  hasTemplateReference,
  isTemplateDiffEmpty,
  normalizeTemplateDiff,
  resolveRoleOriginDescription,
  resolveRoleStatusLabel,
  resolveTemplateStatusLabel,
} from '#/api/role-utils';

/**
 * 角色详情 / 权限面板
 *
 * ## 三态的呈现差异（本组件存在的理由）
 *
 * | 来源状态 | 面板顶部 | 权限码 | 编辑 |
 * |---|---|---|---|
 * | 引用自总控模板 | 广告知「权限跟随总控模板，随目录变化自动生效」+ 写清"本地无快照" | **有效权限**（主）+ 本地事实（辅） | **先弹"脱离模板"确认**，确认后才可编辑；提交时带 `confirmDetachFromTemplate: true` |
 * | 已本地定制 | 告警「不再跟随模板」+ 与模板的差异（多了哪些、少了哪些） | 有效权限＝本地码 | 直接可编辑 |
 * | 自建角色 | 提示「与总控模板无关」 | 有效权限＝本地码 | 直接可编辑 |
 *
 * 另外两种**压过上述三态**的情形：`templateMissing`（fail-closed，权限解析为空）
 * 与已退役（不参与解析）——它们改变的是"这份有效权限算不算数"，必须显眼。
 *
 * ## 编辑的起点是**有效权限**，不是 `localResourceCodes`
 *
 * 后端是全量替换语义。引用态角色的本地码通常是空集，若从本地码起编辑，
 * 用户一按保存就会把角色的全部权限抹掉。因此编辑器一律以 `effectiveResourceCodes` 为初始勾选，
 * 让"改权限"从"现在的权限"出发。
 */
const props = defineProps<{
  /** 本租户全部可绑定权限码（来自 `GET /api/permission-resources`，租户层）。 */
  catalog: PermissionCatalogNode[];
  /** 是否有 `identity:role:manage`。 */
  canManage: boolean;
  loading: boolean;
  role: null | RoleView;
}>();

const emit = defineEmits<{
  /** 权限码已成功变更：父级应重拉角色目录与详情。 */
  changed: [];
  /** 请求父级打开"恢复为总控默认"确认框（危险操作统一在页面层做二次确认）。 */
  restore: [RoleView];
  /** 请求父级打开"退役"确认框。 */
  retire: [RoleView];
  /** 请求父级打开"重启"确认框。 */
  revive: [RoleView];
}>();

const editing = ref(false);
const saving = ref(false);
const selectedCodes = ref<string[]>([]);
/** 引用态角色已完成"脱离模板"的显式确认（保存时随请求一起发）。 */
const detachConfirmed = ref(false);
const detachModalOpen = ref(false);
const detachAck = ref(false);
const actionError = ref<null | string>(null);

const roleId = computed(() => props.role?.roleId ?? '');

/** 换角色 / 数据刷新后退出编辑态：编辑态带着上一个角色的勾选最危险。 */
watch(
  () =>
    [roleId.value, props.role?.resourceOrigin, props.role?.status].join('|'),
  () => {
    editing.value = false;
    saving.value = false;
    detachConfirmed.value = false;
    detachModalOpen.value = false;
    detachAck.value = false;
    actionError.value = null;
    selectedCodes.value = [...(props.role?.effectiveResourceCodes ?? [])];
  },
  { immediate: true },
);

const explanation = computed(() =>
  props.role
    ? explainRolePermissions({
        effectiveCodeSource: props.role.effectiveCodeSource,
        effectiveCodeSourceNote: props.role.effectiveCodeSourceNote,
        effectiveResourceCodes: props.role.effectiveResourceCodes,
        localResourceCodes: props.role.localResourceCodes,
        resourceOrigin: props.role.resourceOrigin,
        retiredNote: props.role.retiredNote,
        status: props.role.status,
        templateCode: props.role.templateCode,
        templateMissing: props.role.templateMissing,
        templateStatus: props.role.templateStatus,
      })
    : null,
);

const actions = computed(() =>
  props.role
    ? evaluateRoleActions({
        builtin: props.role.builtin,
        customizable: props.role.customizable,
        resourceOrigin: props.role.resourceOrigin,
        status: props.role.status,
        templateCode: props.role.templateCode,
        templateMissing: props.role.templateMissing,
      })
    : null,
);

function denyReason(reason?: string): string | undefined {
  if (!props.canManage) {
    return '无权限：修改角色需要 identity:role:manage 权限码';
  }
  return reason;
}

/** 后端下发的展示信息（码 → 功能名 / 分组）——用它把码渲染成人话。 */
const displayByCode = computed(() => {
  const map = new Map<string, PermissionOption>();
  for (const option of buildPermissionOptions({
    catalog: [],
    rolePermissions: props.role?.permissions ?? [],
    selected: [],
  })) {
    map.set(option.value, option);
  }
  // 目录里的名字作为补充（本地码里可能有模板已移除但目录仍在的码）
  for (const option of buildPermissionOptions({
    catalog: props.catalog,
    rolePermissions: [],
    selected: [],
  })) {
    if (!map.has(option.value)) map.set(option.value, option);
  }
  return map;
});

/** 代码 → 展示项（查不到就按"不在资源目录内"渲染，不静默丢弃）。 */
function describeCode(code: string): PermissionOption {
  return (
    displayByCode.value.get(code) ?? {
      group: '不在资源目录内',
      label: code,
      missingInCatalog: true,
      value: code,
    }
  );
}

/** **有效权限**的分组渲染（引用态下这才是"角色能做什么"的答案）。 */
const effectiveGroups = computed(() =>
  groupPermissionOptions(
    (props.role?.effectiveResourceCodes ?? []).map((code) =>
      describeCode(code),
    ),
  ),
);

/** 本地码的分组渲染（与有效权限**必须同时展示**）。 */
const localGroups = computed(() =>
  groupPermissionOptions(
    (props.role?.localResourceCodes ?? []).map((code) => describeCode(code)),
  ),
);

/** 编辑器里的全部可勾选项：目录 ∪ 角色已有码 ∪ 当前勾选。 */
const editOptions = computed(() =>
  buildPermissionOptions({
    catalog: props.catalog,
    rolePermissions: props.role?.permissions ?? [],
    selected: [
      ...selectedCodes.value,
      ...(props.role?.localResourceCodes ?? []),
    ],
  }),
);
const editGroups = computed(() => groupPermissionOptions(editOptions.value));

const templateDiff = computed(() =>
  normalizeTemplateDiff(props.role?.templateDiff),
);
const showDiff = computed(
  () =>
    hasTemplateReference(props.role?.resourceOrigin) &&
    !isTemplateDiffEmpty(templateDiff.value),
);
const diffSummary = computed(() => describeTemplateDiff(templateDiff.value));

/** 差异标签文案：把"比模板少 N 个"收进一个短表达式，避免模板里出现超长行。 */
const diffRemovedLabel = computed(
  () => `比模板少（${templateDiff.value.removed.length}）`,
);

/** 本次保存会不会让角色脱离模板。 */
const willDetach = computed(
  () => props.role?.resourceOrigin === 'TEMPLATE_REF',
);

function startEdit() {
  if (!props.role || !actions.value) return;
  actionError.value = null;
  selectedCodes.value = [...props.role.effectiveResourceCodes];
  if (willDetach.value) {
    // 「编辑前」就要显式确认：确认之后才让用户进入可编辑状态
    detachAck.value = false;
    detachModalOpen.value = true;
    return;
  }
  editing.value = true;
}

function confirmDetach() {
  detachConfirmed.value = true;
  detachModalOpen.value = false;
  editing.value = true;
}

function cancelEdit() {
  editing.value = false;
  detachConfirmed.value = false;
  selectedCodes.value = [...(props.role?.effectiveResourceCodes ?? [])];
}

async function save() {
  if (!props.role) return;
  saving.value = true;
  actionError.value = null;
  try {
    await changeRoleResourcesApi(props.role.roleId, {
      // 引用态必须显式带上确认参数，否则后端 400 + 90008（fail-closed）
      confirmDetachFromTemplate: willDetach.value && detachConfirmed.value,
      localResourceCodes: [...selectedCodes.value],
    });
    editing.value = false;
    detachConfirmed.value = false;
    emit('changed');
  } catch (error) {
    actionError.value = describeRoleActionError(error).message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Spin :spinning="loading">
    <Empty v-if="!role" description="请选择左侧的一个角色" />

    <div v-else class="space-y-3">
      <!-- ── 顶部的来源状态告警：三态在这里分道扬镳 ───────────────────── -->
      <Alert
        v-if="explanation"
        show-icon
        :description="explanation.alert.description"
        :message="explanation.alert.title"
        :type="explanation.alert.type"
      />

      <!-- 回到跟随模板的入口就放在告警下面（它是"定制态"的下一个动作） -->
      <div v-if="actions" class="flex flex-wrap gap-2">
        <Tooltip :title="denyReason(actions.changeResources.reason)">
          <Button
            :disabled="
              editing || !actions.changeResources.allowed || !canManage
            "
            type="primary"
            @click="startEdit"
          >
            编辑权限码
          </Button>
        </Tooltip>
        <Tooltip :title="denyReason(actions.restoreTemplate.reason)">
          <Button
            danger
            :disabled="!actions.restoreTemplate.allowed || !canManage"
            @click="emit('restore', role)"
          >
            恢复为总控默认
          </Button>
        </Tooltip>
        <Tooltip :title="denyReason(actions.retire.reason)">
          <Button
            :disabled="!actions.retire.allowed || !canManage"
            @click="emit('retire', role)"
          >
            退役
          </Button>
        </Tooltip>
        <Tooltip :title="denyReason(actions.revive.reason)">
          <Button
            :disabled="!actions.revive.allowed || !canManage"
            @click="emit('revive', role)"
          >
            重启
          </Button>
        </Tooltip>
        <Button v-if="editing" @click="cancelEdit">取消编辑</Button>
      </div>

      <Alert
        v-if="actionError"
        closable
        show-icon
        type="error"
        :message="actionError"
        @close="actionError = null"
      />

      <!-- ── 基本信息 ──────────────────────────────────────────────── -->
      <Descriptions bordered :column="2" size="small" title="角色信息">
        <DescriptionsItem label="名称">{{ role.name }}</DescriptionsItem>
        <DescriptionsItem label="角色 code">
          <span class="font-mono">{{ role.roleCode }}</span>
        </DescriptionsItem>
        <DescriptionsItem label="来源状态">
          <div>{{ resolveRoleOriginDescription(role.resourceOrigin) }}</div>
        </DescriptionsItem>
        <DescriptionsItem label="状态">
          {{ resolveRoleStatusLabel(role.status) }}
          <span class="text-muted-foreground">（{{ role.status }}）</span>
        </DescriptionsItem>
        <DescriptionsItem label="内置">
          {{ role.builtin ? '是（本体不可退役/改 code）' : '否' }}
        </DescriptionsItem>
        <DescriptionsItem label="可定制">
          {{ role.customizable ? '是' : '否（权限来自模板声明）' }}
        </DescriptionsItem>
        <DescriptionsItem label="引用模板">
          <template v-if="role.templateCode">
            <span class="font-mono">{{ role.templateCode }}</span>
            <span class="text-muted-foreground">
              （{{ resolveTemplateStatusLabel(role.templateStatus) }}）
            </span>
          </template>
          <span v-else class="text-muted-foreground">无（自建角色）</span>
        </DescriptionsItem>
        <DescriptionsItem label="角色 id">
          <span class="font-mono">{{ role.roleId }}</span>
        </DescriptionsItem>
      </Descriptions>

      <!-- ── 有效权限：永远是主视图 ─────────────────────────────────── -->
      <Divider title-placement="left">有效权限</Divider>
      <div class="text-muted-foreground mb-2 text-xs">
        {{ explanation?.effectiveSummary }}
      </div>

      <Alert
        v-if="explanation?.emptyReason"
        show-icon
        type="warning"
        :message="explanation.emptyReason"
      />

      <Empty
        v-else-if="role.effectiveResourceCodes.length === 0"
        description="没有有效权限码"
      />

      <div v-else class="space-y-2">
        <div v-for="group in effectiveGroups" :key="group.group">
          <div class="text-muted-foreground text-xs">{{ group.group }}</div>
          <Space :size="4" wrap>
            <Tooltip
              v-for="option in group.options"
              :key="option.value"
              :title="option.value"
            >
              <Tag :color="option.missingInCatalog ? 'red' : 'default'">
                {{ option.label }}
                <span
                  v-if="option.missingInCatalog"
                  class="text-muted-foreground"
                >
                  （不在资源目录内）
                </span>
              </Tag>
            </Tooltip>
          </Space>
        </div>
      </div>

      <!-- ── 本地权限码：与有效权限同时展示，避免"没权限"的误读 ───────── -->
      <Divider title-placement="left">本地权限码</Divider>
      <div class="text-muted-foreground mb-2 text-xs">
        {{ explanation?.localSummary }}
      </div>
      <div v-if="role.localResourceCodes.length > 0" class="space-y-2">
        <div v-for="group in localGroups" :key="group.group">
          <div class="text-muted-foreground text-xs">{{ group.group }}</div>
          <Space :size="4" wrap>
            <Tooltip
              v-for="option in group.options"
              :key="option.value"
              :title="option.value"
            >
              <Tag :color="option.missingInCatalog ? 'red' : 'default'">
                {{ option.label }}
              </Tag>
            </Tooltip>
          </Space>
        </div>
      </div>
      <div v-else class="text-muted-foreground text-xs">
        本地无权限码（引用态角色的权限不落库）。
      </div>

      <!-- ── 与模板的差异：只有定制态才会有 ─────────────────────────── -->
      <template v-if="showDiff">
        <Divider title-placement="left">与总控模板的差异</Divider>
        <div class="text-muted-foreground mb-2 text-xs">{{ diffSummary }}</div>
        <div class="space-y-2">
          <div>
            <Tag color="green">比模板多（{{ templateDiff.added.length }}）</Tag>
            <Space v-if="templateDiff.added.length > 0" :size="4" wrap>
              <Tag v-for="code in templateDiff.added" :key="code">
                {{ describeCode(code).label }}
              </Tag>
            </Space>
            <span v-else class="text-muted-foreground text-xs">无</span>
          </div>
          <div>
            <Tag color="volcano">{{ diffRemovedLabel }}</Tag>
            <Space v-if="templateDiff.removed.length > 0" :size="4" wrap>
              <Tag v-for="code in templateDiff.removed" :key="code">
                {{ describeCode(code).label }}
              </Tag>
            </Space>
            <span v-else class="text-muted-foreground text-xs">无</span>
          </div>
        </div>
      </template>

      <!-- ── 编辑本地权限码 ────────────────────────────────────────── -->
      <template v-if="editing">
        <Divider title-placement="left">编辑权限码（全量替换）</Divider>
        <Alert
          v-if="willDetach"
          class="mb-2"
          show-icon
          type="warning"
          message="本次保存会让该角色脱离总控模板"
          description="保存后该角色转为「已本地定制」：权限取自这份本地清单，此后模板新增的权限码不会再自动到达。"
        />
        <Alert
          v-else
          class="mb-2"
          show-icon
          type="info"
          message="保存是全量替换：清单里没有的码会被移除"
          description="初始勾选是当前的「有效权限」，没有改动时不必保存。"
        />
        <div class="text-muted-foreground mb-2 text-xs">
          已选 {{ selectedCodes.length }} 项；资源目录里可用
          {{ editOptions.length }} 项。
        </div>
        <!--
          ⚠️ 整个编辑区**只能有一个** CheckboxGroup，分组标题是它内部的普通子节点。

          原因：antdv-next 1.5.2 的 `CheckboxGroup.toggleOption` 会用**本组自己**的
          `registeredValues` 过滤整个 v-model 数组（
          `newValue.filter((val) => registeredValues.value.includes(val))`）。
          每个分组各渲染一个 CheckboxGroup 共用 `selectedCodes` 时，
          勾 A 组会把 B/C 组的已选码静默丢掉——即"勾一个，别的自己取消"。
        -->
        <div class="space-y-3">
          <CheckboxGroup v-model:value="selectedCodes">
            <div v-for="group in editGroups" :key="group.group">
              <div class="mb-1 text-xs font-medium">{{ group.group }}</div>
              <Space :size="4" wrap>
                <Checkbox
                  v-for="option in group.options"
                  :key="option.value"
                  :value="option.value"
                >
                  <Tooltip :title="option.value">
                    <span>{{ option.label }}</span>
                  </Tooltip>
                  <Tag v-if="option.missingInCatalog" class="ml-1" color="red">
                    不在资源目录内
                  </Tag>
                </Checkbox>
              </Space>
            </div>
          </CheckboxGroup>
        </div>
        <div class="mt-3">
          <Space>
            <Button :loading="saving" type="primary" @click="save">
              保存权限码
            </Button>
            <Button :disabled="saving" @click="cancelEdit">取消</Button>
          </Space>
        </div>
      </template>
    </div>

    <!-- ── 「脱离模板」显式确认：编辑**之前**必须过这一关 ─────────────── -->
    <Modal
      cancel-text="暂不修改"
      :ok-button-props="{ disabled: !detachAck }"
      ok-text="确认脱离模板并编辑权限"
      :open="detachModalOpen"
      title="脱离总控模板确认"
      @cancel="detachModalOpen = false"
      @ok="confirmDetach"
    >
      <p class="font-medium">
        {{ role?.name }}（{{ role?.roleCode }}）当前是「引用自总控模板」。
      </p>
      <Alert
        class="my-3"
        show-icon
        type="warning"
        message="保存后该角色将转为「已本地定制」"
        description="此后该角色不再自动获得新增权限码：资源目录新增的权限码不会到达它，权限完全由本租户的本地清单决定。"
      />
      <ul class="text-muted-foreground list-disc pl-5 text-xs">
        <li>
          有效权限会从"模板当前码集合"改为"本地清单"，两者按全量替换语义保存；
        </li>
        <li>想回到跟随状态，可用「恢复为总控默认」（会丢弃本地定制）；</li>
        <li>
          内置角色还有一处保护：不得移除模板声明的保留权限码（例如
          identity:role:manage），否则本租户会没有人能再发权限。
        </li>
      </ul>
      <Checkbox v-model:checked="detachAck" class="mt-3">
        我已了解：此后该角色不再自动获得新增权限码
      </Checkbox>
    </Modal>
  </Spin>
</template>
