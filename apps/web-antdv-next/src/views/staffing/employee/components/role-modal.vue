<script lang="ts" setup>
import type { EmployeeView } from '#/api/employee';
import type { RoleView } from '#/api/role';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Checkbox,
  CheckboxGroup,
  message,
  Modal,
  Space,
  Spin,
  Tag,
} from 'antdv-next';

import { grantEmployeeRolesApi, revokeEmployeeRolesApi } from '#/api/employee';
import { describeEmployeeError } from '#/api/employee-utils';
import { listRolesApi } from '#/api/role';
import { assignableRoles } from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

/** 仅授撤可手工分配的显式角色；任教派生角色保持只读。 */
const props = defineProps<{
  employee: EmployeeView | null;
  /** `grant` = 授予，`revoke` = 撤销。 */
  mode: 'grant' | 'revoke';
  open: boolean;
}>();

const emit = defineEmits<{
  saved: [recordedEvents: number];
  'update:open': [boolean];
}>();

const access = useEmployeeAccess();
const roles = ref<RoleView[]>([]);
const loading = ref(false);
const loadFailed = ref(false);
const selected = ref<string[]>([]);
const submitting = ref(false);
const actionError = ref<null | string>(null);

const explicitCodes = computed(() => props.employee?.explicitRoleCodes ?? []);
const derivedCodes = computed(() => props.employee?.derivedRoleCodes ?? []);

/** code → 展示名（目录没取到时退回 code 本身：不能因为名字缺失就藏掉一个角色）。 */
const roleNameByCode = computed(() => {
  const map = new Map<string, string>();
  for (const role of roles.value)
    map.set(role.roleCode, role.name || role.roleCode);
  return map;
});

function labelOf(code: string): string {
  return roleNameByCode.value.get(code) ?? code;
}

/** 可手工授予的角色（`isAssignable` + `ACTIVE`）；缺读码时清单为空且不发请求。 */
const grantOptions = computed(() =>
  assignableRoles(roles.value).map((role) => ({
    disabled: explicitCodes.value.includes(role.roleCode),
    label: role.name ? `${role.name}（${role.roleCode}）` : role.roleCode,
    value: role.roleCode,
  })),
);

/** 撤销候选 = 当前显式角色（**不是**全部可授予角色：撤销的对象是"他已经有的"）。 */
const revokeOptions = computed(() =>
  explicitCodes.value.map((code) => ({
    disabled: false,
    label: labelOf(code),
    value: code,
  })),
);

const options = computed(() =>
  props.mode === 'grant' ? grantOptions.value : revokeOptions.value,
);

let revision = 0;
async function loadRoles() {
  const request = ++revision;
  roles.value = [];
  if (!access.canReadRoleCatalog.value) return;
  loading.value = true;
  loadFailed.value = false;
  try {
    const result = await listRolesApi();
    if (request === revision) roles.value = result ?? [];
  } catch {
    if (request !== revision) return;
    loadFailed.value = true;
    roles.value = [];
  } finally {
    if (request === revision) loading.value = false;
  }
}

watch(
  () => [props.open, props.mode, props.employee?.employeeId] as const,
  ([open]) => {
    if (!open) return;
    selected.value = [];
    actionError.value = null;
    if (props.mode === 'grant') void loadRoles();
  },
  { immediate: true },
);

watch(
  () => access.canReadRoleCatalog.value,
  (allowed) => {
    if (!allowed) {
      revision++;
      roles.value = [];
      loading.value = false;
      if (props.mode === 'grant') selected.value = [];
    }
    if (allowed && props.open && props.mode === 'grant') void loadRoles();
  },
);

const noCandidate = computed(
  () => !loading.value && !loadFailed.value && options.value.length === 0,
);

const canSubmit = computed(
  () =>
    !submitting.value &&
    selected.value.length > 0 &&
    (props.mode === 'grant'
      ? access.canGrantRole.value &&
        access.canReadRoleCatalog.value &&
        !loading.value &&
        !loadFailed.value
      : access.canRevokeRole.value) &&
    selected.value.every((code) =>
      options.value.some((option) => option.value === code && !option.disabled),
    ),
);
function close() {
  emit('update:open', false);
}

async function submit() {
  const employee = props.employee;
  if (!employee || !canSubmit.value) return;
  submitting.value = true;
  actionError.value = null;
  try {
    const payload = { roleCodes: [...selected.value] };
    const receipt =
      props.mode === 'grant'
        ? await grantEmployeeRolesApi(employee.employeeId, payload)
        : await revokeEmployeeRolesApi(employee.employeeId, payload);
    message.success(
      receipt.recordedEvents > 0
        ? $t(
            props.mode === 'grant'
              ? 'page.staffing.employee.roles.grantSuccess'
              : 'page.staffing.employee.roles.revokeSuccess',
          )
        : $t(
            props.mode === 'grant'
              ? 'page.staffing.employee.roles.grantNoChange'
              : 'page.staffing.employee.roles.revokeNoChange',
          ),
    );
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
  <Modal
    :cancel-text="$t('page.staffing.employee.common.cancel')"
    :confirm-loading="submitting"
    :ok-button-props="{ disabled: !canSubmit }"
    :ok-text="
      $t(
        mode === 'grant'
          ? 'page.staffing.employee.roles.grantSubmit'
          : 'page.staffing.employee.roles.revokeSubmit',
      )
    "
    :open="open"
    :title="
      $t(
        mode === 'grant'
          ? 'page.staffing.employee.roles.grantTitle'
          : 'page.staffing.employee.roles.revokeTitle',
      )
    "
    @cancel="close"
    @ok="submit"
  >
    <p v-if="employee" class="font-medium">{{ employee.name }}</p>

    <Alert
      class="my-3"
      :description="
        $t(
          mode === 'grant'
            ? 'page.staffing.employee.roles.grantHint'
            : 'page.staffing.employee.roles.revokeHint',
        )
      "
      :message="$t('page.staffing.employee.roles.explicitOnly')"
      show-icon
      type="info"
    />

    <Spin :spinning="loading">
      <Alert
        v-if="mode === 'grant' && !access.canReadRoleCatalog.value"
        :message="$t('page.staffing.employee.roles.noRoleReadPermission')"
        show-icon
        type="warning"
      />
      <Alert
        v-else-if="mode === 'grant' && loadFailed"
        :message="$t('page.staffing.employee.roles.catalogLoadFailed')"
        show-icon
        type="error"
      />
      <Alert
        v-else-if="noCandidate"
        :message="
          $t(
            mode === 'grant'
              ? 'page.staffing.employee.roles.grantEmpty'
              : 'page.staffing.employee.roles.revokeEmpty',
          )
        "
        show-icon
        type="warning"
      />
      <CheckboxGroup v-else v-model:value="selected" class="w-full">
        <div class="flex flex-col gap-2">
          <Checkbox
            v-for="option in options"
            :key="option.value"
            :disabled="option.disabled"
            :value="option.value"
          >
            {{ option.label }}
            <span v-if="option.disabled" class="text-muted-foreground text-xs">
              （{{ $t('page.staffing.employee.roles.alreadyGranted') }}）
            </span>
          </Checkbox>
        </div>
      </CheckboxGroup>
    </Spin>

    <div class="mt-4">
      <div class="text-muted-foreground mb-1 text-xs">
        {{ $t('page.staffing.employee.roles.derivedTitle') }}
      </div>
      <Space v-if="derivedCodes.length > 0" wrap>
        <Tag v-for="code in derivedCodes" :key="code" color="blue">
          {{ labelOf(code) }}
        </Tag>
      </Space>
      <span v-else class="text-muted-foreground text-xs">
        {{ $t('page.staffing.employee.roles.derivedEmpty') }}
      </span>
      <div class="text-muted-foreground mt-1 text-xs">
        {{ $t('page.staffing.employee.roles.derivedHint') }}
      </div>
    </div>

    <Alert
      v-if="actionError"
      class="mt-3"
      :message="actionError"
      show-icon
      type="error"
    />
  </Modal>
</template>
