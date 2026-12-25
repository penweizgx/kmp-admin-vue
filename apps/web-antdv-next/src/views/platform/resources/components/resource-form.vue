<script lang="ts" setup>
import type { FormInstance } from 'antdv-next';

import type { PermissionResourceType } from '#/api/permission';
import type { PermissionResource } from '#/api/permission-utils';

import { computed, reactive, ref, watch } from 'vue';

import { IconPicker } from '@vben/common-ui';
import { $t } from '@vben/locales';

import {
  Button,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Select,
  Space,
  Switch,
  TreeSelect,
} from 'antdv-next';

import {
  createPermissionResourceApi,
  updatePermissionResourceApi,
} from '#/api/permission';
import {
  ALLOWED_PARENT_TYPES,
  isFieldRequired,
  isFieldVisible,
  isValidPermissionCode,
  isValidResourceCode,
} from '#/api/permission-utils';

defineOptions({ name: 'ResourceForm' });

const props = defineProps<{
  mode: 'create' | 'edit';
  resource?: Partial<PermissionResource>;
  resources: PermissionResource[];
}>();

const emit = defineEmits<{
  cancel: [];
  success: [code: string];
}>();

/** 表单模式：新建 / 编辑。编辑时 `code` 只读（更新端点不收 code） */
const submitting = ref(false);
const formRef = ref<FormInstance | null>(null);

interface FormState {
  code: string;
  type: PermissionResourceType;
  parentCode: null | string;
  name: string;
  icon: null | string;
  route: null | string;
  component: null | string;
  visible: boolean;
  sort: number;
  permissionCode: null | string;
}

function emptyForm(): FormState {
  return {
    code: '',
    type: 'MENU',
    parentCode: null,
    name: '',
    icon: null,
    route: null,
    component: null,
    visible: true,
    sort: 0,
    permissionCode: null,
  };
}

const form = reactive<FormState>(emptyForm());

const isEdit = computed(() => props.mode === 'edit');

/** 字段显隐：route/component 仅 MENU；permissionCode 对 DIRECTORY 隐藏 */
const showRoute = computed(() => isFieldVisible(form.type, 'route'));
const showComponent = computed(() => isFieldVisible(form.type, 'component'));
const showPermissionCode = computed(() =>
  isFieldVisible(form.type, 'permissionCode'),
);
/** 按钮只是动作授权点，不展示图标；目录与菜单都可以配置图标 */
const showIcon = computed(() => form.type !== 'BUTTON');

/** IconPicker 用空串表达未选择；接口契约的可空字段统一存 null */
const iconValue = computed({
  get: () => form.icon ?? '',
  set: (value: string) => {
    form.icon = value?.trim() || null;
  },
});
const permissionCodeRequired = computed(() =>
  isFieldRequired(form.type, 'permissionCode'),
);

const typeOptions = computed(() =>
  (['DIRECTORY', 'MENU', 'BUTTON'] as const).map((value) => ({
    label: $t(`page.permission.type.${value}`),
    value,
  })),
);

/**
 * 可选的父节点
 *
 * §5.7 的层级约束：MENU 必须挂目录、BUTTON 必须挂菜单、DIRECTORY 只能挂目录。
 * 这里在选择器层面就把不合法的父节点滤掉——让用户选不到非法值，
 * 比让他选完再报 `90008` 好。
 */
interface ParentSelectOption {
  children?: ParentSelectOption[];
  title: string;
  value: string;
}

const parentOptions = computed<ParentSelectOption[]>(() => {
  const allowed = ALLOWED_PARENT_TYPES[form.type];
  const candidates = props.resources.filter((item) =>
    allowed.includes(item.type),
  );
  // 编辑时不能把自己挂到自己下面（会成环，后端 `90008` 拦，但不该让用户点得到）
  const excluded = isEdit.value ? form.code : null;

  const build = (parentCode: null | string): ParentSelectOption[] =>
    candidates
      .filter(
        (item) => item.parentCode === parentCode && item.code !== excluded,
      )
      .map((item) => ({
        title: item.name,
        value: item.code,
        children: build(item.code),
      }));

  return build(null);
});

/** 提交前校验资源标识；抽到 script 里避免模板里出现 Promise 解析问题 */
function validateResourceCode(_rule: unknown, value: string) {
  return !value || isValidResourceCode(value)
    ? Promise.resolve()
    : Promise.reject(new Error($t('page.permission.validation.codeFormat')));
}

/** 提交前校验父节点层级 */
function validateParentCode(_rule: unknown, value: null | string) {
  // 目录与菜单都可以是根节点；只有按钮必须有页面挂载点
  if (form.type !== 'BUTTON') {
    return Promise.resolve();
  }
  return value
    ? Promise.resolve()
    : Promise.reject(
        new Error($t('page.permission.validation.parentRequired')),
      );
}

function validatePermissionCode(_rule: unknown, value: string) {
  return !value || isValidPermissionCode(value)
    ? Promise.resolve()
    : Promise.reject(
        new Error($t('page.permission.validation.permissionCodeFormat')),
      );
}

function resetForm() {
  Object.assign(form, emptyForm(), props.resource ?? {});
  // 编辑时若原值为 undefined（列表项可能没带全字段），归一成 null，
  // 否则输入框会显示 "undefined"
  for (const key of [
    'icon',
    'route',
    'component',
    'parentCode',
    'permissionCode',
  ] as const) {
    if (form[key] === undefined) {
      form[key] = null;
    }
  }
}

// 右侧面板常驻，切换「详情/新建/编辑」时要显式重置，避免上一次的编辑值残留
watch(
  () => [props.mode, props.resource] as const,
  () => {
    resetForm();
    formRef.value?.clearValidate();
  },
  { immediate: true },
);

// 类型切换后，原父节点可能不再合法（例如菜单切到按钮后原目录不能再挂）。
// 在 UI 层清掉它，避免提交后才撞 `90008`。
watch(
  () => form.type,
  (type) => {
    const parent = form.parentCode
      ? props.resources.find((item) => item.code === form.parentCode)
      : undefined;
    if (
      form.parentCode &&
      (!parent || !ALLOWED_PARENT_TYPES[type]?.includes(parent.type))
    ) {
      form.parentCode = null;
    }
  },
);

async function handleSubmit() {
  // antdv 的 FormItem 规则不会在自定义 footer 按钮里自动触发；
  // 必须显式 validate，否则非法 payload 会直接发出去。
  try {
    await formRef.value?.validate();
  } catch {
    // 表单已渲染字段错误；不需要在这里再弹一条 message
    return;
  }

  submitting.value = true;
  try {
    const payload = buildPayload();
    if (isEdit.value) {
      await updatePermissionResourceApi(form.code, payload);
      message.success($t('page.permission.updateSuccess'));
    } else {
      await createPermissionResourceApi({ ...payload, code: form.code });
      message.success($t('page.permission.createSuccess'));
    }
    emit('success', form.code);
  } finally {
    submitting.value = false;
  }
}

/**
 * 组装请求体
 *
 * **不适用当前类型的字段显式传 `null`**——更新是全量替换（§5.7），
 * "不提交"与"提交空值"在这里都是清空，但显式传 null 让意图可读。
 */
function buildPayload() {
  const isMenu = form.type === 'MENU';
  return {
    type: form.type,
    parentCode: form.parentCode || null,
    name: form.name.trim(),
    icon: form.icon?.trim() || null,
    route: isMenu ? form.route?.trim() || null : null,
    component: isMenu ? form.component?.trim() || null : null,
    visible: form.visible,
    sort: form.sort ?? 0,
    permissionCode:
      form.type === 'DIRECTORY' ? null : form.permissionCode?.trim() || null,
    // 现阶段前端页面固定维护租户层资源（§5.7）
    tier: 'TENANT' as const,
  };
}
</script>

<template>
  <Form
    ref="formRef"
    :label-col="{ span: 6 }"
    :model="form"
    :wrapper-col="{ span: 18 }"
  >
    <FormItem
      :label="$t('page.permission.field.code')"
      :rules="[
        {
          required: true,
          message: $t('page.permission.validation.codeRequired'),
        },
        { validator: validateResourceCode },
      ]"
      name="code"
    >
      <Input
        v-model:value="form.code"
        :disabled="isEdit"
        :placeholder="$t('page.permission.field.codeTip')"
      />
    </FormItem>

    <FormItem :label="$t('page.permission.field.type')" name="type">
      <Select v-model:value="form.type" :options="typeOptions" />
    </FormItem>

    <FormItem
      :label="$t('page.permission.field.parentCode')"
      :rules="[{ validator: validateParentCode }]"
      name="parentCode"
    >
      <TreeSelect
        v-model:value="form.parentCode"
        :allow-clear="true"
        :placeholder="$t('page.permission.field.parentCodeRoot')"
        :tree-data="parentOptions"
        tree-default-expand-all
      />
    </FormItem>

    <FormItem
      :label="$t('page.permission.field.name')"
      :rules="[
        {
          required: true,
          whitespace: true,
          message: $t('page.permission.validation.nameRequired'),
        },
      ]"
      name="name"
    >
      <Input v-model:value="form.name" />
    </FormItem>

    <FormItem
      v-if="showIcon"
      :label="$t('page.permission.field.icon')"
      name="icon"
    >
      <IconPicker v-model="iconValue" />
    </FormItem>

    <FormItem
      v-if="showRoute"
      :label="$t('page.permission.field.route')"
      :rules="[
        {
          required: true,
          message: $t('page.permission.validation.routeRequired'),
        },
      ]"
      name="route"
    >
      <Input v-model:value="form.route" placeholder="/attendance/rollcalls" />
    </FormItem>

    <FormItem
      v-if="showComponent"
      :label="$t('page.permission.field.component')"
      :rules="[
        {
          required: true,
          message: $t('page.permission.validation.routeRequired'),
        },
      ]"
      name="component"
    >
      <Input
        v-model:value="form.component"
        placeholder="attendance/RollCallList"
      />
    </FormItem>

    <FormItem
      v-if="showPermissionCode"
      :label="$t('page.permission.field.permissionCode')"
      :rules="[
        {
          required: permissionCodeRequired,
          message: $t('page.permission.validation.permissionCodeRequired'),
        },
        { validator: validatePermissionCode },
      ]"
      name="permissionCode"
    >
      <Input
        v-model:value="form.permissionCode"
        placeholder="staff:employee:list"
      />
    </FormItem>

    <FormItem :label="$t('page.permission.field.visible')" name="visible">
      <Switch v-model:checked="form.visible" />
    </FormItem>

    <FormItem :label="$t('page.permission.field.sort')" name="sort">
      <InputNumber v-model:value="form.sort" :min="0" class="w-full" />
    </FormItem>

    <!-- 全量替换语义要显式提示：不填的可空字段会被清空 -->
    <div class="flex items-center justify-between gap-2 pt-2">
      <span class="text-muted-foreground text-xs">
        {{ $t('page.permission.updateFullReplaceTip') }}
      </span>
      <Space>
        <Button @click="emit('cancel')">{{ $t('common.cancel') }}</Button>
        <Button :loading="submitting" type="primary" @click="handleSubmit">
          {{ $t('common.confirm') }}
        </Button>
      </Space>
    </div>
  </Form>
</template>
