<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type { EmployeeView, TeachingAssignmentView } from '#/api/employee';

import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Descriptions,
  DescriptionsItem,
  Empty,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import { getEmployeeApi } from '#/api/employee';
import { describeEmployeeError } from '#/api/employee-utils';
import { DictTag, DictText } from '#/components/dict';
import {
  evaluateEmployeeActions,
  formatCampusName,
  formatClazzName,
  formatDepartments,
  formatUnitName,
  gateTeachingRelease,
  resolveEmployeeStatusLabel,
  resolveGenderLabel,
  resolveTeachingTypeLabel,
} from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import AccountModal from './components/account-modal.vue';
import DepartmentModal from './components/department-modal.vue';
import EntryGuide from './components/entry-guide.vue';
import LifecycleModal from './components/lifecycle-modal.vue';
import ProfileDrawer from './components/profile-drawer.vue';
import RoleModal from './components/role-modal.vue';
import TeachingModal from './components/teaching-modal.vue';

/** 员工详情负责展示及协调操作弹窗；可用操作由权限和员工状态共同决定。 */
defineOptions({ name: 'EmployeeDetailPage' });

const route = useRoute();
const router = useRouter();
const currentCampus = useCampusStore();
const access = useEmployeeAccess();

const employeeId = computed(() => String(route.params.employeeId ?? ''));

const employee = ref<EmployeeView | null>(null);
const loading = ref(false);
const loadFailed = ref(false);
const loadError = ref<null | string>(null);

const profileOpen = ref(false);
const departmentOpen = ref(false);
const roleMode = ref<'grant' | 'revoke'>('grant');
const roleOpen = ref(false);
const teachingMode = ref<'assign' | 'release'>('assign');
const teachingOpen = ref(false);
const teachingTarget = ref<null | TeachingAssignmentView>(null);
const lifecycleMode = ref<'delete' | 'resign'>('resign');
const lifecycleOpen = ref(false);
const accountMode = ref<'link' | 'unlink'>('link');
const accountOpen = ref(false);

async function loadDetail() {
  if (!access.canReadEmployee.value || !employeeId.value) return;
  loading.value = true;
  loadFailed.value = false;
  loadError.value = null;
  try {
    const result = await getEmployeeApi(employeeId.value);
    if (result.unitId !== currentCampus.campusId) {
      employee.value = null;
      loadFailed.value = true;
      return;
    }
    employee.value = {
      ...result,
      teachings: result.teachings.filter(
        (item) => item.campusId === currentCampus.campusId,
      ),
    };
  } catch (error) {
    loadFailed.value = true;
    loadError.value = describeEmployeeError(error).message;
    employee.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(loadDetail);

watch(
  () => access.canReadEmployee.value,
  (allowed) => {
    if (allowed) {
      void loadDetail();
    } else {
      employee.value = null;
    }
  },
);

const gates = computed(() =>
  evaluateEmployeeActions(
    {
      accountId: employee.value?.accountId ?? null,
      canPurgeDirectly: employee.value?.canPurgeDirectly ?? false,
      resigned: employee.value?.resigned ?? false,
      status: employee.value?.status ?? 'ACTIVE',
    },
    access.actionPermissions.value,
  ),
);

const teachingColumns = computed<TableColumnsType<TeachingAssignmentView>>(
  () => [
    {
      key: 'clazz',
      title: $t('page.staffing.employee.teaching.clazz'),
      width: 200,
    },
    {
      key: 'type',
      title: $t('page.staffing.employee.teaching.type'),
      width: 140,
    },
    {
      key: 'campus',
      title: $t('page.staffing.employee.teaching.campus'),
      width: 160,
    },
    {
      key: 'range',
      title: $t('page.staffing.employee.teaching.range'),
      width: 220,
    },
    {
      key: 'state',
      title: $t('page.staffing.employee.column.status'),
      width: 100,
    },
    {
      key: 'actions',
      title: $t('page.staffing.employee.column.actions'),
      width: 140,
    },
  ],
);

/** 只有开放段能解除——判定在纯函数里（`gateTeachingRelease`），页面只做渲染。 */
function releaseGate(teaching: TeachingAssignmentView) {
  return gateTeachingRelease({
    hasPermission: access.canReleaseTeaching.value,
    isOpen: teaching.isOpen,
    resigned: employee.value?.resigned ?? false,
  });
}

function reasonText(reason: null | string): string {
  if (!reason) return '';
  return $t(`page.staffing.employee.deny.${reason}`);
}

function openAssignTeaching() {
  teachingMode.value = 'assign';
  teachingTarget.value = null;
  teachingOpen.value = true;
}

function openReleaseTeaching(teaching: TeachingAssignmentView) {
  teachingMode.value = 'release';
  teachingTarget.value = teaching;
  teachingOpen.value = true;
}

function afterSaved() {
  void loadDetail();
}

function afterDeleted() {
  void router.push('/staffing/employee');
}

function employeeStatusTone(status?: string) {
  if (status === 'ACTIVE') return 'success';
  if (status === 'RESIGNED' || status === 'LEFT') return 'neutral';
  return 'warning';
}

function backToList() {
  void router.push('/staffing/employee');
}
</script>

<template>
  <div class="kmp-employee-detail p-5">
    <KmpPageHeader
      :subtitle="employee ? formatUnitName(employee) : undefined"
      :title="employee?.name || $t('page.staffing.employee.list.title')"
    >
      <template #actions>
        <KmpStatusPill
          v-if="employee"
          :label="resolveEmployeeStatusLabel(employee.status)"
          :tone="employeeStatusTone(employee.status)"
        />
        <Button @click="backToList">
          {{ $t('page.staffing.employee.detail.back') }}
        </Button>
        <Button
          :disabled="!access.canReadEmployee.value"
          :loading="loading"
          @click="loadDetail"
        >
          {{ $t('page.staffing.employee.common.refresh') }}
        </Button>
        <Tooltip v-if="employee" :title="reasonText(gates.update.reason)">
          <Button
            :disabled="!gates.update.allowed"
            type="primary"
            @click="profileOpen = true"
          >
            {{ $t('page.staffing.employee.common.editProfile') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <!-- 缺详情读码：不发请求。详情的信息量比列表大，所以是**另一个码** -->
    <Alert
      v-if="!access.canReadEmployee.value"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.staffing.employee.access.detailDenied')"
    />

    <Alert
      v-else-if="loadFailed"
      class="mb-3"
      show-icon
      type="error"
      :message="loadError ?? $t('page.staffing.employee.common.loadFailed')"
    >
      <template #action>
        <Button size="small" @click="loadDetail">
          {{ $t('page.staffing.employee.access.retry') }}
        </Button>
      </template>
    </Alert>

    <Spin v-if="access.canReadEmployee.value" :spinning="loading">
      <template v-if="employee">
        <EntryGuide :employee="employee" />

        <section
          id="staff-profile"
          tabindex="-1"
          class="kmp-panel scroll-mt-24"
          data-testid="kmp-employee-profile-panel"
        >
          <Descriptions :column="2" size="small">
            <DescriptionsItem :label="$t('page.staffing.employee.field.phone')">
              <!-- 已脱敏：原样展示，界面不再二次脱敏 -->
              <span class="kmp-tabular">{{ employee.phone }}</span>
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.gender')"
            >
              <DictText
                dict-code="gender"
                :fallback="
                  resolveGenderLabel(employee.gender, employee.genderName)
                "
                :value="employee.gender"
              />
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.idCardNo')"
            >
              <span class="kmp-tabular">
                {{
                  employee.idCardNo ?? $t('page.staffing.employee.common.unset')
                }}
              </span>
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.address')"
            >
              {{
                employee.address ?? $t('page.staffing.employee.common.unset')
              }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.onboardedAt')"
            >
              <span class="kmp-tabular">{{ employee.onboardedAt }}</span>
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.status')"
            >
              <DictTag
                dict-code="employee_status"
                :fallback="resolveEmployeeStatusLabel(employee.status)"
                :value="employee.status"
              />
              <span
                v-if="employee.resignedAt"
                class="kmp-tabular text-muted-foreground ml-2 text-xs"
              >
                {{ employee.resignedAt }}
              </span>
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.employeeId')"
            >
              <span class="kmp-tabular font-mono text-xs">
                {{ employee.employeeId }}
              </span>
            </DescriptionsItem>
          </Descriptions>
        </section>

        <section
          id="staff-unit"
          tabindex="-1"
          class="kmp-panel mt-4 scroll-mt-24"
          data-testid="kmp-employee-unit-panel"
        >
          <div class="kmp-panel__header">
            <h2 class="kmp-panel__title">
              {{ $t('page.staffing.employee.detail.sectionOrg') }}
            </h2>
            <Space>
              <Tooltip :title="reasonText(gates.assignOrg.reason)">
                <Button
                  :disabled="!gates.assignOrg.allowed"
                  size="small"
                  @click="departmentOpen = true"
                >
                  {{ $t('page.staffing.employee.common.departments') }}
                </Button>
              </Tooltip>
            </Space>
          </div>
          <Descriptions :column="2" size="small">
            <DescriptionsItem :label="$t('page.staffing.employee.field.unit')">
              {{ formatUnitName(employee) }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.unitPath')"
            >
              {{ employee.unitPath ?? '—' }}
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.field.departments')"
            >
              {{ formatDepartments(employee.departments) }}
            </DescriptionsItem>
          </Descriptions>
        </section>

        <section
          id="staff-account"
          tabindex="-1"
          class="kmp-panel mt-4 scroll-mt-24"
          data-testid="kmp-employee-account-panel"
        >
          <div class="kmp-panel__header">
            <h2 class="kmp-panel__title">
              {{ $t('page.staffing.employee.detail.sectionAccount') }}
            </h2>
            <Space>
              <Tooltip :title="reasonText(gates.linkAccount.reason)">
                <Button
                  :disabled="!gates.linkAccount.allowed"
                  size="small"
                  @click="
                    () => {
                      accountMode = 'link';
                      accountOpen = true;
                    }
                  "
                >
                  {{ $t('page.staffing.employee.account.linkTitle') }}
                </Button>
              </Tooltip>
              <Tooltip :title="reasonText(gates.unlinkAccount.reason)">
                <Button
                  :disabled="!gates.unlinkAccount.allowed"
                  danger
                  size="small"
                  @click="
                    () => {
                      accountMode = 'unlink';
                      accountOpen = true;
                    }
                  "
                >
                  {{ $t('page.staffing.employee.account.unlinkTitle') }}
                </Button>
              </Tooltip>
            </Space>
          </div>
          <Descriptions :column="1" size="small">
            <DescriptionsItem
              :label="$t('page.staffing.employee.account.currentLabel')"
            >
              <span class="kmp-tabular">
                {{
                  employee.accountId ??
                  $t('page.staffing.employee.account.notLinked')
                }}
              </span>
            </DescriptionsItem>
            <DescriptionsItem
              :label="$t('page.staffing.employee.account.phoneLabel')"
            >
              <span class="kmp-tabular">{{ employee.phone }}</span>
            </DescriptionsItem>
          </Descriptions>
          <div class="text-muted-foreground mt-2 text-xs">
            {{ $t('page.staffing.employee.detail.accountHint') }}
          </div>
        </section>

        <section
          id="staff-roles"
          tabindex="-1"
          class="kmp-panel mt-4 scroll-mt-24"
          data-testid="kmp-employee-roles-panel"
        >
          <div class="kmp-panel__header">
            <h2 class="kmp-panel__title">
              {{ $t('page.staffing.employee.detail.sectionRoles') }}
            </h2>
            <Space>
              <Tooltip :title="reasonText(gates.grantRole.reason)">
                <Button
                  :disabled="!gates.grantRole.allowed"
                  size="small"
                  @click="
                    () => {
                      roleMode = 'grant';
                      roleOpen = true;
                    }
                  "
                >
                  {{ $t('page.staffing.employee.roles.grantTitle') }}
                </Button>
              </Tooltip>
              <Tooltip :title="reasonText(gates.revokeRole.reason)">
                <Button
                  :disabled="!gates.revokeRole.allowed"
                  danger
                  size="small"
                  @click="
                    () => {
                      roleMode = 'revoke';
                      roleOpen = true;
                    }
                  "
                >
                  {{ $t('page.staffing.employee.roles.revokeTitle') }}
                </Button>
              </Tooltip>
            </Space>
          </div>
          <Alert
            class="mb-3"
            :description="$t('page.staffing.employee.detail.rolesHintDetail')"
            :message="$t('page.staffing.employee.detail.rolesHint')"
            show-icon
            type="info"
          />
          <div class="mb-2 flex flex-wrap items-center gap-2">
            <span class="text-muted-foreground text-sm">
              {{ $t('page.staffing.employee.roles.explicitTitle') }}
            </span>
            <Space v-if="employee.explicitRoleCodes.length > 0" wrap>
              <KmpStatusPill
                v-for="code in employee.explicitRoleCodes"
                :key="code"
                :label="code"
                tone="info"
              />
            </Space>
            <span v-else class="text-muted-foreground text-sm">
              {{ $t('page.staffing.employee.roles.explicitEmpty') }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-muted-foreground text-sm">
              {{ $t('page.staffing.employee.roles.derivedTitle') }}
            </span>
            <Space v-if="employee.derivedRoleCodes.length > 0" wrap>
              <KmpStatusPill
                v-for="code in employee.derivedRoleCodes"
                :key="code"
                :label="code"
                tone="neutral"
              />
            </Space>
            <span v-else class="text-muted-foreground text-sm">
              {{ $t('page.staffing.employee.roles.derivedEmpty') }}
            </span>
          </div>
        </section>

        <section
          id="staff-teaching"
          tabindex="-1"
          class="kmp-panel mt-4 scroll-mt-24"
          data-testid="kmp-employee-teaching-panel"
        >
          <div class="kmp-panel__header">
            <h2 class="kmp-panel__title">
              {{ $t('page.staffing.employee.detail.sectionTeaching') }}
            </h2>
            <Tooltip :title="reasonText(gates.assignTeaching.reason)">
              <Button
                :disabled="!gates.assignTeaching.allowed"
                size="small"
                @click="openAssignTeaching"
              >
                {{ $t('page.staffing.employee.teaching.assignTitle') }}
              </Button>
            </Tooltip>
          </div>
          <Alert
            class="mb-3"
            :message="$t('page.staffing.employee.detail.teachingHint')"
            show-icon
            type="info"
          />
          <Table
            v-if="employee.teachings.length > 0"
            class="kmp-table"
            :columns="teachingColumns"
            :data-source="employee.teachings"
            :pagination="false"
            :row-key="
              (record: TeachingAssignmentView) =>
                `${record.clazzId}-${record.type}`
            "
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'clazz'">
                {{ formatClazzName(record) }}
              </template>
              <template v-else-if="column.key === 'type'">
                {{ resolveTeachingTypeLabel(record.type, record.typeName) }}
                <div class="text-muted-foreground text-xs">
                  {{ record.derivedRoleCode }}
                </div>
              </template>
              <template v-else-if="column.key === 'campus'">
                {{ formatCampusName(record) }}
              </template>
              <template v-else-if="column.key === 'range'">
                <span class="kmp-tabular">
                  {{ record.fromDate }} ~
                  {{
                    record.endDate ?? $t('page.staffing.employee.teaching.open')
                  }}
                </span>
              </template>
              <template v-else-if="column.key === 'state'">
                <KmpStatusPill
                  :label="
                    record.isOpen
                      ? $t('page.staffing.employee.teaching.stateOpen')
                      : $t('page.staffing.employee.teaching.stateClosed')
                  "
                  :tone="record.isOpen ? 'success' : 'neutral'"
                />
              </template>
              <template v-else-if="column.key === 'actions'">
                <Tooltip :title="reasonText(releaseGate(record).reason)">
                  <Button
                    :disabled="!releaseGate(record).allowed"
                    danger
                    size="small"
                    type="link"
                    @click="openReleaseTeaching(record)"
                  >
                    {{ $t('page.staffing.employee.teaching.releaseTitle') }}
                  </Button>
                </Tooltip>
              </template>
            </template>
          </Table>
          <Empty
            v-else
            :description="$t('page.staffing.employee.detail.teachingEmpty')"
          />
        </section>

        <!-- ⑥ 生命周期（不可逆操作集中区） -->
        <section
          class="kmp-panel kmp-panel--danger mt-4"
          data-testid="kmp-employee-lifecycle-panel"
        >
          <div class="kmp-panel__header">
            <h2 class="kmp-panel__title">
              {{ $t('page.staffing.employee.detail.sectionLifecycle') }}
            </h2>
          </div>
          <Alert
            class="mb-3"
            :description="
              $t('page.staffing.employee.detail.lifecycleHintDetail')
            "
            :message="$t('page.staffing.employee.detail.lifecycleHint')"
            show-icon
            type="warning"
          />
          <Space>
            <Tooltip :title="reasonText(gates.resign.reason)">
              <Button
                :disabled="!gates.resign.allowed"
                danger
                @click="
                  () => {
                    lifecycleMode = 'resign';
                    lifecycleOpen = true;
                  }
                "
              >
                {{ $t('page.staffing.employee.lifecycle.resignTitle') }}
              </Button>
            </Tooltip>
            <Tooltip :title="reasonText(gates.delete.reason)">
              <Button
                :disabled="!gates.delete.allowed"
                danger
                @click="
                  () => {
                    lifecycleMode = 'delete';
                    lifecycleOpen = true;
                  }
                "
              >
                {{ $t('page.staffing.employee.lifecycle.deleteTitle') }}
              </Button>
            </Tooltip>
          </Space>
          <!-- 彻底删除的可用性只读 canPurgeDirectly：响应里没有 recordedAt，前端不自己算窗口 -->
          <div class="text-muted-foreground mt-2 text-xs">
            {{
              employee.canPurgeDirectly
                ? $t('page.staffing.employee.detail.purgeAllowed')
                : $t('page.staffing.employee.detail.purgeBlocked')
            }}
          </div>
        </section>
      </template>

      <Empty
        v-else-if="!loading && !loadFailed"
        class="mt-6"
        :description="$t('page.staffing.employee.detail.notFound')"
      />
    </Spin>

    <ProfileDrawer
      :employee="employee"
      :open="profileOpen"
      @saved="afterSaved"
      @update:open="(value: boolean) => (profileOpen = value)"
    />
    <DepartmentModal
      :employee="employee"
      :open="departmentOpen"
      @saved="afterSaved"
      @update:open="(value: boolean) => (departmentOpen = value)"
    />
    <RoleModal
      :employee="employee"
      :mode="roleMode"
      :open="roleOpen"
      @saved="afterSaved"
      @update:open="(value: boolean) => (roleOpen = value)"
    />
    <TeachingModal
      :employee="employee"
      :mode="teachingMode"
      :open="teachingOpen"
      :teaching="teachingTarget"
      @saved="afterSaved"
      @update:open="(value: boolean) => (teachingOpen = value)"
    />
    <AccountModal
      :employee="employee"
      :mode="accountMode"
      :open="accountOpen"
      @saved="afterSaved"
      @update:open="(value: boolean) => (accountOpen = value)"
    />
    <LifecycleModal
      :employee="employee"
      :mode="lifecycleMode"
      :open="lifecycleOpen"
      @deleted="afterDeleted"
      @saved="afterSaved"
      @update:open="(value: boolean) => (lifecycleOpen = value)"
    />
  </div>
</template>

<style scoped>
.kmp-panel {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
  padding: 16px;
}

.kmp-panel--danger {
  border-color: var(--kmp-status-danger-bg);
}

.kmp-panel__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.kmp-panel__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--kmp-text-primary);
}
</style>
