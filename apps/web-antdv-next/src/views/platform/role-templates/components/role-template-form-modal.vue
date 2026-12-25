<script lang="ts" setup>
import type { FormInstance } from 'antdv-next';

import type { RoleTemplateFormState } from '../role-template-utils';

import type { PermissionResource } from '#/api/permission-utils';
import type {
  DefinePlatformRoleTemplateRequest,
  PlatformRoleTemplateTier,
  PlatformRoleTemplateView,
  RevisePlatformRoleTemplateRequest,
} from '#/api/platform';

import { computed, reactive, ref, watch } from 'vue';

import { $t } from '@vben/locales';

import {
  Alert,
  Button,
  Checkbox,
  CheckboxGroup,
  Form,
  FormItem,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
} from 'antdv-next';

import {
  buildDefinePayload,
  buildRevisePayload,
  buildTierCodeOptions,
  createReviseFormState,
  createRoleTemplateFormState,
  groupRoleTemplateCodeOptions,
  isCodeSetEditable,
  isSameCodeSet,
  resolveCodeSetKindLabel,
} from '../role-template-utils';

/**
 * 基础角色 定义 / 修订 弹窗
 *
 * ## 三种"码集合"处置（后端全量替换语义下最容易误删权限的地方）
 *
 * 1. 定义：固定 `codeSetKind = EXPLICIT`（手工定义只能显式清单，只读展示），
 *    可勾选与 `tier` 同层的权限码；`retainedCodes` 传空数组（本版本无保留码 UI）。
 * 2. 修订 + 可编辑（`MANUAL` + `EXPLICIT`）：只有**真的改了**才提交 `resourceCodes`，
 *    没改传 `null` 表示"后端保留原值"——绝不传空数组。
 * 3. 修订 + 只读（`BUILTIN` 或 `ALL_TENANT_CODES`）：码集合禁用并说明原因，
 *    `resourceCodes` / `retainedCodes` 都传 `null`。
 *
 * `tier` 切换会清空已选码：跨层码后端必拒（同层校验），留着只会让用户提交后才发现。
 */
defineOptions({ name: 'PlatformRoleTemplateFormModal' });

const props = defineProps<{
  /** 权限资源目录加载失败：仍允许"不选码"提交，但必须提示 */
  catalogFailed: boolean;
  /** 提交失败原因（父级调用接口后回填，留在弹窗内） */
  errorMessage: null | string;
  mode: 'create' | 'revise';
  open: boolean;
  /** 权限资源目录（**扁平**数组，按 `parentCode` 上溯分组） */
  resources: PermissionResource[];
  submitting: boolean;
  /** 修订时的目标行（定义时传 null） */
  template: null | PlatformRoleTemplateView;
}>();

const emit = defineEmits<{
  'update:open': [boolean];
  save: [
    payload:
      | DefinePlatformRoleTemplateRequest
      | RevisePlatformRoleTemplateRequest,
  ];
}>();

const formRef = ref<FormInstance | null>(null);
const form = reactive<RoleTemplateFormState>(createRoleTemplateFormState());

const isRevise = computed(() => props.mode === 'revise');

/** 修订时码集合是否可改：只有「手工定义 + 显式清单」可改 */
const codeSetEditable = computed(() =>
  isRevise.value && props.template ? isCodeSetEditable(props.template) : true,
);

/** 修订时用户是否真的动了码集合（没动就不提交，避免全量替换误删） */
const codeSetChanged = computed(() =>
  isRevise.value && props.template
    ? !isSameCodeSet(
        props.template.permissions.map((item) => item.permissionCode),
        form.resourceCodes,
      )
    : true,
);

const codeOptions = computed(() =>
  buildTierCodeOptions(props.resources, form.tier, form.resourceCodes),
);
const codeGroups = computed(() =>
  groupRoleTemplateCodeOptions(codeOptions.value),
);

const tierOptions: Array<{
  label: string;
  value: PlatformRoleTemplateTier;
}> = [
  { label: '租户层', value: 'TENANT' },
  { label: '平台层', value: 'PLATFORM' },
];

watch(
  () => [props.open, props.mode, props.template] as const,
  () => {
    if (!props.open) return;
    Object.assign(
      form,
      isRevise.value && props.template
        ? createReviseFormState(props.template)
        : createRoleTemplateFormState(),
    );
    formRef.value?.clearValidate();
  },
  { immediate: true },
);

// 切换层级后清空已选码：跨层码会被后端拒绝，留着只会让用户白提交一次
// 平台层模板不面向租户（T-INV：tier=PLATFORM ⇒ !tenantUsable），开关自动关掉并禁用
watch(
  () => form.tier,
  () => {
    if (!isRevise.value) form.resourceCodes = [];
    if (form.tier === 'PLATFORM') form.tenantUsable = false;
  },
);

const tenantUsableLocked = computed(() => form.tier === 'PLATFORM');

async function handleOk() {
  // FormItem 规则不会在 Modal footer 的 ok 上自动触发，必须显式 validate
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  if (isRevise.value) {
    if (!props.template) return;
    emit(
      'save',
      buildRevisePayload(props.template, form, {
        codeSetChanged: codeSetChanged.value,
        codeSetEditable: codeSetEditable.value,
      }),
    );
    return;
  }
  emit('save', buildDefinePayload(form));
}
</script>

<template>
  <Modal
    :confirm-loading="submitting"
    :open="open"
    :title="
      isRevise
        ? $t('page.platform.roleTemplates.reviseTitle')
        : $t('page.platform.roleTemplates.defineTitle')
    "
    :width="960"
    @cancel="emit('update:open', false)"
    @ok="handleOk"
  >
    <Alert
      v-if="errorMessage"
      class="mb-3"
      show-icon
      type="error"
      :message="errorMessage"
    />

    <Alert
      v-if="catalogFailed"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.platform.roleTemplates.catalogFailed')"
    />

    <!-- 修订时码集合不可编辑：说清原因，而不是直接禁用 -->
    <Alert
      v-if="isRevise && !codeSetEditable"
      class="mb-3"
      show-icon
      type="info"
      :message="$t('page.platform.roleTemplates.readonlyCodeSet')"
    />

    <Form ref="formRef" layout="vertical" :model="form">
      <!--
        两栏：左侧基础信息、右侧权限码勾选。
        权限码目录通常有几十上百项，铺在基础信息下方会把弹窗撑到屏幕外，
        因此右栏自带滚动区（`max-h-[420px] overflow-y-auto`），左栏保持整列可见。
        窄屏（< lg）退化为单列，避免两栏各被压到不可用。
      -->
      <div
        class="grid grid-cols-1 gap-x-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"
      >
        <!-- ── 左栏：基础信息 ─────────────────────────────────────── -->
        <section>
          <div class="mb-3 text-sm font-semibold">
            {{ $t('page.platform.roleTemplates.section.basic') }}
          </div>

          <FormItem
            :label="$t('page.platform.roleTemplates.field.templateCode')"
            :rules="[
              {
                required: true,
                message: $t(
                  'page.platform.roleTemplates.validation.templateCode',
                ),
              },
            ]"
            name="templateCode"
          >
            <Input
              v-model:value="form.templateCode"
              :disabled="isRevise"
              :placeholder="
                $t('page.platform.roleTemplates.field.templateCodePlaceholder')
              "
            />
          </FormItem>

          <FormItem
            :label="$t('page.platform.roleTemplates.field.roleCode')"
            :rules="[
              {
                required: true,
                message: $t('page.platform.roleTemplates.validation.roleCode'),
              },
            ]"
            name="roleCode"
          >
            <Input
              v-model:value="form.roleCode"
              :disabled="isRevise"
              :placeholder="
                $t('page.platform.roleTemplates.field.roleCodePlaceholder')
              "
            />
          </FormItem>

          <FormItem
            :label="$t('page.platform.roleTemplates.field.name')"
            :rules="[
              {
                required: true,
                message: $t('page.platform.roleTemplates.validation.name'),
              },
            ]"
            name="name"
          >
            <Input
              v-model:value="form.name"
              :placeholder="
                $t('page.platform.roleTemplates.field.namePlaceholder')
              "
            />
          </FormItem>

          <FormItem
            :label="$t('page.platform.roleTemplates.field.description')"
            name="description"
          >
            <Input v-model:value="form.description" />
          </FormItem>

          <FormItem
            :label="$t('page.platform.roleTemplates.field.tier')"
            name="tier"
          >
            <Select
              v-model:value="form.tier"
              :disabled="isRevise"
              :options="tierOptions"
            />
          </FormItem>

          <FormItem
            :label="$t('page.platform.roleTemplates.field.codeSetKind')"
            name="codeSetKind"
          >
            <!-- 手工定义只能显式清单；展示成只读 Tag，避免用户以为能改 -->
            <Tag color="blue">{{ resolveCodeSetKindLabel('EXPLICIT') }}</Tag>
          </FormItem>

          <!-- 三个开关属于"基础属性"，跟着左栏走，避免和权限码抢注意力 -->
          <FormItem :label="$t('page.platform.roleTemplates.column.flags')">
            <Space :size="16" wrap>
              <span class="text-xs">
                <Tooltip
                  :title="
                    tenantUsableLocked
                      ? $t(
                          'page.platform.roleTemplates.flag.tenantUsablePlatformHint',
                        )
                      : ''
                  "
                >
                  <Switch
                    v-model:checked="form.tenantUsable"
                    :disabled="tenantUsableLocked"
                    size="small"
                  />
                </Tooltip>
                <span class="ml-1">
                  {{ $t('page.platform.roleTemplates.flag.tenantUsable') }}
                </span>
              </span>
              <span class="text-xs">
                <Switch
                  v-model:checked="form.tenantCustomizable"
                  size="small"
                />
                <span class="ml-1">
                  {{
                    $t('page.platform.roleTemplates.flag.tenantCustomizable')
                  }}
                </span>
              </span>
              <span class="text-xs">
                <Switch v-model:checked="form.isAssignable" size="small" />
                <span class="ml-1">
                  {{ $t('page.platform.roleTemplates.flag.isAssignable') }}
                </span>
              </span>
            </Space>
          </FormItem>
        </section>

        <!-- ── 右栏：权限码 ───────────────────────────────────────── -->
        <section class="flex min-h-0 flex-col">
          <div class="mb-3 text-sm font-semibold">
            {{ $t('page.platform.roleTemplates.section.permissions') }}
          </div>

          <div class="text-muted-foreground mb-2 text-xs">
            {{ $t('page.platform.roleTemplates.field.resourceCodesHint') }}
          </div>

          <div class="text-muted-foreground mb-2 text-xs">
            {{
              $t('page.platform.roleTemplates.permissionCount', {
                count: form.resourceCodes.length,
              })
            }}
          </div>

          <div
            v-if="codeOptions.length === 0"
            class="text-muted-foreground text-xs"
          >
            {{ $t('page.platform.roleTemplates.emptyPermissions') }}
          </div>

          <!--
            ⚠️ 整个权限码区域**只能有一个 CheckboxGroup**，各分组标题是它内部的普通子节点。

            原因（踩过的坑，别改回去）：antdv-next 1.5.2 的 `CheckboxGroup.toggleOption`
            在发出新值时，会用**本组自己**的 `registeredValues` 过滤整个 v-model 数组
            （`newValue.filter((val) => registeredValues.value.includes(val))`）。
            若每个分组各渲染一个 CheckboxGroup 并共用 `form.resourceCodes`，
            勾 A 组时 B/C 组的码会被过滤掉，现象就是"勾一个，别的自己取消"。
          -->
          <div v-else class="max-h-[420px] overflow-y-auto pr-2">
            <CheckboxGroup
              v-model:value="form.resourceCodes"
              :disabled="!codeSetEditable"
            >
              <div
                v-for="group in codeGroups"
                :key="group.group"
                class="mb-3 last:mb-0"
              >
                <div class="mb-1 text-xs font-medium">{{ group.group }}</div>
                <Space :size="4" wrap>
                  <Checkbox
                    v-for="option in group.options"
                    :key="option.code"
                    :disabled="!codeSetEditable"
                    :value="option.code"
                  >
                    <Tooltip :title="option.code">
                      <span>{{ option.label }}</span>
                    </Tooltip>
                    <Tag
                      v-if="option.missingInCatalog"
                      class="ml-1"
                      color="red"
                    >
                      {{ $t('page.platform.roleTemplates.missingInCatalog') }}
                    </Tag>
                  </Checkbox>
                </Space>
              </div>
            </CheckboxGroup>
          </div>
        </section>
      </div>
    </Form>

    <template #footer>
      <Button :disabled="submitting" @click="emit('update:open', false)">
        {{ $t('page.platform.roleTemplates.cancel') }}
      </Button>
      <Button :loading="submitting" type="primary" @click="handleOk">
        {{ $t('page.platform.roleTemplates.submit') }}
      </Button>
    </template>
  </Modal>
</template>
