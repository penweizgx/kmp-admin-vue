<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type { RoleTemplateView } from '#/api/role';

import { computed, ref, watch } from 'vue';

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

import { adoptRoleTemplateApi, listRoleTemplatesApi } from '#/api/role';
import {
  describeAdoptResult,
  describeRoleActionError,
  evaluateAdoptAction,
  resolveAdoptionLabel,
} from '#/api/role-utils';

import RoleOriginTag from './role-origin-tag.vue';

/**
 * 采用角色模板（TC1，`POST /api/identity/roles/adopt-template`）
 *
 * 两条判定口径写死在纯函数里（`#/api/role-utils`），这里只负责渲染：
 *
 * 1. **按钮态看 `adoption`，不看 `adoptable`**：后端对"已采用"的模板仍然返回
 *    `adoptable = true`，因为重复采用是**幂等命中**（返回既有角色，不报错）。
 *    这是有意的语义，界面不要求后端改，自己按 `adoption` 置灰并说明原因。
 * 2. **`codeSetSourceNote` 必须显示**：`tpl.tenant-admin` 的码集合是
 *    「全部租户层码（随目录变化）」——一份明天就会变的清单。不显示它，
 *    租户会以为"总控给了我 34 个码"是固定的，然后在定制时做出错误判断。
 */
const props = defineProps<{
  /** 是否有 `identity:role:manage`（无则「采用」按钮置灰并说明）。 */
  canManage: boolean;
  open: boolean;
}>();

const emit = defineEmits<{
  /** 采用成功（新建或幂等命中都算），载荷是后端回执。 */
  adopted: [{ adopted: boolean; roleCode: string; roleId: string }];
  'update:open': [boolean];
}>();

const templates = ref<RoleTemplateView[]>([]);
const loading = ref(false);
const loadError = ref(false);
const adoptingCode = ref<null | string>(null);
/** 采用失败的原始原因（全局拦截器已弹过一次，这里留在弹窗里让用户能再看到）。 */
const actionError = ref<null | string>(null);

const columns = computed<TableColumnsType<RoleTemplateView>>(() => [
  {
    dataIndex: 'name',
    key: 'name',
    title: '模板',
    width: 260,
  },
  {
    dataIndex: 'codeSetSourceNote',
    key: 'codeSetSourceNote',
    title: '权限码集合',
    width: 240,
  },
  {
    dataIndex: 'adoption',
    key: 'adoption',
    title: '采用情况',
    width: 150,
  },
  {
    key: 'actions',
    title: '操作',
    width: 190,
  },
]);

async function load() {
  loading.value = true;
  loadError.value = false;
  actionError.value = null;
  try {
    templates.value = (await listRoleTemplatesApi()) ?? [];
  } catch {
    // 统一拦截器已经提示过，这里只把页面切成"加载失败 + 重试"，不白屏
    loadError.value = true;
    templates.value = [];
  } finally {
    loading.value = false;
  }
}

/** 打开时自动拉取模板清单（与资源页"进页面即加载"的口径一致）。 */
watch(
  () => props.open,
  (open) => {
    if (open) void load();
  },
);

function close() {
  emit('update:open', false);
}

function adoptState(row: RoleTemplateView) {
  return evaluateAdoptAction({
    adoption: row.adoption,
    adoptable: row.adoptable,
    adoptBlockedReason: row.adoptBlockedReason,
    templateRetired: row.templateRetired,
  });
}

/** 屏蔽原因：先看权限码，再看后端给的可读阻断原因。 */
function blockedReason(row: RoleTemplateView): string | undefined {
  if (!props.canManage) {
    return '无权限：采用模板需要 identity:role:manage 权限码';
  }
  return adoptState(row).reason;
}

async function adopt(row: RoleTemplateView) {
  if (adoptState(row).disabled || !props.canManage) return;
  adoptingCode.value = row.templateCode;
  actionError.value = null;
  try {
    const result = await adoptRoleTemplateApi({
      templateCode: row.templateCode,
    });
    message.success(describeAdoptResult(result.adopted, result.roleCode));
    // 采用情况变了（NOT_ADOPTED → ADOPTED_REF），重拉清单让按钮态跟着变
    await load();
    emit('adopted', {
      adopted: result.adopted,
      roleCode: result.roleCode,
      roleId: result.roleId,
    });
  } catch (error) {
    actionError.value = describeRoleActionError(error).message;
  } finally {
    adoptingCode.value = null;
  }
}

defineExpose({ reload: load });
</script>

<template>
  <Modal
    :footer="null"
    :open="open"
    :width="920"
    title="采用角色模板"
    @cancel="close"
  >
    <Alert
      class="mb-3"
      show-icon
      type="info"
      message="采用模板会建一个「引用自总控模板」的角色"
      description="这种角色不保存权限快照：有效权限每次请求从模板当前的码集合现算，因此资源目录新增权限码后会自动生效，租户不需要做任何事。重复采用同一个模板是幂等命中，只会返回既有角色。"
    />

    <Alert
      v-if="!canManage"
      class="mb-3"
      show-icon
      type="warning"
      message="无权限：采用模板需要 identity:role:manage 权限码"
    />

    <Alert
      v-if="actionError"
      class="mb-3"
      closable
      show-icon
      type="error"
      :message="actionError"
      @close="actionError = null"
    />

    <Alert
      v-if="loadError"
      class="mb-3"
      show-icon
      type="error"
      message="模板清单加载失败"
    >
      <template #action>
        <Button size="small" @click="load">重试</Button>
      </template>
    </Alert>

    <Spin :spinning="loading">
      <Table
        :columns="columns"
        :data-source="templates"
        :pagination="false"
        :row-key="(row: RoleTemplateView) => row.templateCode"
        size="small"
      >
        <template #emptyText>
          <Empty description="没有本租户可用的角色模板" />
        </template>

        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <div class="font-medium">{{ record.name }}</div>
            <div class="text-muted-foreground font-mono text-xs">
              {{ record.templateCode }} → {{ record.roleCode }}
            </div>
            <div
              v-if="record.description"
              class="text-muted-foreground text-xs"
            >
              {{ record.description }}
            </div>
            <Space class="mt-1" :size="4" wrap>
              <Tag v-if="!record.tenantCustomizable" color="purple">
                不可定制
              </Tag>
              <Tag v-else color="green">可定制</Tag>
              <Tag v-if="!record.isAssignable" color="default">任教派生</Tag>
              <Tag v-if="record.templateRetired" color="red">模板已退役</Tag>
            </Space>
          </template>

          <template v-else-if="column.key === 'codeSetSourceNote'">
            <!-- 码集合来源文案由后端下发，原样展示：它回答"这份清单明天会不会变" -->
            <div>{{ record.codeSetSourceNote }}</div>
            <div class="text-muted-foreground text-xs">
              当前 {{ record.permissions.length }} 个权限码
            </div>
          </template>

          <template v-else-if="column.key === 'adoption'">
            <div>{{ resolveAdoptionLabel(record.adoption) }}</div>
            <div
              v-if="record.conflictRoleCode"
              class="text-muted-foreground text-xs"
            >
              冲突角色 code：{{ record.conflictRoleCode }}
            </div>
          </template>

          <template v-else-if="column.key === 'actions'">
            <Tooltip :title="blockedReason(record)">
              <Button
                :disabled="adoptState(record).disabled || !canManage"
                :loading="adoptingCode === record.templateCode"
                size="small"
                type="primary"
                @click="adopt(record)"
              >
                {{ adoptState(record).text }}
              </Button>
            </Tooltip>
          </template>
        </template>

        <template #expandedRowRender="{ record }">
          <div class="text-muted-foreground mb-1 text-xs">模板声明的权限码</div>
          <Space :size="4" wrap>
            <Tag
              v-for="item in record.permissions"
              :key="item.permissionCode"
              :color="item.missingInCatalog ? 'red' : 'default'"
            >
              {{ item.nodeName }}
              <span class="font-mono">{{ item.permissionCode }}</span>
            </Tag>
          </Space>
          <!-- 模板的“权限”本身也要标出来源：判决式全集与固定清单是两种东西 -->
          <div class="text-muted-foreground mt-2 text-xs">
            来源：{{ record.codeSetSourceNote }}
          </div>
        </template>
      </Table>
    </Spin>

    <div class="text-muted-foreground mt-3 text-xs">
      提示：采用后的角色在角色目录里是「
      <RoleOriginTag origin="TEMPLATE_REF" :show-hint="false" />
      」，改它的权限码会转为「
      <RoleOriginTag origin="TEMPLATE_CUSTOMIZED" :show-hint="false" />
      」并不再跟随模板。
    </div>
  </Modal>
</template>
