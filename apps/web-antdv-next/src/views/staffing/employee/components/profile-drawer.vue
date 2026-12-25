<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { EmployeeView } from '#/api/employee';
import type { RoleView } from '#/api/role';
import type {
  EmployeeOnboardDraft,
  EmployeeProfileDraft,
} from '#/features/staffing/employee-rules';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Form,
  FormItem,
  Input,
  message,
  Select,
  TextArea,
} from 'antdv-next';

import { DictSelect } from '#/components/dict';
import dayjs from 'dayjs';

import { modifyEmployeeProfileApi, onboardEmployeeApi } from '#/api/employee';
import {
  describeEmployeeError,
  EMPLOYEE_ADDRESS_MAX_LENGTH,
  EMPLOYEE_ID_CARD_MAX_LENGTH,
  EMPLOYEE_NAME_MAX_LENGTH,
} from '#/api/employee-utils';
import { listRolesApi } from '#/api/role';
import {
  assignableRoles,
  buildOnboardRequest,
  buildProfileRequest,
  diffEmployeeProfile,
  hasProfileChanges,
  needsIdCardClearAck,
  validateEmployeeProfileDraft,
  validateOnboardDraft,
} from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';

import DepartmentSelect from './department-select.vue';

/** 共用建档与改档表单；脱敏回显仅用于识别变更，不作为明文提交。 */
const props = defineProps<{
  /** `null` = 建档模式。 */
  employee: EmployeeView | null;
  open: boolean;
}>();

const emit = defineEmits<{
  saved: [recordedEvents: number];
  'update:open': [boolean];
}>();

const currentCampus = useCampusStore();
const access = useEmployeeAccess();

const mode = computed<'create' | 'profile'>(() =>
  props.employee ? 'profile' : 'create',
);

const form = ref<EmployeeProfileDraft>({
  address: '',
  gender: null,
  idCardNo: '',
  name: '',
  onboardedAt: null,
  phone: '',
});
const unitId = currentCampus.campusId;
const departmentIds = ref<string[]>([]);
const roleCodes = ref<string[]>([]);
/** 确认清空身份证号（整体替换语义下的显式二次确认）。 */
const idCardClearAck = ref(false);
const submitting = ref(false);
const actionError = ref<null | string>(null);
const formError = ref<null | string>(null);

const roles = ref<RoleView[]>([]);
const rolesLoading = ref(false);

const grantableOptions = computed(() =>
  assignableRoles(roles.value).map((role) => ({
    label: role.name ? `${role.name}（${role.roleCode}）` : role.roleCode,
    value: role.roleCode,
  })),
);

const onboardedAtValue = computed<Dayjs | null>(() =>
  form.value.onboardedAt ? dayjs(form.value.onboardedAt) : null,
);

async function loadRoles() {
  if (!access.canReadRoleCatalog.value) return;
  rolesLoading.value = true;
  try {
    roles.value = (await listRolesApi()) ?? [];
  } catch {
    roles.value = [];
  } finally {
    rolesLoading.value = false;
  }
}

watch(
  () => [props.open, props.employee?.employeeId] as const,
  ([open]) => {
    if (!open) return;
    actionError.value = null;
    formError.value = null;
    idCardClearAck.value = false;
    departmentIds.value = [];
    roleCodes.value = [];

    const employee = props.employee;
    if (employee) {
      // 改档：手机号 / 身份证号**刻意留空**（响应里是脱敏值，回填会把掩码写回库）
      form.value = {
        address: employee.address ?? '',
        gender: employee.gender ?? null,
        idCardNo: '',
        name: employee.name,
        onboardedAt: employee.onboardedAt,
        phone: '',
      };
    } else {
      form.value = {
        address: '',
        gender: null,
        idCardNo: '',
        name: '',
        onboardedAt: dayjs().toISOString(),
        phone: '',
      };
      void loadRoles();
    }
  },
  { immediate: true },
);

const changes = computed(() =>
  props.employee ? diffEmployeeProfile(props.employee, form.value) : null,
);

const unchanged = computed(() => {
  const result = changes.value;
  return result ? !hasProfileChanges(result) : false;
});

const requiresIdCardAck = computed(() =>
  props.employee ? needsIdCardClearAck(props.employee, form.value) : false,
);

/**
 * 改档是否已重新输入手机号。
 *
 * 响应里手机号是**脱敏值**（`139****1111`），表单无法回填 ⇒ 不重输就没有可提交的真实号码。
 * 因此这里把它做成**提交前置**而不是"提交后报错"：改了别的字段却没重输手机号时，
 * 按钮就该是灰的，并直接写明为什么。
 */
const phoneRetaken = computed(() => form.value.phone.trim() !== '');

const canSubmit = computed(() => {
  if (unchanged.value) return false;
  if (mode.value === 'profile' && !phoneRetaken.value) return false;
  if (requiresIdCardAck.value && !idCardClearAck.value) return false;
  return true;
});

function onOnboardedAtChange(value: unknown) {
  const next = value as Dayjs | null;
  form.value.onboardedAt = next ? next.toISOString() : null;
}

function close() {
  emit('update:open', false);
}

function issueText(messageKey: string): string {
  return $t(`page.staffing.employee.form.issue.${messageKey}`);
}

/**
 * 提交回执文案：建档只有成功一种；改档要按 `recordedEvents` 区分
 * "真的改了"和"提交成功但与现状一致"（后者是幂等命中，不是失败，也不能说成"已保存"）。
 */
function describeSubmitResult(
  currentMode: 'create' | 'profile',
  recordedEvents: number,
): string {
  if (currentMode === 'create') {
    return $t('page.staffing.employee.form.createSuccess');
  }
  return recordedEvents > 0
    ? $t('page.staffing.employee.form.updateSuccess')
    : $t('page.staffing.employee.form.updateNoChange');
}

async function submit() {
  formError.value = null;
  actionError.value = null;

  const draft: EmployeeOnboardDraft = {
    ...form.value,
    departmentIds: departmentIds.value,
    roleCodes: roleCodes.value,
    unitId,
  };

  const issue =
    mode.value === 'create'
      ? validateOnboardDraft(draft)
      : validateEmployeeProfileDraft(draft, 'profile');
  if (issue) {
    formError.value = issueText(issue.messageKey);
    return;
  }
  if (requiresIdCardAck.value && !idCardClearAck.value) {
    formError.value = $t('page.staffing.employee.form.idCardClearNotAcked');
    return;
  }
  if (unchanged.value) return;

  submitting.value = true;
  try {
    const receipt =
      mode.value === 'create'
        ? await onboardEmployeeApi(buildOnboardRequest(draft))
        : await modifyEmployeeProfileApi(
            props.employee?.employeeId ?? '',
            buildProfileRequest({
              ...draft,
              onboardedAt: draft.onboardedAt ?? '',
            }),
          );
    message.success(describeSubmitResult(mode.value, receipt.recordedEvents));
    emit('saved', receipt.recordedEvents);
    close();
  } catch (error) {
    actionError.value = describeEmployeeError(error).message;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Drawer
    :open="open"
    :size="640"
    :title="
      mode === 'create'
        ? $t('page.staffing.employee.form.createTitle')
        : $t('page.staffing.employee.form.profileTitle')
    "
    @close="close"
  >
    <Alert
      v-if="mode === 'create' && !access.canCreateEmployee"
      class="mb-3"
      :message="$t('page.staffing.employee.form.noCreatePermission')"
      show-icon
      type="warning"
    />
    <Alert
      v-if="mode === 'profile' && !access.canUpdateEmployee"
      class="mb-3"
      :message="$t('page.staffing.employee.form.noUpdatePermission')"
      show-icon
      type="warning"
    />

    <Alert
      v-if="mode === 'profile'"
      class="mb-3"
      :description="$t('page.staffing.employee.form.retypeHintDetail')"
      :message="$t('page.staffing.employee.form.retypeHint')"
      show-icon
      type="warning"
    />

    <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
      <FormItem :label="$t('page.staffing.employee.field.name')" required>
        <Input
          v-model:value="form.name"
          :maxlength="EMPLOYEE_NAME_MAX_LENGTH"
          show-count
        />
      </FormItem>

      <FormItem :label="$t('page.staffing.employee.field.phone')" required>
        <Input
          v-model:value="form.phone"
          :placeholder="
            mode === 'profile'
              ? $t('page.staffing.employee.field.phoneRetypePlaceholder', {
                  masked: employee?.phone ?? '',
                })
              : $t('page.staffing.employee.field.phonePlaceholder')
          "
        />
      </FormItem>

      <FormItem :label="$t('page.staffing.employee.field.gender')">
        <DictSelect
          v-model="form.gender"
          :allow-clear="true"
          class="w-full"
          dict-code="gender"
          :placeholder="$t('page.staffing.employee.field.genderPlaceholder')"
        />
      </FormItem>

      <FormItem :label="$t('page.staffing.employee.field.idCardNo')">
        <Input
          v-model:value="form.idCardNo"
          :maxlength="EMPLOYEE_ID_CARD_MAX_LENGTH"
          :placeholder="
            employee?.idCardNo
              ? $t('page.staffing.employee.field.idCardMaskedPlaceholder', {
                  masked: employee.idCardNo,
                })
              : $t('page.staffing.employee.field.idCardPlaceholder')
          "
        />
      </FormItem>

      <FormItem :label="$t('page.staffing.employee.field.address')">
        <TextArea
          v-model:value="form.address"
          :maxlength="EMPLOYEE_ADDRESS_MAX_LENGTH"
          :rows="2"
        />
      </FormItem>

      <FormItem
        :label="$t('page.staffing.employee.field.onboardedAt')"
        :required="mode === 'profile'"
      >
        <DatePicker
          :allow-clear="mode === 'create'"
          :show-time="true"
          :value="onboardedAtValue"
          class="w-full"
          @change="onOnboardedAtChange"
        />
        <div
          v-if="mode === 'profile'"
          class="text-muted-foreground mt-1 text-xs"
        >
          {{ $t('page.staffing.employee.form.onboardedAtHint') }}
        </div>
      </FormItem>

      <!-- 建档才有：单位 / 部门 / 初始显式角色 -->
      <template v-if="mode === 'create'">
        <FormItem :label="$t('page.staffing.employee.field.unit')" required>
          {{ currentCampus.campusName }}
        </FormItem>
        <FormItem :label="$t('page.staffing.employee.field.departments')">
          <DepartmentSelect v-model="departmentIds" :unit-id="unitId" />
        </FormItem>
        <FormItem :label="$t('page.staffing.employee.field.initialRoles')">
          <Select
            v-model:value="roleCodes"
            :loading="rolesLoading"
            :options="grantableOptions"
            :placeholder="
              $t('page.staffing.employee.field.initialRolesPlaceholder')
            "
            class="w-full"
            mode="multiple"
            :disabled="!access.canReadRoleCatalog || !access.canGrantRole"
          />
          <div class="text-muted-foreground mt-1 text-xs">
            {{ $t('page.staffing.employee.form.initialRolesHint') }}
          </div>
          <div
            v-if="!access.canReadRoleCatalog"
            class="text-muted-foreground mt-1 text-xs"
          >
            {{ $t('page.staffing.employee.roles.noRoleReadPermission') }}
          </div>
        </FormItem>
      </template>
    </Form>

    <Alert
      v-if="requiresIdCardAck"
      class="mb-3"
      :message="$t('page.staffing.employee.form.idCardClearWarning')"
      show-icon
      type="warning"
    />
    <Checkbox v-if="requiresIdCardAck" v-model:checked="idCardClearAck">
      {{ $t('page.staffing.employee.form.idCardClearAck') }}
    </Checkbox>

    <div v-if="unchanged" class="text-muted-foreground mt-3 text-xs">
      {{ $t('page.staffing.employee.form.unchanged') }}
    </div>
    <Alert
      v-else-if="mode === 'profile' && !phoneRetaken"
      class="mt-3"
      :message="$t('page.staffing.employee.form.phoneRetypeRequired')"
      show-icon
      type="warning"
    />

    <Alert
      v-if="formError"
      class="mt-3"
      :message="formError"
      show-icon
      type="warning"
    />
    <Alert
      v-if="actionError"
      class="mt-3"
      :message="actionError"
      show-icon
      type="error"
    />

    <template #footer>
      <Button @click="close">
        {{ $t('page.staffing.employee.common.cancel') }}
      </Button>
      <Button
        :disabled="!canSubmit"
        :loading="submitting"
        type="primary"
        @click="submit"
      >
        {{
          mode === 'create'
            ? $t('page.staffing.employee.form.createSubmit')
            : $t('page.staffing.employee.form.profileSubmit')
        }}
      </Button>
    </template>
  </Drawer>
</template>
